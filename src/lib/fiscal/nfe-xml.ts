/**
 * Leitura do XML de uma NF-e autorizada (nfeProc), emitida fora do GraphicX.
 * Só extrai os campos que o GraphicX precisa conferir; não valida a assinatura digital
 * (quem garante a nota é a SEFAZ, e a Shopee confere de novo ao receber).
 * Sem parser de XML: expressões simples por tag, e XML com DOCTYPE/ENTITY é recusado.
 */

/** Limite de arquivo da Shopee para `upload_invoice_doc`. */
export const NFE_XML_MAX_BYTES = 1024 * 1024;

/** Códigos de autorização da SEFAZ: 100 (autorizado) e 150 (autorizado fora de prazo). */
const AUTHORIZED = new Set(["100", "150"]);

export type NfeInfo = {
  accessKey: string;
  number: number;
  series: number;
  issuedAt: string;
  total: number;
  issuerDocument: string;
};

export type NfeParseResult = { ok: true; nfe: NfeInfo } | { ok: false; error: string };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Conteúdo do bloco `<nome ...>...</nome>` (aceita prefixo de namespace). */
function block(xml: string, name: string): string | null {
  const n = esc(name);
  const m = new RegExp(`<(?:[\\w-]+:)?${n}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${n}>`).exec(
    xml,
  );
  return m ? m[1] : null;
}

/** Texto de uma tag simples, sem espaços nas pontas. */
function text(xml: string | null, name: string): string | null {
  if (xml === null) return null;
  const v = block(xml, name);
  return v === null ? null : v.trim();
}

/** Lê e confere o XML. As mensagens de erro são para a gráfica, em português. */
export function parseNfeXml(xml: string): NfeParseResult {
  if (new TextEncoder().encode(xml).length > NFE_XML_MAX_BYTES)
    return { ok: false, error: "O arquivo passa de 1 MB, o limite da Shopee." };
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return { ok: false, error: "Arquivo XML não aceito." };

  const nfe = block(xml, "NFe");
  const prot = block(xml, "infProt");
  if (!nfe) return { ok: false, error: "O arquivo não é o XML de uma NF-e." };
  if (!prot)
    return {
      ok: false,
      error:
        "O XML não tem o protocolo de autorização. Baixe no emissor o XML da nota autorizada (nfeProc).",
    };

  const ide = block(nfe, "ide");
  if (text(ide, "mod") !== "55")
    return { ok: false, error: "A nota precisa ser NF-e (modelo 55)." };

  const status = text(prot, "cStat") ?? "";
  if (!AUTHORIZED.has(status)) {
    const reason = text(prot, "xMotivo");
    return {
      ok: false,
      error: `A nota não está autorizada pela SEFAZ${reason ? ` (${reason})` : ""}.`,
    };
  }
  if (text(prot, "tpAmb") === "2" || text(ide, "tpAmb") === "2")
    return { ok: false, error: "Esta é uma nota de homologação (teste), sem valor fiscal." };

  const idAttr = /<(?:[\w-]+:)?infNFe\s[^>]*\bId="NFe(\d{44})"/.exec(nfe)?.[1] ?? null;
  const accessKey = text(prot, "chNFe") ?? idAttr;
  if (!accessKey || !/^\d{44}$/.test(accessKey) || (idAttr && idAttr !== accessKey))
    return { ok: false, error: "Chave de acesso da nota inválida." };

  const number = Number(text(ide, "nNF"));
  const series = Number(text(ide, "serie"));
  const issuedRaw = text(ide, "dhEmi") ?? "";
  const issued = new Date(issuedRaw);
  const total = Number(text(block(nfe, "ICMSTot"), "vNF"));
  const issuerDocument = (text(block(nfe, "emit"), "CNPJ") ?? "").replace(/\D/g, "");

  if (!Number.isInteger(number) || number <= 0)
    return { ok: false, error: "Número da nota inválido." };
  if (!Number.isInteger(series) || series < 0)
    return { ok: false, error: "Série da nota inválida." };
  if (!issuedRaw || Number.isNaN(issued.getTime()))
    return { ok: false, error: "Data de emissão da nota inválida." };
  if (!Number.isFinite(total) || total < 0)
    return { ok: false, error: "Valor total da nota inválido." };
  if (!/^\d{14}$/.test(issuerDocument))
    return { ok: false, error: "A nota precisa ser emitida por CNPJ." };

  return {
    ok: true,
    nfe: {
      accessKey,
      number,
      series,
      issuedAt: issued.toISOString(),
      total: Math.round(total * 100) / 100,
      issuerDocument,
    },
  };
}
