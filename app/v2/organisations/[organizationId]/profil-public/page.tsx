import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { listMyOrganizations } from "@/lib/v2/organizations/organization-service";
import { getMyOrganizationPublicProfile } from "@/lib/v2/organizations/organization-public-profile-service";
import { removeOrganizationLogoAction, saveOrganizationPublicProfileAction, uploadOrganizationLogoAction } from "../../actions";

async function PublicProfileContent({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ erreur?: string; enregistre?: string; logo?: string }>;
}) {
  await requireCurrentAccount();
  const [{ organizationId }, query] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const organizations = await listMyOrganizations(supabase);
  const organization = organizations.find((item) => item.organizationId === organizationId);
  if (!organization || !organization.responsibilities.some((role) => role === "president" || role === "vice_president")) {
    redirect("/v2/organisations");
  }

  let profile;
  try {
    profile = await getMyOrganizationPublicProfile(supabase, organizationId);
  } catch {
    redirect("/v2/organisations/" + encodeURIComponent(organizationId));
  }

  return (
    <section className="v2-auth-card" aria-labelledby="organization-public-profile-title">
      <Link className="v2-auth-brand" href={"/v2/organisations/" + organizationId}>← Espace Organisation</Link>
      <p className="v2-eyebrow">IDENTITÉ ET VISIBILITÉ</p>
      <h1 id="organization-public-profile-title">Profil public de {organization.displayName}</h1>
      <p className="v2-auth-intro">Les informations d’identité ci-dessous seront publiques lorsque l’Organisation sera vérifiée. Les coordonnées facultatives restent masquées tant que vous ne cochez pas leur publication.</p>
      {query.erreur === "enregistrement" ? <p className="v2-auth-error" role="alert">Enregistrement impossible. Vérifiez les champs et vos droits.</p> : null}
      {query.enregistre === "1" ? <p role="status">Profil enregistré.</p> : null}
      {query.logo === "1" ? <p role="status">Logo mis à jour.</p> : null}
      {query.logo === "retire" ? <p role="status">Logo supprimé.</p> : null}
      {query.erreur === "logo" ? <p className="v2-auth-error" role="alert">Téléversement impossible. Utilisez un fichier PNG, JPEG ou WebP de 5 Mo maximum.</p> : null}
      {query.erreur === "suppression-logo" ? <p className="v2-auth-error" role="alert">La suppression du logo n’a pas pu être finalisée.</p> : null}
      <h2>Logo de l’Organisation</h2>
        {profile.logoUrl ? (
          <img src={profile.logoUrl} alt={"Logo actuel de " + organization.displayName} className="max-h-36 max-w-56 object-contain" />
        ) : <p>Aucun logo enregistré.</p>}
        <form action={uploadOrganizationLogoAction} className="v2-auth-form">
          <input type="hidden" name="organization_id" value={organizationId} />
          <label htmlFor="organization-logo-file">Choisir un logo (PNG, JPEG ou WebP — 5 Mo maximum)</label>
          <input id="organization-logo-file" name="logo_file" type="file" accept="image/png,image/jpeg,image/webp" required />
          <button type="submit">Téléverser le logo</button>
        </form>
        {profile.logoUrl ? (
          <form action={removeOrganizationLogoAction} className="v2-auth-form">
            <input type="hidden" name="organization_id" value={organizationId} />
            <button type="submit" className="v2-auth-secondary">Supprimer le logo</button>
          </form>
        ) : null}
        <form action={saveOrganizationPublicProfileAction} className="v2-auth-form">
          <input type="hidden" name="organization_id" value={organizationId} />
          <h2>Identité publique obligatoire</h2>
        <label htmlFor="organization-acronym">Acronyme</label>
        <input id="organization-acronym" name="acronym" required minLength={1} maxLength={32} defaultValue={profile.acronym} />
        <label htmlFor="organization-initials">Sigle / initiales</label>
        <input id="organization-initials" name="initials" required minLength={1} maxLength={12} defaultValue={profile.initials} />
        <label htmlFor="organization-city">Ville du siège</label>
        <input id="organization-city" name="city" required minLength={2} maxLength={120} defaultValue={profile.city} />
        <label htmlFor="organization-president-name">Nom du Président actuel</label>
        <input id="organization-president-name" name="current_president_name" required minLength={2} maxLength={160} defaultValue={profile.currentPresidentName} />
        <label htmlFor="organization-public-email">Adresse e-mail publique de contact</label>
        <input id="organization-public-email" name="public_contact_email" type="email" required defaultValue={profile.publicContactEmail} />
        <h2>Coordonnées facultatives</h2>
        <label htmlFor="organization-phone">Téléphone public</label>
        <input id="organization-phone" name="public_phone" type="tel" maxLength={40} defaultValue={profile.publicPhone ?? ""} />
        <label className="flex items-center gap-2">
          <input type="checkbox" name="phone_is_public" defaultChecked={profile.phoneIsPublic} />
          Publier le numéro de téléphone
        </label>
        <label htmlFor="organization-website">Site Internet</label>
        <input id="organization-website" name="website" type="url" placeholder="https://" defaultValue={profile.website ?? ""} />
        <label className="flex items-center gap-2">
          <input type="checkbox" name="website_is_public" defaultChecked={profile.websiteIsPublic} />
          Publier le site Internet
        </label>
        <label htmlFor="organization-description">Présentation de l’Organisation</label>
        <textarea id="organization-description" name="description" rows={5} maxLength={3000} defaultValue={profile.description ?? ""} />
        <label className="flex items-center gap-2">
          <input type="checkbox" name="description_is_public" defaultChecked={profile.descriptionIsPublic} />
          Publier la présentation
        </label>
        <button type="submit">Enregistrer le profil public <span aria-hidden="true">→</span></button>
      </form>
      <p className="v2-auth-legal">Le nom, l’acronyme, les initiales, la ville, le nom du Président et l’e-mail de contact sont publics après vérification. Chaque coordonnée facultative possède son propre réglage de visibilité. Les brouillons ne sont jamais renvoyés par le service public.</p>
    </section>
  );
}

export default function OrganizationPublicProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ erreur?: string; enregistre?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement du profil public…</section>}>
        <PublicProfileContent params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
