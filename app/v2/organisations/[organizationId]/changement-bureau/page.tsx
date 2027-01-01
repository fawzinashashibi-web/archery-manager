import Link from "next/link";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { getOrganizationBoardChangeCycle } from "@/lib/v2/organizations/board-change-service";
import BoardChangeEditor from "./board-change-editor";

async function Content({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ ouvert?: string; envoye?: string; erreur?: string }>;
}) {
  await requireCurrentAccount();
  const [{ organizationId }, query] = await Promise.all([params, searchParams]);
  const client = await createClient();
  const cycle = await getOrganizationBoardChangeCycle(client, organizationId);
  const members = cycle?.eligible_members ?? [];
  const error = query.erreur === "ouverture"
    ? "Impossible d’ouvrir la procédure. Vérifiez vos droits et l’existence d’une procédure en cours."
    : query.erreur === "declaration"
      ? "La déclaration n’a pas pu être transmise. Vérifiez les informations et votre habilitation."
      : null;

  return (
    <section className="v2-organizations-content">
      <Link className="v2-auth-brand" href="/v2/organisations">← Mes Organisations</Link>
      <p className="v2-eyebrow">GOUVERNANCE</p>
      <h1>Changement de bureau</h1>
      <p className="v2-auth-intro">La procédure exige deux déclarations indépendantes. Le système vérifie leur concordance sans révéler la première déclaration au second déclarant.</p>
      <BoardChangeEditor
        organizationId={organizationId}
        cycle={cycle}
        members={members}
        opened={query.ouvert === "1"}
        submitted={query.envoye === "1"}
        error={error}
      />
      <Link className="v2-auth-brand" href="/v2/organisations">← Retour aux Organisations</Link>
    </section>
  );
}

export default function Page({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ ouvert?: string; envoye?: string; erreur?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement de la procédure…</section>}>
        <Content params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
