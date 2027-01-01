"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "./compte/actions";

export default function ArcherDashboardReturn() {
  const pathname = usePathname();
  if (!pathname.startsWith("/v2/archer")) return null;

  return (
    <nav aria-label="Navigation de l’espace Archer" className="scorecard-print-navigation sticky top-0 z-40 border-b border-slate-200 bg-white/95 px-3 py-2 shadow-sm backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
        <Link href="/v2/archer" className="inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-semibold text-slate-800 hover:bg-slate-100">
          ← Tableau de bord Archer
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/v2" className="inline-flex min-h-10 items-center rounded-lg bg-blue-700 px-3 text-sm font-semibold text-white hover:bg-blue-800">
            Accueil Archery Manager
          </Link>
          <form action={signOut}>
            <button type="submit" className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-100">
              Se déconnecter
            </button>
          </form>
        </div>
      </div>
    </nav>
  );
}
