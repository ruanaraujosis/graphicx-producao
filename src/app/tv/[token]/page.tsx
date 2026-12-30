import type { Metadata } from "next";
import { MonitorX } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { loadTvSnapshot } from "./data";
import { ForgetTv } from "./forget-tv";
import { RetryTv } from "./retry-tv";
import { TvBoard } from "./tv-board";

export const metadata: Metadata = {
  title: "Painel da produção",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function TvPage({ params }: PageProps<"/tv/[token]">) {
  return (
    // O painel é sempre escuro, independente do tema do aparelho.
    <div className="dark min-h-dvh bg-background text-foreground">
      <Suspense fallback={<div className="min-h-dvh bg-black" />}>
        <Painel params={params} />
      </Suspense>
    </div>
  );
}

async function Painel({ params }: { params: PageProps<"/tv/[token]">["params"] }) {
  const { token } = await params;
  let snapshot;
  try {
    snapshot = await loadTvSnapshot(token);
  } catch (e) {
    // Fim de uma pré-renderização: volta ao Next (não é falha do banco).
    unstable_rethrow(e);
    console.error(
      "[tv] painel não carregado; tentando de novo",
      e instanceof Error ? e.message : e,
    );
    // Falha passageira do banco: não apaga o link salvo; tenta de novo sozinha.
    return <RetryTv />;
  }
  if (!snapshot) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-8 text-center">
        <MonitorX className="size-16 text-muted-foreground" aria-hidden />
        <h1 className="text-3xl font-bold">TV desligada ou link inválido</h1>
        <p className="text-xl text-muted-foreground">
          Conecte de novo com um código: é só tocar abaixo.
        </p>
        <ForgetTv />
      </main>
    );
  }
  return <TvBoard token={token} initial={snapshot} />;
}
