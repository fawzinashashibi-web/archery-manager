import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { listMyOrganizations } from "@/lib/v2/organizations/organization-service";
import { canManageOrganizationMembershipApplications } from "@/lib/v2/organizations/membership-application-admin-service";
import { getOrganizationAdjunctManagement } from "@/lib/v2/organizations/adjunct-management-service";

const responsibilityLabels = { president: "Président", secretary: "Secrétaire", treasurer: "Trésorier", it_manager: "Responsable informatique", vice_president: "Vice-président" } as const;

const verificationLabels = {
  draft: "Brouillon",
  pending_verification: "Vérification en cours",
  verified: "Vérifiée",
  rejected: "Vérification refusée",
} as const;

async function OrganizationHomeContent({ params }: { params: Promise<{ organizationId: string }> }) {
  await requireCurrentAccount();
  const { organizationId } = await params;
  const supabase = await createClient();
  const organizations = await listMyOrganizations(supabase);
  const organization = organizations.find((item) => item.organizationId === organizationId);
  if (!organization) redirect("/v2/organisations");

  const roles = organization.responsibilities;
  const isPresident = roles.includes("president");
  const isVicePresident = roles.includes("vice_president");
  const isSecretary = roles.includes("secretary");
  const isItManager = roles.includes("it_manager");
  const canManageMembershipApplications = await canManageOrganizationMembershipApplications(supabase, organizationId);
  let canViewAdjunctManagement = false;
  try {
    await getOrganizationAdjunctManagement(supabase, organizationId);
    canViewAdjunctManagement = true;
  } catch {
    // The scoped RPC is the authority; a visible link never grants access.
  }

  return (
    <section className="v2-organizations-content">
      <Link className="v2-auth-brand" href="/v2/organisations">← Mes Organisations</Link>
      <p className="v2-eyebrow">ESPACE ORGANISATION</p>
      <div className="v2-org-card">
        <div className="v2-org-card-top">
          <div>
            <h1>{organization.displayName}</h1>
            {organization.legalName ? <p>{organization.legalName}</p> : null}
          </div>
          <span className={organization.verificationStatus === "verified" ? "v2-org-status is-verified" : "v2-org-status"}>
            {verificationLabels[organization.verificationStatus]}
          </span>
        </div>
        {organization.isProvisional ? (
          <p className="v2-org-provisional">Espace provisoire : la fiche n’a pas encore été vérifiée. Les fonctions réservées aux Organisations vérifiées ne sont pas disponibles.</p>
        ) : null}
        <p className="v2-auth-intro">
          {roles.length ? `Vos responsabilités : ${roles.map((role) => responsibilityLabels[role]).join(", ")}.` : "Vous disposez d’un accès membre à cet espace."}
        </p>
      </div>

      <div className="v2-org-empty">
        <h2>Calendrier et activités</h2>
        <p>Consulter les entraînements collectifs, compétitions et événements organisés par votre Organisation.</p>
        <Link className="v2-org-edit-link" href={`/v2/organisations/${organizationId}/activites`}>Ouvrir le calendrier →</Link>
      </div>
      <div className="v2-org-empty">
        <h2>Vie de l’Organisation</h2>
        <p>Accédez aux tâches courantes correspondant à vos droits. Les actions restent contrôlées côté serveur ; les liens affichés ne confèrent aucun droit supplémentaire.</p>
        <div className="v2-org-list">
          {(isPresident || isVicePresident || isSecretary || canManageMembershipApplications) ? (
            <article className="v2-org-card">
              <h3>Membres et adhésions</h3>
              <p>Consulter les membres actifs et suivre les candidatures reçues.</p>
              <Link className="v2-org-edit-link" href={`/v2/organisations/${organizationId}/membres`}>Consulter les membres →</Link>
              {canManageMembershipApplications ? <Link className="v2-org-edit-link" href={`/v2/organisations/${organizationId}/adhesions`}>Traiter les demandes d’adhésion →</Link> : null}
            </article>
          ) : null}
          {(isPresident || isVicePresident) ? (
            <article className="v2-org-card">
              <h3>Inscriptions et cotisations</h3>
              <p>Définir les formules et les tarifs affichés aux candidats avant leur demande d’adhésion.</p>
              <Link className="v2-org-edit-link" href={`/v2/organisations/${organizationId}/offres-adhesion`}>Gérer les formules et cotisations →</Link>
            </article>
          ) : null}
          {organization.verificationStatus === "verified" ? (
            <article className="v2-org-card">
              <h3>Profil public</h3>
              <p>Consulter les informations visibles par les visiteurs.</p>
              <Link className="v2-org-edit-link" href={"/v2/organisations/publiques/" + organizationId}>Voir le profil public →</Link>
            </article>
          ) : null}
          {(isPresident || isVicePresident) ? (
            <article className="v2-org-card">
              <h3>Responsabilités et bureau</h3>
              <p>Gérer les responsabilités applicatives et les déclarations de composition statutaire.</p>
              <Link className="v2-org-edit-link" href={`/v2/organisations/${organizationId}/responsables`}>Gérer les responsables →</Link>
              <Link className="v2-org-edit-link" href={`/v2/organisations/${organizationId}/composition-statutaire`}>Composition statutaire →</Link>
              <Link className="v2-org-edit-link" href={`/v2/organisations/${organizationId}/changement-bureau`}>Changement de bureau →</Link>
            </article>
          ) : null}
          {canViewAdjunctManagement ? (
            <article className="v2-org-card">
              <h3>Adjoints du Secrétaire et du Trésorier</h3>
              <p>Nommer l’adjoint de votre responsabilité, définir sa mission et gérer son activation temporaire.</p>
              <Link className="v2-org-edit-link" href={"/v2/organisations/" + organizationId + "/adjoints"}>Gérer les adjoints →</Link>
            </article>
          ) : null}
          {(isPresident || isVicePresident || isItManager) ? (
            <article className="v2-org-card">
              <h3>Accès à l’espace</h3>
              <p>Consulter et administrer les accès techniques selon les autorisations accordées.</p>
              <Link className="v2-org-edit-link" href={`/v2/organisations/${organizationId}/acces`}>Administrer les accès →</Link>
            </article>
          ) : null}
          {(isPresident || isVicePresident) ? (
            <article className="v2-org-card">
              <h3>Identité et visibilité publique</h3>
              <p>Gérer les informations publiques de l’Organisation et choisir quelles coordonnées facultatives sont publiées.</p>
              <Link className="v2-org-edit-link" href={"/v2/organisations/" + organizationId + "/profil-public"}>Modifier le profil public →</Link>
            </article>
          ) : null}
          {isPresident && organization.verificationStatus === "draft" ? (
            <article className="v2-org-card">
              <h3>Fiche Organisation</h3>
              <p>Compléter les informations de base avant la procédure de vérification.</p>
              <Link className="v2-org-edit-link" href={`/v2/organisations/${organizationId}/modifier`}>Modifier la fiche →</Link>
            </article>
          ) : null}
          {!isPresident && !isVicePresident && !isSecretary && !isItManager ? (
            <article className="v2-org-card">
              <h3>Votre espace membre</h3>
              <p>Les fonctions réservées aux responsables ne sont pas accessibles avec vos droits actuels.</p>
            </article>
          ) : null}
        </div>
      </div>
      <Link className="v2-auth-brand" href="/v2/organisations">← Retour à mes Organisations</Link>
    </section>
  );
}

export default function OrganizationHomePage({ params }: { params: Promise<{ organizationId: string }> }) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement de l’espace Organisation…</section>}>
        <OrganizationHomeContent params={params} />
      </Suspense>
    </main>
  );
}
