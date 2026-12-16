"use client";

import { PackagePlus, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EntityFormDialog, type FieldConfig, type FieldOption } from "@/components/kit/entity-form";
import { MEASURE_UNITS, ORIGIN_LABELS } from "@/lib/marketplaces/shopee/tax";
import { saveProduct } from "./actions";
import { firstVariantSchema, productSchema } from "./schema";

export type ProductRow = {
  id: string;
  name: string;
  category_id: string | null;
  fulfillment: "sob_encomenda" | "pronta_entrega";
  production_days: number;
  description: string | null;
  ncm: string | null;
  cest: string | null;
  cfop: string | null;
  cfop_other_state: string | null;
  csosn: string | null;
  origin: number;
  measure_unit: string;
  active: boolean;
};

/** Só ao criar: a primeira variação já com preço e estoque (opcional; sem SKU, fica para depois). */
const FIRST_VARIANT_FIELDS: FieldConfig[] = [
  {
    name: "first_sku",
    label: "SKU da primeira variação",
    half: true,
    placeholder: "CANECA-BRANCA",
    hint: "Opcional. Preenchido, o produto já nasce com preço e estoque.",
  },
  { name: "first_price", label: "Preço (R$)", type: "number", half: true },
  {
    name: "first_initial_stock",
    label: "Estoque inicial",
    type: "number",
    half: true,
    showWhen: (v) => Boolean(String(v.first_sku ?? "").trim()),
  },
  {
    name: "first_min_stock",
    label: "Estoque mínimo",
    type: "number",
    half: true,
    showWhen: (v) => Boolean(String(v.first_sku ?? "").trim()),
  },
];

function fields(categories: readonly FieldOption[], editing: boolean): FieldConfig[] {
  const list: FieldConfig[] = [
    {
      name: "name",
      label: "Nome do produto",
      placeholder: "Ex.: Chaveiro de acrílico personalizado",
    },
    {
      name: "category_id",
      label: "Categoria",
      type: "select",
      half: true,
      options: [{ value: "__none", label: "Sem categoria" }, ...categories],
    },
    {
      name: "fulfillment",
      label: "Produção",
      type: "select",
      half: true,
      options: [
        { value: "sob_encomenda", label: "Sob encomenda (faz depois da venda)" },
        { value: "pronta_entrega", label: "Pronta-entrega (tem peças prontas)" },
      ],
    },
    {
      name: "production_days",
      label: "Prazo de produção (dias úteis)",
      type: "number",
      inputMode: "numeric",
      half: true,
      hint: "Vira o prazo de postagem na Shopee.",
    },
    { name: "description", label: "Descrição", type: "textarea" },
    {
      name: "ncm",
      label: "NCM",
      inputMode: "numeric",
      half: true,
      hint: "8 dígitos (dados fiscais).",
    },
    {
      name: "cest",
      label: "CEST",
      inputMode: "numeric",
      half: true,
      hint: "7 dígitos, se houver.",
    },
    {
      name: "cfop",
      label: "CFOP no mesmo estado",
      inputMode: "numeric",
      half: true,
      hint: "Ex.: 5102.",
    },
    {
      name: "cfop_other_state",
      label: "CFOP para outro estado",
      inputMode: "numeric",
      half: true,
      hint: "Ex.: 6102.",
    },
    {
      name: "csosn",
      label: "CSOSN",
      inputMode: "numeric",
      half: true,
      hint: "Simples Nacional, ex.: 102.",
    },
    {
      name: "origin",
      label: "Origem da mercadoria",
      type: "select",
      half: true,
      options: ORIGIN_LABELS.map((label, i) => ({ value: String(i), label })),
    },
    {
      name: "measure_unit",
      label: "Unidade comercial",
      type: "select",
      half: true,
      options: MEASURE_UNITS.map((u) => ({ value: u, label: u })),
      hint: "Lista da Shopee (UN = unidade).",
    },
  ];
  if (editing) list.push({ name: "active", label: "Produto ativo", type: "switch" });
  else list.push(...FIRST_VARIANT_FIELDS);
  return list;
}

export function ProductFormDialog({
  product,
  categories,
}: {
  product?: ProductRow;
  categories: readonly FieldOption[];
}) {
  return (
    <EntityFormDialog
      wide
      title={product ? "Editar produto" : "Novo produto"}
      description={
        product
          ? undefined
          : "Preencha a primeira variação para já definir preço e estoque. As outras variações, a ficha técnica e as fotos ficam na tela do produto."
      }
      trigger={
        product ? (
          <Button variant="outline">
            <Pencil />
            Editar dados
          </Button>
        ) : (
          <Button>
            <PackagePlus />
            Novo produto
          </Button>
        )
      }
      schema={product ? productSchema : productSchema.and(firstVariantSchema)}
      defaultValues={{
        name: product?.name ?? "",
        category_id: product?.category_id ?? "__none",
        fulfillment: product?.fulfillment ?? "sob_encomenda",
        production_days: String(product?.production_days ?? 2),
        description: product?.description ?? "",
        ncm: product?.ncm ?? "",
        cest: product?.cest ?? "",
        cfop: product?.cfop ?? "",
        cfop_other_state: product?.cfop_other_state ?? "",
        csosn: product?.csosn ?? "",
        origin: String(product?.origin ?? 0),
        measure_unit: product?.measure_unit ?? "UN",
        active: product?.active ?? true,
        first_sku: "",
        first_price: "",
        first_initial_stock: "",
        first_min_stock: "",
      }}
      fields={fields(categories, Boolean(product))}
      action={(values) => saveProduct(product?.id ?? null, values)}
      submitLabel={product ? "Salvar" : "Criar produto"}
    />
  );
}
