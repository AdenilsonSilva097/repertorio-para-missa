import Link from "next/link";
import { cn } from "@/lib/utils";

/** As duas partes da aba Músicas: as músicas e os momentos criados (além dos da missa). */
export function AbasDeMusicas({ atual }: { atual: "musicas" | "momentos" }) {
  const abas = [
    { valor: "musicas", rotulo: "Músicas", href: "/musicas" },
    { valor: "momentos", rotulo: "Momentos", href: "/momentos" },
  ] as const;
  return (
    <nav aria-label="Músicas e momentos" className="mb-4 flex overflow-hidden rounded-xl border bg-card">
      {abas.map((a) => (
        <Link
          key={a.valor}
          href={a.href}
          aria-current={atual === a.valor ? "page" : undefined}
          className={cn(
            "flex h-10 flex-1 items-center justify-center px-2 text-sm font-medium transition-colors [&+&]:border-l",
            atual === a.valor ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
          )}
        >
          {a.rotulo}
        </Link>
      ))}
    </nav>
  );
}
