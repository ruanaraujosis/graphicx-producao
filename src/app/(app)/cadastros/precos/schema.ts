import { z } from "zod";
import { SALES_CHANNELS } from "@/lib/catalog/pricing";
import { parseDecimal } from "@/lib/form-schemas";

/**
 * Ajuste por canal. Campo em branco = sem ajuste (0%); qualquer outro valor que não
 * seja número é recusado, para um canal não ir a 0% sem querer.
 */
export const rulesSchema = z.record(
  z.enum(SALES_CHANNELS),
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? 0 : parseDecimal(v)),
    z.number({ error: "Informe um número." }).min(-90, "Mínimo -90%.").max(500, "Máximo 500%."),
  ),
);
