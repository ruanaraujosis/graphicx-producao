import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { cn } from "cn";
import { formatAddress } from "@/lib/address";
import { ART_BUCKET } from "@/lib/art/files";
import { requireOrg } from "@/lib/auth/dal";
import { CHANNEL_LABELS, type SalesChannel } from "@/lib/catalog/pricing";
import { formatPhone } from "@/lib/documents";
import { formatDate } from "@/lib/format";
import { orderQrSvg } from "@/lib/orders/qrcode";
import { OS_MODEL_COOKIE, areaM2, formatMeasure, parseOsModel } from "@/lib/orders/service-order";
import { orderNumber } from "@/lib/orders/status";
import { createClient } from "@/lib/supabase/server";
import { OsToolbar } from "./os-toolbar";

export const metadata = { title: "Ordem de serviço" };

const UUID = /^[0-9a-f-]{36}$/i;
const STEPS = ["Impresso", "Acabamento", "Conferido", "Embalado"];

type Props = PageProps<"/imprimir/os/[id]">;

/** Ordem de serviço para a produção: uma folha por item ou uma por pedido. */
export default function OrdemServicoPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Preparando…</p>}>
      <Ordem params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const day = (d: string | null) => (d ? formatDate(`${d.slice(0, 10)}T12:00:00`) : "—");

async function Ordem({ params, searchParams }: Props) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { membership } = await requireOrg(["pedidos.ver", "pcp.ver"]);
  const org = membership.organizationId;
  const sp = await searchParams;
  const model = parseOsModel(sp.modelo, (await cookies()).get(OS_MODEL_COOKIE)?.value);
  const supabase = await createClient();

  const [orderRes, orgRes, artRes] = await Promise.all([
    supabase
      .from("orders")
      .select(
        "id, number, status, channel, customer_name, customer_phone, due_date, ship_by_at, tracking_code, notes, created_at, created_by, seller_id, customers(phone, whatsapp, city, state), order_items(id, description, complement, quantity, width_cm, height_cm, finishing, position, product_variants(sku))",
      )
      .eq("organization_id", org)
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("organizations")
      .select("name, phone, cep, street, number, complement, district, city, state")
      .eq("id", org)
      .single(),
    supabase
      .from("art_versions")
      .select("version, status, proof_path, proof_mime")
      .eq("organization_id", org)
      .eq("order_id", id)
      .neq("status", "substituida")
      .order("version", { ascending: false }),
  ]);
  const order = orderRes.data;
  const grafica = orgRes.data;
  if (!order || !grafica) notFound();

  // Arte: a aprovada; sem aprovação, a prova mais recente (com aviso).
  const versions = artRes.data ?? [];
  const art = versions.find((v) => v.status === "aprovada") ?? versions[0] ?? null;
  let artUrl: string | null = null;
  if (art && art.proof_mime !== "application/pdf") {
    const { data } = await supabase.storage
      .from(ART_BUCKET)
      .createSignedUrl(art.proof_path, 60 * 60);
    artUrl = data?.signedUrl ?? null;
  }

  const attendantId = order.seller_id ?? order.created_by;
  let attendant = "—";
  if (attendantId) {
    const { data } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", attendantId)
      .maybeSingle();
    attendant = data?.full_name?.split(" ")[0] ?? "—";
  }

  const items = [...order.order_items].sort((a, b) => a.position - b.position);
  const qr = await orderQrSvg(order.id);
  const phone = formatPhone(
    order.customers?.whatsapp ?? order.customers?.phone ?? order.customer_phone,
  );
  const ctx: Shared = {
    number: orderNumber(order.number),
    grafica: {
      name: grafica.name,
      line: [formatAddress(grafica), grafica.phone ? formatPhone(grafica.phone) : ""]
        .filter(Boolean)
        .join(" · "),
    },
    customer: [order.customer_name, phone].filter(Boolean).join(" · "),
    channel: CHANNEL_LABELS[order.channel as SalesChannel] ?? order.channel,
    tracking: order.tracking_code,
    created: day(order.created_at),
    due: day(order.ship_by_at ?? order.due_date),
    attendant,
    artLabel: art
      ? `${art.status === "aprovada" ? "Arte aprovada" : "Prova ainda não aprovada"} · v${art.version}`
      : "Sem arte no sistema",
    artUrl,
    artIsPdf: art?.proof_mime === "application/pdf",
    qr,
  };

  const warnings: string[] = [];
  if (!art) warnings.push("Este pedido ainda não tem arte no GraphicX.");
  else if (art.status !== "aprovada") warnings.push("A arte ainda não foi aprovada pelo cliente.");
  const noMeasure = items.filter((i) => !formatMeasure(i.width_cm, i.height_cm)).length;
  if (noMeasure)
    warnings.push(
      `${noMeasure} ${noMeasure === 1 ? "item está" : "itens estão"} sem medida: edite o pedido para preencher largura e altura.`,
    );

  return (
    <div className="min-h-screen bg-muted/40 print:bg-white">
      <OsToolbar
        orderId={order.id}
        model={model}
        summary={`OS do pedido ${ctx.number} · ${items.length} ${items.length === 1 ? "item" : "itens"}`}
        warnings={warnings}
      />
      {model === "item" ? (
        items.map((item, i) => (
          <ItemSheet
            key={item.id}
            ctx={ctx}
            item={item}
            index={i + 1}
            total={items.length}
            last={i === items.length - 1}
          />
        ))
      ) : (
        <OrderSheet ctx={ctx} items={items} notes={order.notes} />
      )}
    </div>
  );
}

