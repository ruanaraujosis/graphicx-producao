import Link from "next/link";
import { cn } from "cn";

const TABS = [
  { href: "/relatorios/vendas", label: "Vendas" },
  { href: "/relatorios/sla", label: "Desempenho (SLA)" },
  { href: "/relatorios/os", label: "Ordens de serviço" },
] as const;

/** Abas entre os relatórios. */
export function ReportTabs({ current }: { current: (typeof TABS)[number]["href"] }) {
  return (
    <nav aria-label="Relatórios" className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <ul className="flex w-max gap-1 border-b">
        {TABS.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              aria-current={current === t.href ? "page" : undefined}
              className={cn(
                "-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                current === t.href
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
