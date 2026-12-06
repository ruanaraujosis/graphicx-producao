/**
 * Dados fiscais do anúncio na Shopee Brasil (`tax_info` e `gtin_code` do add_item/update_item).
 * A Shopee usa esses dados na nota fiscal; sem GTIN ou CEST, ela pede o valor "00".
 */

/** Unidades aceitas pela Shopee (lista da documentação do add_item). */
export const MEASURE_UNITS = [
  "UN",
  "PC",
  "KIT",
  "CJ",
  "JOGO",
  "PARES",
  "PACOTE",
  "CX",
  "CX2",
  "CX3",
  "CX5",
  "CX10",
  "CX15",
  "CX20",
  "CX25",
  "CX50",
  "CX100",
  "CENTO",
  "MILHEI",
  "DUZIA",
  "FOLHA",
  "BLOCO",
  "RESMA",
  "ROLO",
  "BOBINA",
  "M",
  "M2",
  "M3",
  "CM",
  "CM2",
  "KG",
  "GRAMAS",
  "TON",
  "LITRO",
  "ML",
  "EMBAL",
  "FARDO",
  "SACO",
  "SACOLA",
  "CART",
  "AMPOLA",
  "BALDE",
  "BANDEJ",
  "BARRA",
  "BISNAG",
  "BOMB",
  "CAPS",
  "DISP",
  "FRASCO",
  "GALAO",
  "GF",
  "LATA",
  "MWH",
  "PALETE",
  "POTE",
  "K",
  "TAMBOR",
  "TANQUE",
  "TUBO",
  "VASIL",
  "VIDRO",
] as const;

export type MeasureUnit = (typeof MEASURE_UNITS)[number];

export const ORIGIN_LABELS = [
  "0 - Nacional",
  "1 - Estrangeira, importação direta",
  "2 - Estrangeira, adquirida no mercado interno",
  "3 - Nacional, conteúdo importado de 40% a 70%",
  "4 - Nacional, processo produtivo básico",
  "5 - Nacional, conteúdo importado até 40%",
  "6 - Estrangeira, importação direta sem similar nacional",
  "7 - Estrangeira, mercado interno sem similar nacional",
  "8 - Nacional, conteúdo importado acima de 70%",
] as const;

export type ProductTax = {
  ncm: string | null;
  cest: string | null;
  cfop: string | null;
  cfop_other_state: string | null;
  csosn: string | null;
  origin: number;
  measure_unit: string;
};

/** `tax_info` do anúncio. Campos vazios ficam de fora (a Shopee mantém o que já tinha). */
export function taxInfoBody(tax: ProductTax) {
  return {
    ...(tax.ncm ? { ncm: tax.ncm } : {}),
    cest: tax.cest || "00",
    ...(tax.cfop ? { same_state_cfop: tax.cfop } : {}),
    ...(tax.cfop_other_state ? { diff_state_cfop: tax.cfop_other_state } : {}),
    ...(tax.csosn ? { csosn: tax.csosn } : {}),
    origin: String(tax.origin),
    measure_unit: tax.measure_unit,
  };
}

/** GTIN do anúncio ou da variação: "00" quando o produto não tem código de barras. */
export function gtinCode(gtin: string | null | undefined) {
  return gtin || "00";
}