type Shared = {
  number: string;
  grafica: { name: string; line: string };
  customer: string;
  channel: string;
  tracking: string | null;
  created: string;
  due: string;
  attendant: string;
  artLabel: string;
  artUrl: string | null;
  artIsPdf: boolean;
  qr: string;
};

type Item = {
  id: string;
  description: string;
  complement: string | null;
  quantity: number;
  width_cm: number | null;
  height_cm: number | null;
  finishing: string | null;
  product_variants: { sku: string } | null;
};

const sheet =
  "mx-auto my-6 flex w-full max-w-[210mm] flex-col gap-3 bg-white p-[10mm] text-[11pt] leading-snug text-black shadow-sm print:my-0 print:min-h-[277mm] print:p-[8mm] print:shadow-none";

function Box({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-lg border-[1.5px] border-black px-3 py-1.5", className)}>
      <p className="text-[8pt] font-bold tracking-wider text-black/60 uppercase">{label}</p>
      <div className="font-semibold">{children}</div>
    </div>
  );
}

function Header({ ctx, code, sub }: { ctx: Shared; code: string; sub: string }) {
  return (
    <header className="flex items-start justify-between gap-4 border-b-2 border-black pb-2">
      <div className="min-w-0">
        <p className="text-lg font-bold">{ctx.grafica.name}</p>
        {ctx.grafica.line && <p className="text-[9pt]">{ctx.grafica.line}</p>}
      </div>
      <div className="shrink-0 text-right">
        <p className="text-[8pt] font-bold tracking-wider text-black/60 uppercase">
          Ordem de serviço
        </p>
        <p className="text-2xl font-black">{code}</p>
        <p className="text-[9pt]">{sub}</p>
      </div>
    </header>
  );
}

function CustomerRow({ ctx }: { ctx: Shared }) {
  return (
    <>
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <Box label="Cliente">{ctx.customer}</Box>
        <Box label="Canal">{ctx.channel}</Box>
      </div>
      {ctx.tracking && (
        <Box label="Envio" className="bg-black/5">
          Rastreio {ctx.tracking}
        </Box>
      )}
    </>
  );
}

function DatesRow({ ctx }: { ctx: Shared }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      <Box label="Pedido em">{ctx.created}</Box>
      <Box label="Entrega / envio">{ctx.due}</Box>
      <Box label="Atendimento">{ctx.attendant}</Box>
    </div>
  );
}

function Footer({ ctx, steps }: { ctx: Shared; steps: string[] }) {
  return (
    <div className="mt-auto flex items-end justify-between gap-4 pt-2">
      <div className="flex flex-col gap-2">
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[10pt] font-semibold">
          {steps.map((s) => (
            <li key={s} className="flex items-center gap-1.5">
              <span
                aria-hidden
                className="inline-block size-4 rounded border-[1.5px] border-black"
              />
              {s}
            </li>
          ))}
        </ul>
        <p className="text-[8pt] text-black/60">
          Aponte a câmera no QR Code para abrir o pedido no GraphicX e avançar a etapa.
        </p>
      </div>
      <div
        className="size-24 shrink-0"
        // SVG gerado no servidor a partir do id do pedido (sem dado do usuário).
        dangerouslySetInnerHTML={{ __html: ctx.qr }}
      />
    </div>
  );
}

