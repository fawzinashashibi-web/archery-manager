import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { listMyOrganizations } from "@/lib/v2/organizations/organization-service";
import { updateOrganizationDraftAction } from "../../actions";

async function EditOrganizationContent({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ erreur?: string }>;
}) {
  await requireCurrentAccount();
  const [{ organizationId }, { erreur }] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const organizations = await listMyOrganizations(supabase);
  const organization = organizations.find((item) => item.organizationId === organizationId);

  if (
    !organization ||
    organization.verificationStatus !== "draft" ||
    !organization.responsibilities.includes("president")
  ) {
    redirect("/v2/organisations");
  }

  return (
    <section className="v2-auth-card" aria-labelledby="v2-edit-organization-title">
      <Link className="v2-auth-brand" href="/v2/organisations">← Mes Organisations</Link>
      <p className="v2-eyebrow">FICHE EN BROUILLON</p>
      <h1 id="v2-edit-organization-title">Modifier l’Organisation</h1>
      <p className="v2-auth-intro">Seul le responsable principal provisoire peut modifier ces informations tant que la fiche est en brouillon.</p>
      {erreur === "modification" ? <p className="v2-auth-error" role="alert">La fiche n’a pas pu être modifiée. Vérifiez vos droits et réessayez.</p> : null}
      <form action={updateOrganizationDraftAction} className="v2-auth-form">
        <input type="hidden" name="organization_id" value={organization.organizationId} />
        <label htmlFor="organization-display-name">Nom de l’Organisation</label>
        <input id="organization-display-name" name="display_name" type="text" minLength={2} maxLength={160} defaultValue={organization.displayName} required />
        <label htmlFor="organization-legal-name">Dénomination légale (facultatif)</label>
        <input id="organization-legal-name" name="legal_name" type="text" minLength={2} maxLength={200} defaultValue={organization.legalName ?? ""} />
        <button type="submit">Enregistrer les modifications <span aria-hidden="true">→</span></button>
      </form>
      <p className="v2-auth-legal">Cette opération ne modifie ni l’état de vérification, ni les responsabilités, ni les droits d’accès.</p>
    </section>
  );
}

export default function EditOrganizationPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ erreur?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement de la fiche…</section>}>
        <EditOrganizationContent params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
