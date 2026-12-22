"use client";

import { Loader2, Pencil, Plus, Trash2, UserRoundPlus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ConfirmButton } from "@/components/kit/confirm-button";
import { EntityFormDialog, type FieldConfig } from "@/components/kit/entity-form";
import { SearchPicker } from "@/components/kit/search-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { formatPhone } from "@/lib/documents";
import {
  deleteContact,
  recordConsent,
  saveContact,
  searchCustomers,
  setReferral,
} from "../crm-actions";
import {
  CONSENT_CHANNEL_LABELS,
  CONSENT_CHANNELS,
  CONSENT_SOURCE_LABELS,
  CONSENT_SOURCES,
  consentSchema,
  contactSchema,
  type ConsentChannel,
} from "../crm-schema";

export type ContactRow = {
  id: string;
  name: string;
  role: string | null;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  is_primary: boolean;
  notes: string | null;
};

const CONTACT_FIELDS: FieldConfig[] = [
  { name: "name", label: "Nome" },
  { name: "role", label: "Função", placeholder: "Compras, financeiro, marketing", half: true },
  { name: "email", label: "E-mail", type: "email", half: true },
  { name: "whatsapp", label: "WhatsApp", type: "tel", half: true, placeholder: "(11) 98765-4321" },
  { name: "phone", label: "Telefone", type: "tel", half: true },
  { name: "notes", label: "Observações", type: "textarea" },
  {
    name: "is_primary",
    label: "Contato principal",
    type: "switch",
    hint: "Quem a equipe procura primeiro neste cliente.",
  },
];

export function ContactDialog({
  customerId,
  contact,
}: {
  customerId: string;
  contact?: ContactRow;
}) {
  return (
    <EntityFormDialog
      wide
      title={contact ? "Editar contato" : "Novo contato"}
      trigger={
        contact ? (
          <Button variant="ghost" size="icon" aria-label={`Editar ${contact.name}`}>
            <Pencil />
          </Button>
        ) : (
          <Button variant="outline">
            <Plus />
            Novo contato
          </Button>
        )
      }
      schema={contactSchema}
      defaultValues={{
        name: contact?.name ?? "",
        role: contact?.role ?? "",
        email: contact?.email ?? "",
        whatsapp: formatPhone(contact?.whatsapp),
        phone: formatPhone(contact?.phone),
        notes: contact?.notes ?? "",
        is_primary: contact?.is_primary ?? false,
      }}
      fields={CONTACT_FIELDS}
      action={(values) => saveContact(customerId, contact?.id ?? null, values)}
      submitLabel={contact ? "Salvar" : "Adicionar contato"}
    />
  );
}

export function DeleteContactButton({
  customerId,
  contact,
}: {
  customerId: string;
  contact: { id: string; name: string };
}) {
  return (
    <ConfirmButton
      trigger={
        <Button variant="ghost" size="icon" aria-label={`Remover ${contact.name}`}>
          <Trash2 />
        </Button>
      }
      title={`Remover ${contact.name}?`}
      description="O contato sai do cadastro do cliente. Quem já respondeu sobre ofertas não pode ser removido: o registro é a prova do consentimento."
      confirmLabel="Remover"
      action={() => deleteContact(customerId, contact.id)}
    />
  );
}

export function ConsentDialog({
  customerId,
  channel,
  contacts,
}: {
  customerId: string;
  channel: ConsentChannel;
  contacts: readonly { id: string; name: string }[];
}) {
  const fields: FieldConfig[] = [
    {
      name: "channel",
      label: "Canal",
      type: "select",
      half: true,
      options: CONSENT_CHANNELS.map((c) => ({ value: c, label: CONSENT_CHANNEL_LABELS[c] })),
    },
    {
      name: "granted",
      label: "O cliente",
      type: "select",
      half: true,
      options: [
        { value: "sim", label: "Aceita receber ofertas" },
        { value: "nao", label: "Não quer receber ofertas" },
      ],
    },
    {
      name: "source",
      label: "Como foi pedido",
      type: "select",
      half: true,
      options: CONSENT_SOURCES.map((s) => ({ value: s, label: CONSENT_SOURCE_LABELS[s] })),
    },
    ...(contacts.length > 0
      ? [
          {
            name: "contact_id",
            label: "Quem respondeu",
            type: "select" as const,
            half: true,
            options: [
              { value: "__none", label: "O próprio cliente" },
              ...contacts.map((c) => ({ value: c.id, label: c.name })),
            ],
          },
        ]
      : []),
  ];
  return (
    <EntityFormDialog
      title={`Comunicação por ${CONSENT_CHANNEL_LABELS[channel]}`}
      description="Registre só o que o cliente disse. Cada registro fica no histórico, com data e quem gravou, e não pode ser alterado."
      trigger={
        <Button variant="outline" size="sm">
          Registrar
        </Button>
      }
      schema={consentSchema}
      defaultValues={{ channel, granted: "sim", source: "balcao", contact_id: "__none" }}
      fields={fields}
      action={(values) => recordConsent(customerId, values)}
      submitLabel="Registrar"
    />
  );
}

export function ReferralEditor({
  customerId,
  current,
}: {
  customerId: string;
  current: { id: string; name: string } | null;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function save(referredBy: string | null) {
    startTransition(async () => {
      const result = await setReferral(customerId, { referred_by_customer_id: referredBy ?? "" });
      if (result.ok) {
        toast.success(result.message);
        setOpen(false);
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setText("");
          setPicked(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          <UserRoundPlus />
          {current ? "Trocar" : "Informar"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Indicado por</DialogTitle>
          <DialogDescription>Cliente que trouxe este cliente para a gráfica.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor="referral-search">Buscar cliente</Label>
          <SearchPicker
            id="referral-search"
            value={text}
            onTextChange={(t) => {
              setText(t);
              setPicked(null);
            }}
            onPick={(o) => {
              setText(o.label);
              setPicked({ id: o.value, name: o.label });
            }}
            search={(q) => searchCustomers(q, customerId)}
            minChars={2}
            placeholder="Digite o nome"
            emptyText="Nenhum cliente com esse nome."
          />
        </div>
        <DialogFooter className="gap-2">
          {current && (
            <Button variant="ghost" disabled={pending} onClick={() => save(null)}>
              Remover indicação
            </Button>
          )}
          <Button disabled={pending || !picked} onClick={() => picked && save(picked.id)}>
            {pending && <Loader2 className="animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