function ArtBox({ ctx, className }: { ctx: Shared; className?: string }) {
  return (
    <figure
      className={cn(
        "flex flex-col items-center justify-center gap-1 rounded-lg border-[1.5px] border-dashed border-black p-2",
        className,
      )}
    >
      {ctx.artUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- URL assinada temporária, só para impressão.
        <img src={ctx.artUrl} alt="Arte do pedido" className="max-h-full w-full object-contain" />
      ) : (
        <p className="text-[10pt] text-black/60">
          {ctx.artIsPdf ? "Arte em PDF: veja no pedido" : "Sem miniatura da arte"}
        </p>
      )}
      <figcaption className="text-[8pt] text-black/60">{ctx.artLabel}</figcaption>
    </figure>
  );
}

function ItemSheet({
  ctx,
  item,
  index,
  total,
  last,
}: {
  ctx: Shared;
  item: Item;
  index: number;
  total: number;
  last: boolean;
}) {
  const measure = formatMeasure(item.width_cm, item.height_cm);
  const area = areaM2(item.width_cm, item.height_cm, item.quantity);
  return (
    <article className={cn(sheet, !last && "print:break-after-page")}>
      <Header
        ctx={ctx}
        code={total > 1 ? `${ctx.number}-${index}` : ctx.number}
        sub={`item ${index} de ${total}`}
      />
      <CustomerRow ctx={ctx} />
      <div className="rounded-lg border-[1.5px] border-black px-3 py-2 text-center">
        <p className="text-[26pt] leading-tight font-black uppercase">{item.description}</p>
        {item.complement && <p className="text-[11pt]">{item.complement}</p>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Box label="Medida">
          <p className="text-center text-[22pt] font-black">{measure ?? "—"}</p>
        </Box>
        <Box label="Quantidade">
          <p className="text-center text-[22pt] font-black">
            {item.quantity.toLocaleString("pt-BR")}
          </p>
        </Box>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Box label="Acabamento">{item.finishing ?? "—"}</Box>
        <Box label="Código / área">
          {[item.product_variants?.sku, area ? `${area.toLocaleString("pt-BR")} m²` : null]
            .filter(Boolean)
            .join(" · ") || "—"}
        </Box>
      </div>
      <ArtBox ctx={ctx} className="min-h-[70mm] flex-1" />
      <DatesRow ctx={ctx} />
      <Footer ctx={ctx} steps={STEPS} />
    </article>
  );
}

function OrderSheet({ ctx, items, notes }: { ctx: Shared; items: Item[]; notes: string | null }) {
  return (
    <article className={sheet}>
      <Header
        ctx={ctx}
        code={ctx.number}
        sub={`${items.length} ${items.length === 1 ? "item" : "itens"}`}
      />
      <CustomerRow ctx={ctx} />
      <DatesRow ctx={ctx} />
      <table className="w-full border-collapse text-[10pt]">
        <thead>
          <tr className="bg-black/5 text-left text-[8pt] tracking-wider uppercase">
            <th className="border border-black px-2 py-1">Item</th>
            <th className="border border-black px-2 py-1">Medida</th>
            <th className="border border-black px-2 py-1 text-right">Qtd.</th>
            <th className="border border-black px-2 py-1">Acabamento</th>
            <th className="w-14 border border-black px-2 py-1 text-center">Pronto</th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.id} className="align-top">
              <td className="border border-black px-2 py-1.5">
                <p className="font-bold">{i.description}</p>
                {(i.complement || i.product_variants?.sku) && (
                  <p className="text-[9pt]">
                    {[i.product_variants?.sku, i.complement].filter(Boolean).join(" · ")}
                  </p>
                )}
              </td>
              <td className="border border-black px-2 py-1.5 font-bold whitespace-nowrap">
                {formatMeasure(i.width_cm, i.height_cm) ?? "—"}
              </td>
              <td className="border border-black px-2 py-1.5 text-right tabular-nums">
                {i.quantity.toLocaleString("pt-BR")}
              </td>
              <td className="border border-black px-2 py-1.5">{i.finishing ?? "—"}</td>
              <td className="border border-black px-2 py-1.5 text-center">
                <span
                  aria-hidden
                  className="inline-block size-4 rounded border-[1.5px] border-black"
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ArtBox ctx={ctx} className="max-h-[80mm] min-h-[45mm]" />
      {notes && (
        <Box label="Observações">
          <p className="font-normal whitespace-pre-line">{notes}</p>
        </Box>
      )}
      <Footer ctx={ctx} steps={["Tudo impresso", "Acabamento", "Conferido", "Embalado"]} />
    </article>
  );
}
