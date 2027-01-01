import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { getPublicOrganizationProfile } from "@/lib/v2/organizations/organization-public-profile-service";

async function PublicOrganizationContent({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  const supabase = await createClient();
  const profile = await getPublicOrganizationProfile(supabase, organizationId);
  if (!profile) notFound();

  return (
    <section className="v2-auth-card" aria-labelledby="public-organization-title">
      <Link className="v2-auth-brand" href="/v2">Archery Manager</Link>
      {profile.logoUrl ? (
        <img
          src={profile.logoUrl}
          alt={"Logo de " + profile.displayName}
          className="mx-auto max-h-40 max-w-56 object-contain"
          referrerPolicy="no-referrer"
        />
      ) : null}
      <p className="v2-eyebrow">{profile.acronym} · {profile.initials}</p>
      <h1 id="public-organization-title">{profile.displayName}</h1>
      {profile.description ? <p className="v2-auth-intro">{profile.description}</p> : null}
      <dl className="space-y-3">
        <div>
          <dt className="font-semibold">Ville du siège</dt>
          <dd>{profile.city}</dd>
        </div>
        <div>
          <dt className="font-semibold">Président</dt>
          <dd>{profile.currentPresidentName}</dd>
        </div>
        <div>
          <dt className="font-semibold">Contact</dt>
          <dd><a href={"mailto:" + profile.publicContactEmail}>{profile.publicContactEmail}</a></dd>
        </div>
        {profile.publicPhone ? (
          <div><dt className="font-semibold">Téléphone</dt><dd><a href={"tel:" + profile.publicPhone}>{profile.publicPhone}</a></dd></div>
        ) : null}
        {profile.website ? (
          <div><dt className="font-semibold">Site Internet</dt><dd><a href={profile.website} target="_blank" rel="noopener noreferrer">{profile.website}</a></dd></div>
        ) : null}
      </dl>
      <div className="v2-auth-form">
        <Link className="v2-primary-action" href={`/v2/adhesion/${encodeURIComponent(organizationId)}`}>
          Consulter les cotisations et demander une adhésion <span aria-hidden="true">→</span>
        </Link>
      </div>
    </section>
  );
}

export default function PublicOrganizationPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement du profil public…</section>}>
        <PublicOrganizationContent params={params} />
      </Suspense>
    </main>
  );
}
