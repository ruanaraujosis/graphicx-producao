import "server-only";
import writeExcelFile from "write-excel-file/node";

/** Coluna de uma tabela exportável. `money` e `date` ganham formato no Excel. */
export type ExportColumn<T> = {
  header: string;
  value: (row: T) => string | number | null | undefined;
  type?: "text" | "number" | "money" | "date";
};

const BRL = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const NUM = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

/**
 * Texto que começa com = + - @ (ou tab/CR) vira fórmula no Excel: um nome de cliente
 * como "=HYPERLINK(...)" executaria ao abrir. Prefixar com apóstrofo mantém como texto.
 */
function neutralize(value: string) {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function csvCell(raw: string) {
  const value = neutralize(raw);
  return /[;"\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

const SP_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });

/**
 * Dia em São Paulo, "aaaa-mm-dd". Data pura ("2026-10-11") fica como está; data com
 * hora (timestamptz, em UTC) vira o dia de São Paulo — senão 22h vira o dia seguinte.
 */
export function spDay(iso: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso.slice(0, 10) : SP_DAY.format(date);
}

/** "2026-10-11" → "11/10/2026". */
function brDate(iso: string) {
  const [y, m, d] = spDay(iso).split("-");
  return d && m && y ? `${d}/${m}/${y}` : iso;
}

/**
 * CSV no padrão brasileiro: separador ";", vírgula decimal e BOM para o Excel
 * reconhecer os acentos.
 */
export function toCsv<T>(columns: readonly ExportColumn<T>[], rows: readonly T[]) {
  const lines = [columns.map((c) => csvCell(c.header)).join(";")];
  for (const row of rows) {
    lines.push(
      columns
        .map((c) => {
          const v = c.value(row);
          if (v === null || v === undefined || v === "") return "";
          if (typeof v === "number") return c.type === "money" ? BRL.format(v) : NUM.format(v);
          return csvCell(c.type === "date" ? brDate(v) : v);
        })
        .join(";"),
    );
  }
  return `﻿${lines.join("\r\n")}\r\n`;
}

/** Planilha .xlsx com cabeçalho em negrito, moeda em R$ e datas formatadas. */
export async function toXlsx<T>(columns: readonly ExportColumn<T>[], rows: readonly T[]) {
  const header = columns.map((c) => ({ value: c.header, fontWeight: "bold" as const }));
  const body = rows.map((row) =>
    columns.map((c) => {
      const v = c.value(row);
      if (v === null || v === undefined || v === "") return null;
      if (c.type === "money" && typeof v === "number") {
        return { value: v, format: '"R$" #,##0.00' };
      }
      if (c.type === "date" && typeof v === "string") {
        return { value: new Date(`${spDay(v)}T12:00:00Z`), format: "dd/mm/yyyy" };
      }
      // O xlsx grava texto como texto (não fórmula); neutraliza igual para quem converte.
      return { value: typeof v === "string" ? neutralize(v) : v };
    }),
  );
  return writeExcelFile([header, ...body]).toBuffer();
}
