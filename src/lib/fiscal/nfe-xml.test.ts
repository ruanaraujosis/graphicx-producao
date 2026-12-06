import { describe, expect, it } from "vitest";
import { parseNfeXml } from "./nfe-xml";

const KEY = "52261212345678000199550010000001231000001234";

function nfeProc(over: { cStat?: string; mod?: string; tpAmb?: string; prot?: boolean } = {}) {
  const prot =
    over.prot === false
      ? ""
      : `<protNFe versao="4.00"><infProt><tpAmb>${over.tpAmb ?? "1"}</tpAmb><chNFe>${KEY}</chNFe>` +
        `<cStat>${over.cStat ?? "100"}</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe>`;
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe"><NFe xmlns="http://www.portalfiscal.inf.br/nfe">` +
    `<infNFe Id="NFe${KEY}" versao="4.00"><ide><cUF>52</cUF><mod>${over.mod ?? "55"}</mod><serie>1</serie>` +
    `<nNF>123</nNF><dhEmi>2026-12-06T10:30:00-03:00</dhEmi><tpAmb>${over.tpAmb ?? "1"}</tpAmb></ide>` +
    `<emit><CNPJ>12345678000199</CNPJ><xNome>Gráfica</xNome></emit>` +
    `<dest><CPF>12345678909</CPF></dest>` +
    `<total><ICMSTot><vProd>50.00</vProd><vNF>59.90</vNF></ICMSTot></total></infNFe></NFe>${prot}</nfeProc>`
  );
}

describe("parseNfeXml", () => {
  it("lê a nota autorizada", () => {
    expect(parseNfeXml(nfeProc())).toEqual({
      ok: true,
      nfe: {
        accessKey: KEY,
        number: 123,
        series: 1,
        issuedAt: "2026-12-06T13:30:00.000Z",
        total: 59.9,
        issuerDocument: "12345678000199",
      },
    });
  });

  it("aceita tags com prefixo de namespace", () => {
    const xml = nfeProc().replace(/<(\/?)(?!\?)/g, "<$1nfe:");
    expect(parseNfeXml(xml).ok).toBe(true);
  });

  it("recusa XML sem protocolo de autorização", () => {
    const r = parseNfeXml(nfeProc({ prot: false }));
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("protocolo") });
  });

  it("recusa nota não autorizada, com o motivo", () => {
    const r = parseNfeXml(nfeProc({ cStat: "302" }));
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("não está autorizada") });
  });

  it("recusa nota de homologação", () => {
    expect(parseNfeXml(nfeProc({ tpAmb: "2" }))).toMatchObject({ ok: false });
  });

  it("recusa NFC-e (modelo 65)", () => {
    expect(parseNfeXml(nfeProc({ mod: "65" }))).toMatchObject({
      ok: false,
      error: expect.stringContaining("modelo 55"),
    });
  });

  it("recusa chave divergente entre a nota e o protocolo", () => {
    const xml = nfeProc().replace(`<chNFe>${KEY}`, `<chNFe>${KEY.slice(0, 43)}9`);
    expect(parseNfeXml(xml)).toMatchObject({ ok: false, error: expect.stringContaining("Chave") });
  });

  it("recusa DOCTYPE e arquivo que não é NF-e", () => {
    expect(parseNfeXml(`<!DOCTYPE x [<!ENTITY a "b">]>${nfeProc()}`).ok).toBe(false);
    expect(parseNfeXml("<html></html>")).toMatchObject({ ok: false });
  });

  it("recusa arquivo acima de 1 MB", () => {
    expect(parseNfeXml(nfeProc() + " ".repeat(1024 * 1024))).toMatchObject({
      ok: false,
      error: expect.stringContaining("1 MB"),
    });
  });
});
