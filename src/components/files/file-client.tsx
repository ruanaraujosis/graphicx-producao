"use client";

import { Download, FolderPlus, Loader2, Pencil, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { ConfirmButton } from "@/components/kit/confirm-button";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { contentTypeFor } from "@/lib/files/content-types";
import { FILES_BUCKET, FILE_ACCEPT, fileProblem, formatBytes } from "@/lib/files/rules";
import { createClient } from "@/lib/supabase/client";
import {
  createFolder,
  deleteFile,
  deleteFolder,
  fileDownloadUrl,
  prepareFileUpload,
  registerFile,
  renameFolder,
  updateFile,
} from "@/app/(app)/arquivos/actions";

export type FolderOption = { id: string; name: string };
export type FileLinks = { customerId?: string; orderId?: string; productId?: string };

const selectClass = "min-h-11 w-full rounded-lg border bg-background px-3 text-sm md:min-h-9";

/** Enviar um ou mais arquivos, com pasta, etiquetas e (opcional) vínculo fixo. */
export function UploadFilesDialog({
  folders,
  links,
  defaultFolderId,
  triggerLabel = "Enviar arquivos",
}: {
  folders: FolderOption[];
  links?: FileLinks;
  defaultFolderId?: string | null;
  triggerLabel?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [folderId, setFolderId] = useState(defaultFolderId ?? "");
  const [tags, setTags] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const ids = { file: useId(), folder: useId(), tags: useId() };

  const total = files.reduce((s, f) => s + f.size, 0);

  function submit() {
    startTransition(async () => {
      let sent = 0;
      for (const [i, file] of files.entries()) {
        setProgress(`Enviando ${i + 1} de ${files.length}: ${file.name}`);
        const prep = await prepareFileUpload({ fileName: file.name, size: file.size });
        if (!prep.ok) {
          toast.error(`${file.name}: ${prep.error}`);
          continue;
        }
        // O tipo gravado segue o formato do arquivo, não o informado pelo sistema.
        const type = contentTypeFor(file.name) ?? "application/octet-stream";
        const { error } = await createClient()
          .storage.from(FILES_BUCKET)
          .upload(prep.data.path, new Blob([file], { type }), { contentType: type, upsert: false });
        if (error) {
          toast.error(`${file.name}: falha no envio. Tente de novo.`);
          continue;
        }
        const r = await registerFile({
          path: prep.data.path,
          name: file.name,
          size: file.size,
          mimeType: type,
          folderId: folderId || null,
          tags: tags.split(","),
          ...links,
        });
        if (!r.ok) toast.error(`${file.name}: ${r.error}`);
        else sent++;
      }
      setProgress(null);
      if (sent > 0) {
        toast.success(sent === 1 ? "Arquivo enviado." : `${sent} arquivos enviados.`);
        setFiles([]);
        setTags("");
        if (input.current) input.current.value = "";
        setOpen(false);
        router.refresh();
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !pending && setOpen(v)}>
      <DialogTrigger asChild>
        <Button className="min-h-11 md:min-h-9">
          <Upload />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Enviar arquivos</DialogTitle>
          <DialogDescription>
            PDF, AI, CDR, SVG, EPS, PSD, PNG, JPG, TIFF, WEBP ou ZIP, até 50 MB cada.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={ids.file}>Arquivos</Label>
            <Input
              ref={input}
              id={ids.file}
              type="file"
              multiple
              accept={FILE_ACCEPT}
              disabled={pending}
              onChange={(e) => {
                const list = Array.from(e.target.files ?? []);
                const bad = list
                  .map((f) => [f, fileProblem(f.name, f.size)] as const)
                  .filter(([, p]) => p);
                for (const [f, p] of bad) toast.error(`${f.name}: ${p}`);
                setFiles(list.filter((f) => !fileProblem(f.name, f.size)));
              }}
            />
            {files.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {files.length} {files.length === 1 ? "arquivo" : "arquivos"} · {formatBytes(total)}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={ids.folder}>Pasta</Label>
            <select
              id={ids.folder}
              className={selectClass}
              value={folderId}
              disabled={pending}
              onChange={(e) => setFolderId(e.target.value)}
            >
              <option value="">Sem pasta</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={ids.tags}>Etiquetas</Label>
            <Input
              id={ids.tags}
              value={tags}
              maxLength={400}
              disabled={pending}
              placeholder="Ex.: logo, vetor, cliente vip"
              onChange={(e) => setTags(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">Separe por vírgula. Até 10 etiquetas.</p>
          </div>
          {progress && (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              <span className="truncate">{progress}</span>
            </p>
          )}
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" disabled={pending}>
              Cancelar
            </Button>
          </DialogClose>
          <Button disabled={pending || files.length === 0} onClick={submit}>
            {pending ? <Loader2 className="animate-spin" /> : <Upload />}
            Enviar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Baixar por link temporário. */
export function DownloadFileButton({ id, name }: { id: string; name: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-11 md:size-9"
      aria-label={`Baixar ${name}`}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const r = await fileDownloadUrl(id);
          if (!r.ok) toast.error(r.error);
          else window.location.assign(r.data.url);
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <Download />}
    </Button>
  );
}

/** Renomear, mudar de pasta e trocar etiquetas. */
export function EditFileDialog({
  file,
  folders,
}: {
  file: { id: string; name: string; folderId: string | null; tags: string[] };
  folders: FolderOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(file.name);
  const [folderId, setFolderId] = useState(file.folderId ?? "");
  const [tags, setTags] = useState(file.tags.join(", "));
  const [pending, startTransition] = useTransition();
  const ids = { name: useId(), folder: useId(), tags: useId() };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-11 md:size-9"
          aria-label={`Editar ${file.name}`}
        >
          <Pencil />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Editar arquivo</DialogTitle>
          <DialogDescription>
            O conteúdo não muda; só o nome, a pasta e as etiquetas.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={ids.name}>Nome</Label>
            <Input
              id={ids.name}
              value={name}
              maxLength={200}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={ids.folder}>Pasta</Label>
            <select
              id={ids.folder}
              className={selectClass}
              value={folderId}
              onChange={(e) => setFolderId(e.target.value)}
            >
              <option value="">Sem pasta</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={ids.tags}>Etiquetas</Label>
            <Input
              id={ids.tags}
              value={tags}
              maxLength={400}
              onChange={(e) => setTags(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">Separe por vírgula. Até 10 etiquetas.</p>
          </div>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancelar</Button>
          </DialogClose>
          <Button
            disabled={pending || !name.trim()}
            onClick={() =>
              startTransition(async () => {
                const r = await updateFile({ id: file.id, name, folderId: folderId || null, tags });
                if (!r.ok) toast.error(r.error);
                else {
                  toast.success(r.message);
                  setOpen(false);
                  router.refresh();
                }
              })
            }
          >
            {pending && <Loader2 className="animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteFileButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  return (
    <ConfirmButton
      trigger={
        <Button
          variant="ghost"
          size="icon"
          className="size-11 text-destructive md:size-9"
          aria-label={`Apagar ${name}`}
        >
          <Trash2 />
        </Button>
      }
      title="Apagar arquivo?"
      description={`"${name}" será apagado de vez. Não dá para desfazer.`}
      confirmLabel="Apagar"
      action={async () => {
        const r = await deleteFile(id);
        if (r.ok) router.refresh();
        return r;
      }}
    />
  );
}

/** Criar ou renomear pasta. */
export function FolderDialog({ folder }: { folder?: FolderOption }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(folder?.name ?? "");
  const [pending, startTransition] = useTransition();
  const id = useId();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {folder ? (
          <Button
            variant="ghost"
            size="icon"
            className="size-11 md:size-9"
            aria-label={`Renomear a pasta ${folder.name}`}
          >
            <Pencil />
          </Button>
        ) : (
          <Button variant="outline" className="min-h-11 md:min-h-9">
            <FolderPlus />
            Nova pasta
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{folder ? "Renomear pasta" : "Nova pasta"}</DialogTitle>
          <DialogDescription>Ex.: Logos de clientes, Modelos, Fontes.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor={id}>Nome da pasta</Label>
          <Input id={id} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancelar</Button>
          </DialogClose>
          <Button
            disabled={pending || !name.trim()}
            onClick={() =>
              startTransition(async () => {
                const r = folder ? await renameFolder(folder.id, name) : await createFolder(name);
                if (!r.ok) toast.error(r.error);
                else {
                  toast.success(r.message);
                  setOpen(false);
                  if (!folder) setName("");
                  router.refresh();
                }
              })
            }
          >
            {pending && <Loader2 className="animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteFolderButton({ folder }: { folder: FolderOption }) {
  const router = useRouter();
  return (
    <ConfirmButton
      trigger={
        <Button
          variant="ghost"
          size="icon"
          className="size-11 text-destructive md:size-9"
          aria-label={`Apagar a pasta ${folder.name}`}
        >
          <Trash2 />
        </Button>
      }
      title="Apagar pasta?"
      description={`A pasta "${folder.name}" some, mas os arquivos dela continuam, sem pasta.`}
      confirmLabel="Apagar pasta"
      action={async () => {
        const r = await deleteFolder(folder.id);
        if (r.ok) router.push("/arquivos");
        return r;
      }}
    />
  );
}
