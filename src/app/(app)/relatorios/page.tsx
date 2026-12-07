import { redirect } from "next/navigation";

/** Por enquanto o módulo tem um relatório só: o de vendas. */
export default function RelatoriosPage() {
  redirect("/relatorios/vendas");
}
