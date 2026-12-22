"use client";

import {
  CalendarClock,
  KeyRound,
  Loader2,
  PackagePlus,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { cn } from "cn";
import { CHANNELS } from "@/components/kit/channel-badge";
import { SearchPicker, type PickerOption } from "@/components/kit/search-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { SALES_CHANNELS, roundCents, type SalesChannel } from "@/lib/catalog/pricing";
import { formatPhone } from "@/lib/documents";
import { formatCurrency, formatPercent } from "@/lib/format";
import { parseDecimal } from "@/lib/form-schemas";
import { addBusinessDays, formatDueDate, todayIso } from "@/lib/orders/deadline";
import { ManagerDialog, type DiscountAuthorization } from "../vendas/manager-dialog";
import { saveOrder, searchCustomers, type CustomerHit } from "./actions";
import { NewCustomerButton } from "./new-customer";
import type { PaymentOption, VariantOption } from "./data";
import { orderSchema } from "./schema";

type Row = {
  key: string;
  id: string | null;
  variant_id: string | null;
  description: string;
  quantity: string;
  unit_price: string;
  width_cm: string;
  height_cm: string;
  finishing: string;
  /** Preço digitado à mão: não muda quando o canal muda. */
  priceEdited: boolean;
  /** Item baixado do estoque: não pode mudar quantidade nem produto. */
  locked?: boolean;
};

export type OrderFormInitial = {
  id: string;
  channel: SalesChannel;
  customer_id: string | null;
  customer_name: string;
  customer_phone: string | null;
  needs_art: boolean;
  due_date: string | null;
  payment_method_id: string | null;
  payment_terms_days: number;
  discount: number;
  shipping: number;
  notes: string | null;
  internal_notes: string | null;
  /** Percentual de desconto que o pedido já tinha: mantê-lo ou baixar não pede liberação. */
  previous_percent: number;
  items: {
    id: string;
    variant_id: string | null;
    description: string;
    quantity: number;
    unit_price: number;
    width_cm: number | null;
    height_cm: number | null;
    finishing: string | null;
    locked: boolean;
  }[];
};

/** Pedido refeito: os dados do pedido de origem para um orçamento novo, com o preço atual. */
export type OrderFormReorder = {
  fromId: string;
  fromNumber: number;
  hasApprovedArt: boolean;
  channel: SalesChannel;
  customer_id: string | null;
  customer_name: string;
  customer_phone: string | null;
  needs_art: boolean;
  payment_method_id: string | null;
  payment_terms_days: number;
  /** Desconto padrão do cliente, em %. */
  discount_pct: number;
  items: {
    variant_id: string | null;
    description: string;
    quantity: number;
    unit_price: number;
    width_cm: number | null;
    height_cm: number | null;
    finishing: string | null;
  }[];
};

const br = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const money = (n: number) =>
  n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (v: string) => {
  const n = parseDecimal(v);
  return n === undefined || Number.isNaN(n) ? 0 : n;
};

let rowSeq = 0;
const newKey = () => `r${++rowSeq}`;

/** Itens do pedido refeito: produto do catálogo com o preço atual do canal; o resto como estava. */
function reorderRows(r: OrderFormReorder, byId: ReadonlyMap<string, VariantOption>): Row[] {
  return r.items.map((i) => {
    const v = i.variant_id ? byId.get(i.variant_id) : undefined;
    return {
      key: newKey(),
      id: null,
      variant_id: v ? v.id : null,
      description: i.description,
      quantity: br(i.quantity),
      unit_price: money(v ? v.prices[r.channel] : i.unit_price),
      width_cm: i.width_cm === null ? "" : br(i.width_cm),
      height_cm: i.height_cm === null ? "" : br(i.height_cm),
      finishing: i.finishing ?? "",
      priceEdited: !v,
    };
  });
}

export function OrderForm({
  variants,
  payments,
  initial,
  reorder,
  canEditRecipePrice = false,
  discountLimits,
}: {
  variants: readonly VariantOption[];
  payments: readonly PaymentOption[];
  initial?: OrderFormInitial;
  /** Só na criação: refazer um pedido entregue. */
  reorder?: OrderFormReorder;
  /** Limite de desconto do vendedor e, com liberação, do gerente (em %). null: não foi possível ler. */
  discountLimits: { seller: number; manager: number } | null;
  /** pedidos.alterar_preco: pode trocar o preço de produto com ficha técnica. */
  canEditRecipePrice?: boolean;
}) {
  const router = useRouter();
  const ids = useId();
  const [pending, startTransition] = useTransition();
  const byId = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);

  const base = initial ?? reorder;
  const [channel, setChannel] = useState<SalesChannel>(base?.channel ?? "balcao");
  const [customerId, setCustomerId] = useState<string | null>(base?.customer_id ?? null);
  const [customerName, setCustomerName] = useState(base?.customer_name ?? "");
  const [customerPhone, setCustomerPhone] = useState(formatPhone(base?.customer_phone ?? ""));
  const [needsArt, setNeedsArt] = useState(base?.needs_art ?? true);
  const [dueDate, setDueDate] = useState(initial?.due_date ?? "");
  const [dueTouched, setDueTouched] = useState(Boolean(initial));
  const [paymentId, setPaymentId] = useState(base?.payment_method_id ?? "__none");
  const [paymentTerms, setPaymentTerms] = useState(String(base?.payment_terms_days ?? 0));
  const [discountInput, setDiscountInput] = useState(initial ? money(initial.discount) : "0,00");
  // Desconto padrão do cliente (%): acompanha o subtotal até alguém digitar o desconto.
  const [discountAuto, setDiscountAuto] = useState<number | null>(
    reorder && reorder.discount_pct > 0 ? reorder.discount_pct : null,
  );
  const [customerHits, setCustomerHits] = useState<ReadonlyMap<string, CustomerHit>>(new Map());
  const [shipping, setShipping] = useState(initial ? money(initial.shipping) : "0,00");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [internalNotes, setInternalNotes] = useState(initial?.internal_notes ?? "");
  const [authorization, setAuthorization] = useState<DiscountAuthorization | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [asQuote, setAsQuote] = useState(Boolean(reorder));
  const [rows, setRows] = useState<Row[]>(() =>
    reorder
      ? reorderRows(reorder, byId)
      : (initial?.items.map((i) => ({
          key: newKey(),
          id: i.id,
          variant_id: i.variant_id,
          description: i.description,
          quantity: br(i.quantity),
          unit_price: money(i.unit_price),
          width_cm: i.width_cm === null ? "" : br(i.width_cm),
          height_cm: i.height_cm === null ? "" : br(i.height_cm),
          finishing: i.finishing ?? "",
          priceEdited: true,
          locked: i.locked,
        })) ?? []),
  );
  const [productQuery, setProductQuery] = useState("");

  const subtotal = roundCents(rows.reduce((s, r) => s + num(r.quantity) * num(r.unit_price), 0));
  const discount =
    discountAuto !== null ? money(roundCents((subtotal * discountAuto) / 100)) : discountInput;
  const total = roundCents(subtotal - num(discount) + num(shipping));
  const discountPercent = subtotal > 0 ? roundCents((num(discount) * 100) / subtotal) : 0;
  // Sem os limites (falha ao ler), a tela não bloqueia: o banco confere ao salvar.
  const overManager = discountLimits !== null && discountPercent > discountLimits.manager;
  const alreadyAllowed = discountPercent <= (initial?.previous_percent ?? 0);
  const authorized =
    alreadyAllowed || Boolean(authorization && authorization.percent >= discountPercent);
  const needsManager =
    discountLimits !== null &&
    discountPercent > discountLimits.seller &&
    !overManager &&
    !authorized;
  const maxDays = Math.max(
    0,
    ...rows.map((r) => (r.variant_id ? (byId.get(r.variant_id)?.productionDays ?? 0) : 0)),
  );
  const suggestedDue = rows.length ? addBusinessDays(todayIso(), maxDays) : null;

  function update(key: string, patch: Partial<Row>) {
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function addVariant(option: PickerOption) {
    const v = byId.get(option.value);
    if (!v) return;
    setRows((list) => [
      ...list,
      {
        key: newKey(),
        id: null,
        variant_id: v.id,
        description: v.label,
        quantity: "1",
        unit_price: money(v.prices[channel]),
        width_cm: "",
        height_cm: "",
        finishing: "",
        priceEdited: false,
      },
    ]);
    setProductQuery("");
    if (!dueTouched) {
      const days = Math.max(maxDays, v.productionDays);
      setDueDate(addBusinessDays(todayIso(), days));
    }
  }

  function addCustom() {
    setRows((list) => [
      ...list,
      {
        key: newKey(),
        id: null,
        variant_id: null,
        description: "",
        quantity: "1",
        unit_price: "0,00",
        width_cm: "",
        height_cm: "",
        finishing: "",
        priceEdited: true,
      },
    ]);
  }

  function changeChannel(next: SalesChannel) {
    setChannel(next);
    // Itens com preço automático acompanham o canal.
    setRows((list) =>
      list.map((r) => {
        const v = r.variant_id ? byId.get(r.variant_id) : undefined;
        return v && !r.priceEdited ? { ...r, unit_price: money(v.prices[next]) } : r;
      }),
    );
  }

  function searchVariants(q: string): PickerOption[] {
    const term = q.trim().toLowerCase();
    return variants
      .filter((v) => !term || `${v.label} ${v.sku}`.toLowerCase().includes(term))
      .map((v) => ({
        value: v.id,
        label: v.label,
        hint: [
          v.sku,
          formatCurrency(v.prices[channel]),
          v.available === null ? null : `${br(v.available)} disponíveis`,
        ]
          .filter(Boolean)
          .join(" · "),
      }));
  }

  async function searchPeople(q: string): Promise<PickerOption[]> {
    const hits = await searchCustomers(q);
    setCustomerHits(new Map(hits.map((h) => [h.id, h])));
    return hits.map((c) => ({
      value: c.id,
      label: c.name,
      hint: formatPhone(c.phone) || undefined,
    }));
  }

  function submit() {
    const payload = {
      as_quote: asQuote,
      channel,
      customer_id: customerId ?? "",
      customer_name: customerName,
      customer_phone: customerPhone,
      needs_art: needsArt,
      due_date: dueDate,
      payment_method_id: paymentId,
      payment_terms_days: paymentTerms,
      reorder_of_id: reorder?.fromId ?? "",
      discount,
      shipping,
      notes,
      internal_notes: internalNotes,
      authorization_id:
        authorization && authorization.percent >= discountPercent ? authorization.id : "",
      items: rows.map((r) => ({
        id: r.id ?? "",
        variant_id: r.variant_id ?? "",
        description: r.description,
        quantity: r.quantity,
        unit_price: r.unit_price,
        width_cm: r.width_cm,
        height_cm: r.height_cm,
        finishing: r.finishing,
      })),
    };
    const check = orderSchema.safeParse(payload);
    if (!check.success) {
      toast.error(check.error.issues[0]?.message ?? "Confira os dados do pedido.");
      return;
    }
    if (overManager && discountLimits) {
      toast.error(
        `O desconto passa do limite de ${discountLimits.manager.toLocaleString("pt-BR")}% da gráfica.`,
      );
      return;
    }
    if (needsManager) {
      setAuthOpen(true);
      return;
    }
    startTransition(async () => {
      const result = await saveOrder(payload, initial?.id);
      if (!result.ok) {
        toast.error(result.error);
        // Liberação usada ou vencida: pede de novo.
        if (/liberação/i.test(result.error)) setAuthorization(null);
        return;
      }
      toast.success(result.message);
      router.push(`/pedidos/${result.data.id}`);
    });
  }

  return (
    <form
      className="flex flex-col gap-4 pb-24"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {reorder && (
        <div className="flex items-start gap-3 rounded-2xl border border-info/40 bg-info-soft p-4 text-sm">
          <RotateCcw className="mt-0.5 size-5 shrink-0 text-info" aria-hidden />
          <p>
            Refazendo o{" "}
            <Link
              href={`/pedidos/${reorder.fromId}`}
              className="font-medium underline underline-offset-4"
            >
              pedido #{reorder.fromNumber}
            </Link>
            . Os preços são os de hoje; confira antes de salvar.
            {reorder.hasApprovedArt
              ? " A arte aprovada daquele pedido fica como referência neste."
              : " Aquele pedido não tem arte aprovada para usar como referência."}
          </p>
        </div>
      )}

      {/* Cliente e canal */}
      <Section title="Cliente">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${ids}-customer`}>Nome do cliente</Label>
            <SearchPicker
              id={`${ids}-customer`}
              value={customerName}
              minChars={2}
              placeholder="Busque um cliente ou digite o nome"
              emptyText="Nenhum cliente com esse nome — cadastre abaixo ou use só o nome digitado."
              onTextChange={(t) => {
                setCustomerName(t);
                setCustomerId(null);
                if (!initial) setDiscountAuto(null);
              }}
              onPick={(o) => {
                setCustomerId(o.value);
                setCustomerName(o.label);
                if (o.hint) setCustomerPhone(o.hint);
                // Condições comerciais do cliente (só num pedido novo).
                const hit = customerHits.get(o.value);
                if (hit && !initial) {
                  setPaymentTerms(String(hit.paymentTermsDays));
                  setDiscountAuto(hit.discountPct > 0 ? hit.discountPct : null);
                  if (hit.discountPct <= 0) setDiscountInput("0,00");
                }
              }}
              search={searchPeople}
            />
            {customerId ? (
              <p className="text-xs text-success">Cliente cadastrado selecionado.</p>
            ) : (
              <NewCustomerButton
                name={customerName}
                phone={customerPhone}
                channel={channel}
                onCreated={(c) => {
                  setCustomerId(c.id);
                  setCustomerName(c.name);
                  if (c.phone) setCustomerPhone(formatPhone(c.phone));
                }}
              />
            )}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${ids}-phone`}>WhatsApp</Label>
            <Input
              id={`${ids}-phone`}
              type="tel"
              inputMode="tel"
              placeholder="(11) 98765-4321"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
            />
          </div>
        </div>
        <fieldset className="mt-4 flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Canal</legend>
          <div className="flex flex-wrap gap-2">
            {SALES_CHANNELS.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={channel === c}
                onClick={() => changeChannel(c)}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:min-h-9",
                  channel === c
                    ? "border-primary bg-primary/10 text-primary"
                    : "bg-card hover:bg-muted",
                )}
              >
                <span aria-hidden className={cn("size-2 rounded-full", CHANNELS[c].dot)} />
                {CHANNELS[c].label}
              </button>
            ))}
          </div>
        </fieldset>
      </Section>

      {/* Itens */}
      <Section title="Itens" description="O preço vem do canal escolhido; você pode ajustar.">
        <div className="flex flex-col gap-3 sm:flex-row">
          <SearchPicker
            className="flex-1"
            value={productQuery}
            onTextChange={setProductQuery}
            onPick={addVariant}
            search={searchVariants}
            ariaLabel="Adicionar produto"
            placeholder="Adicionar produto: busque pelo nome ou SKU"
            emptyText="Nenhum produto. Cadastre em Cadastros → Produtos."
          />
          <Button type="button" variant="outline" onClick={addCustom}>
            <Plus />
            Item avulso
          </Button>
        </div>

        {rows.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            Nenhum item ainda.
          </p>
        ) : (
          <ul className="@container mt-4 flex flex-col gap-3">
            {rows.map((r, i) => {
              const v = r.variant_id ? byId.get(r.variant_id) : undefined;
              const qty = num(r.quantity);
              const short = v && v.available !== null && qty > v.available && !r.locked;
              return (
                <li
                  key={r.key}
                  className="grid grid-cols-2 gap-2 rounded-xl border p-3 @xl:grid-cols-[1fr_6rem_8rem_7rem_auto] @xl:items-end"
                >
                  <div className="col-span-2 flex flex-col gap-1 @xl:col-span-1">
                    <Label htmlFor={`${ids}-${r.key}-d`} className="text-xs">
                      {v ? `Item ${i + 1} · ${v.sku}` : `Item ${i + 1} · avulso`}
                    </Label>
                    <Input
                      id={`${ids}-${r.key}-d`}
                      value={r.description}
                      placeholder="Descrição"
                      onChange={(e) => update(r.key, { description: e.target.value })}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`${ids}-${r.key}-q`} className="text-xs">
                      Qtd
                    </Label>
                    <Input
                      id={`${ids}-${r.key}-q`}
                      inputMode="decimal"
                      value={r.quantity}
                      disabled={r.locked}
                      onChange={(e) => update(r.key, { quantity: e.target.value })}
                      className="text-right"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`${ids}-${r.key}-p`} className="text-xs">
                      Preço (R$)
                    </Label>
                    <Input
                      id={`${ids}-${r.key}-p`}
                      inputMode="decimal"
                      value={r.unit_price}
                      readOnly={Boolean(v?.hasBom && !canEditRecipePrice)}
                      title={
                        v?.hasBom && !canEditRecipePrice
                          ? "Preço do cadastro (produto com ficha técnica)"
                          : undefined
                      }
                      onChange={(e) =>
                        update(r.key, { unit_price: e.target.value, priceEdited: true })
                      }
                      className="text-right read-only:bg-muted"
                    />
                  </div>
                  <p className="self-center text-right text-sm font-medium @xl:self-end @xl:pb-2">
                    {formatCurrency(roundCents(qty * num(r.unit_price)))}
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remover item ${i + 1}`}
                    disabled={r.locked}
                    className="justify-self-end"
                    onClick={() => setRows((list) => list.filter((x) => x.key !== r.key))}
                  >
                    <Trash2 />
                  </Button>
                  <div className="col-span-2 grid grid-cols-2 gap-2 @xl:col-span-5 @xl:grid-cols-[7rem_7rem_1fr]">
                    <div className="flex flex-col gap-1">
                      <Label htmlFor={`${ids}-${r.key}-w`} className="text-xs">
                        Largura (cm)
                      </Label>
                      <Input
                        id={`${ids}-${r.key}-w`}
                        inputMode="decimal"
                        value={r.width_cm}
                        placeholder="Ex.: 270"
                        onChange={(e) => update(r.key, { width_cm: e.target.value })}
                        className="text-right"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor={`${ids}-${r.key}-h`} className="text-xs">
                        Altura (cm)
                      </Label>
                      <Input
                        id={`${ids}-${r.key}-h`}
                        inputMode="decimal"
                        value={r.height_cm}
                        placeholder="Ex.: 80"
                        onChange={(e) => update(r.key, { height_cm: e.target.value })}
                        className="text-right"
                      />
                    </div>
                    <div className="col-span-2 flex flex-col gap-1 @xl:col-span-1">
                      <Label htmlFor={`${ids}-${r.key}-f`} className="text-xs">
                        Acabamento
                      </Label>
                      <Input
                        id={`${ids}-${r.key}-f`}
                        value={r.finishing}
                        maxLength={200}
                        placeholder="Ex.: ilhós a cada 50 cm, refile, recorte"
                        onChange={(e) => update(r.key, { finishing: e.target.value })}
                      />
                    </div>
                  </div>
                  {(short || r.locked) && (
                    <p
                      className={cn(
                        "col-span-2 text-xs @xl:col-span-5",
                        r.locked ? "text-muted-foreground" : "text-warning",
                      )}
                    >
                      {r.locked
                        ? "Já baixado do estoque: só a descrição e o preço podem mudar."
                        : `Atenção: só ${br(v?.available ?? 0)} disponíveis agora.`}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      {/* Arte e prazo */}
      <Section title="Arte e prazo">
        <div className="grid gap-4 md:grid-cols-2">
          <label
            htmlFor={`${ids}-art`}
            className="flex min-h-11 items-center justify-between gap-3 rounded-xl border px-3 py-2"
          >
            <span className="flex flex-col">
              <span className="text-sm font-medium">Precisa de arte</span>
              <span className="text-xs text-muted-foreground">
                Gera o link para o cliente enviar a arte e aprovar a prova.
              </span>
            </span>
            <Switch id={`${ids}-art`} checked={needsArt} onCheckedChange={setNeedsArt} />
          </label>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${ids}-due`}>Data limite de postagem / entrega</Label>
            <Input
              id={`${ids}-due`}
              type="date"
              value={dueDate}
              onChange={(e) => {
                setDueDate(e.target.value);
                setDueTouched(true);
              }}
            />
            {suggestedDue && suggestedDue !== dueDate && (
              <button
                type="button"
                className="inline-flex min-h-11 items-center gap-1.5 self-start text-xs font-medium text-primary hover:underline md:min-h-0"
                onClick={() => {
                  setDueDate(suggestedDue);
                  setDueTouched(true);
                }}
              >
                <CalendarClock className="size-3.5" aria-hidden />
                Usar {formatDueDate(suggestedDue)} ({maxDays} dia(s) úteis de produção)
              </button>
            )}
          </div>
        </div>
      </Section>

      {/* Pagamento */}
      <Section title="Pagamento e observações">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${ids}-pay`}>Forma de pagamento</Label>
            <Select value={paymentId} onValueChange={setPaymentId}>
              <SelectTrigger id={`${ids}-pay`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none">Não informada</SelectItem>
                {payments.map((p) => (
                  <SelectItem key={p.value} value={p.value}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${ids}-terms`}>Prazo para pagar (dias)</Label>
            <Input
              id={`${ids}-terms`}
              inputMode="numeric"
              value={paymentTerms}
              onChange={(e) => setPaymentTerms(e.target.value)}
              className="text-right"
              aria-describedby={`${ids}-terms-help`}
            />
            <p id={`${ids}-terms-help`} className="text-xs text-muted-foreground">
              0 = à vista. Soma ao prazo de recebimento da forma de pagamento. Acima do prazo do
              cadastro do cliente, só o CRM ou o financeiro.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${ids}-ship`}>Frete (R$)</Label>
            <Input
              id={`${ids}-ship`}
              inputMode="decimal"
              value={shipping}
              onChange={(e) => setShipping(e.target.value)}
              className="text-right"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${ids}-disc`}>Desconto (R$)</Label>
            <Input
              id={`${ids}-disc`}
              inputMode="decimal"
              value={discount}
              onChange={(e) => {
                setDiscountInput(e.target.value);
                setDiscountAuto(null);
              }}
              className="text-right"
              aria-describedby={`${ids}-disc-help`}
            />
            <p id={`${ids}-disc-help`} className="text-xs text-muted-foreground">
              {num(discount) > 0 && subtotal > 0
                ? `${discountPercent.toLocaleString("pt-BR")}% · `
                : ""}
              {discountAuto !== null && `Desconto do cliente: ${formatPercent(discountAuto)}. `}
              {discountLimits ? (
                <>
                  Seu limite: {discountLimits.seller.toLocaleString("pt-BR")}%. Até{" "}
                  {discountLimits.manager.toLocaleString("pt-BR")}% com liberação do gerente.
                </>
              ) : (
                "Não foi possível ler os limites de desconto; eles são conferidos ao salvar."
              )}
            </p>
            {overManager && discountLimits ? (
              <p role="alert" className="text-xs text-destructive">
                Passa do limite de {discountLimits.manager.toLocaleString("pt-BR")}% da gráfica.
              </p>
            ) : needsManager ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setAuthOpen(true)}
              >
                <KeyRound />
                Pedir liberação ao gerente
              </Button>
            ) : authorization && authorization.percent >= discountPercent && !alreadyAllowed ? (
              <p className="text-xs text-success">
                Liberado por {authorization.managerName} (até{" "}
                {authorization.percent.toLocaleString("pt-BR")}%).
              </p>
            ) : null}
          </div>
          <div className="flex flex-col gap-2 md:col-span-3">
            <Label htmlFor={`${ids}-notes`}>Observações</Label>
            <Textarea
              id={`${ids}-notes`}
              value={notes}
              rows={3}
              placeholder="Ex.: cores do logo, acabamento, retirada na loja"
              onChange={(e) => setNotes(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">Sai na impressão e na etiqueta.</p>
          </div>
          <div className="flex flex-col gap-2 md:col-span-3">
            <Label htmlFor={`${ids}-internal`}>Observação interna</Label>
            <Textarea
              id={`${ids}-internal`}
              value={internalNotes}
              rows={2}
              maxLength={2000}
              placeholder="Só a equipe vê. Ex.: cliente costuma atrasar o pagamento"
              onChange={(e) => setInternalNotes(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Nunca é impressa nem aparece para o cliente.
            </p>
          </div>
        </div>
      </Section>

      {/* Rodapé fixo com total e ações */}
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t bg-background/95 px-4 py-3 backdrop-blur md:sticky md:bottom-0 md:mx-0 md:rounded-2xl md:border md:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <dl className="flex gap-4 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Subtotal</dt>
              <dd>{formatCurrency(subtotal)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Total</dt>
              <dd className={cn("text-base font-semibold", total < 0 && "text-destructive")}>
                {formatCurrency(total)}
              </dd>
            </div>
          </dl>
          <div className="flex flex-wrap items-center gap-3">
            {!initial && (
              <label className="flex min-h-11 items-center gap-2 text-sm md:min-h-0">
                <Switch checked={asQuote} onCheckedChange={setAsQuote} />
                Salvar como orçamento
              </label>
            )}
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <PackagePlus />}
              {initial ? "Salvar alterações" : asQuote ? "Criar orçamento" : "Criar pedido"}
            </Button>
          </div>
        </div>
      </div>

      <ManagerDialog
        open={authOpen}
        onOpenChange={setAuthOpen}
        percent={discountPercent}
        subject={initial ? "este pedido" : asQuote ? "este orçamento" : "este pedido"}
        onAuthorized={(a) => {
          setAuthorization(a);
          setAuthOpen(false);
          toast.success(`Desconto liberado por ${a.managerName}. Salve para aplicar.`);
        }}
      />
    </form>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm md:p-5">
      <h2 className="font-semibold">{title}</h2>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}
