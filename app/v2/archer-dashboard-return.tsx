"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function ArcherDashboardReturn() {
  const pathname = usePathname();
  if (!pathname.startsWith("/v2/archer")) return null;

  return (
    <nav aria-label="Navigation de l’espace Archer" className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 px-4 py-2 shadow-sm backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
        <Link href="/v2/archer" className="inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-semibold text-slate-800 hover:bg-slate-100">
          ← Tableau de bord Archer
        </Link>
        <Link href="/v2" className="inline-flex min-h-10 items-center rounded-lg bg-blue-700 px-3 text-sm font-semibold text-white hover:bg-blue-800">
          Accueil Archery Manager
        </Link>
      </div>
    </nav>
  );
}
