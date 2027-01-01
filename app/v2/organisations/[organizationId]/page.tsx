import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { listMyOrganizations } from "@/lib/v2/organizations/organization-service";
import { canManageOrganizationMembershipApplications } from "@/lib/v2/organizations/membership-application-admin-service";
import { getOrganizationAdjunctManagement } from "@/lib/v2/organizations/adjunct-management-service";

const responsibilityLabels = { president: "Président", secretary: "Secrétaire", treasurer: "Trésorier", it_manager: "Responsable informatique", vice_president: "Vice-président" } as const;
const verificationLabels = { draft: "Brouillon", pending_verification: "Vérification en cours", verified: "Vérifiée", rejected: "Vérification refusée" } as const;

const organizationNavigation = [
  { id: "tableau-de-bord", label: "Tableau de bord", icon: "⌂", items: [] },
  { id: "identite-histoire", label: "Identité & Histoire", icon: "◇", items: [
    ["Identité légale", "identite-legale"], ["Paramètres et visibilité", "parametres-visibilite"],
    ["Organisation", "organisation-interne"], ["Histoire de l’organisation", "histoire-organisation"],
    ["Histoire des locaux et lieux de pratique", "histoire-lieux"],
  ] },
  { id: "administration", label: "Administration", icon: "▤", items: [
    ["Gestion des adhésions", "gestion-adhesions"], ["Finances", "finances"],
    ["Bureau", "bureau"], ["Comité directeur", "comite-directeur"],
    ["Responsabilités fonctionnelles", "responsabilites-fonctionnelles"], ["Délégations et continuité", "delegations-continuite"],
    ["Permissions", "permissions"], ["Permissions des inventaires", "inventaire-permissions"], ["Communication", "communication"], ["Documents", "documents"],
    ["Matériel archerie", "inventaire-archerie"], ["Matériel atelier et travaux", "inventaire-atelier"],
    ["Cibles et supports", "inventaire-cibles"],
  ] },
  { id: "evenements", label: "Événements", icon: "◷", items: [
    ["Événements internes", "evenements-internes"], ["Événements externes", "evenements-externes"],
    ["Organisation des concours", "organisation-concours"], ["Mandats", "mandats"],
    ["Inscriptions", "inscriptions"], ["Résultats", "resultats"],
  ] },
  { id: "formation", label: "Formation", icon: "◎", items: [
    ["Accueil et présentation", "formation-accueil"], ["Progression et grades", "progression-grades"],
    ["Formateurs de la saison", "formateurs"], ["Calendrier de la formation", "calendrier-formation"],
    ["Passages d’archers", "passages-archers"], ["Attribution du matériel", "attribution-materiel"],
  ] },
] as const;

const workspaceSections = [
  { id: "identite-histoire", title: "Identité & Histoire", description: "Identité de l’organisation, paramètres de visibilité, présentation de son fonctionnement et mémoire de ses lieux.", links: [["Identité légale", "identite-legale"], ["Paramètres et visibilité", "parametres-visibilite"], ["Organisation", "organisation-interne"], ["Histoire de l’organisation", "histoire-organisation"], ["Histoire des locaux et lieux de pratique", "histoire-lieux"]] },
  { id: "administration", title: "Administration", description: "Adhésions, finances, responsables, permissions, communication, documents et inventaires.", links: [["Gestion des adhésions", "gestion-adhesions"], ["Finances", "finances"], ["Bureau", "bureau"], ["Comité directeur", "comite-directeur"], ["Responsabilités fonctionnelles", "responsabilites-fonctionnelles"], ["Délégations et continuité", "delegations-continuite"], ["Permissions", "permissions"], ["Permissions des inventaires", "inventaire-permissions"], ["Communication", "communication"], ["Documents", "documents"], ["Matériel archerie", "inventaire-archerie"], ["Matériel atelier et travaux", "inventaire-atelier"], ["Cibles et supports", "inventaire-cibles"]] },
  { id: "evenements", title: "Événements", description: "Activités internes, événements externes et gestion complète des concours et compétitions.", links: [["Événements internes", "evenements-internes"], ["Événements externes", "evenements-externes"], ["Organisation des concours", "organisation-concours"], ["Mandats", "mandats"], ["Inscriptions", "inscriptions"], ["Résultats", "resultats"]] },
  { id: "formation", title: "Formation", description: "Accueil, progression des archers, formateurs, calendriers, passages et attribution du matériel.", links: [["Accueil et présentation", "formation-accueil"], ["Progression et grades", "progression-grades"], ["Formateurs de la saison", "formateurs"], ["Calendrier de la formation", "calendrier-formation"], ["Passages d’archers", "passages-archers"], ["Attribution du matériel", "attribution-materiel"]] },
] as const;

function organizationRoute(organizationId: string, sectionId: string): string | null {
  const routes: Record<string, string> = {
    "identite-legale": "modifier",
    "parametres-visibilite": "profil-public",
    "organisation-interne": "composition-statutaire",
    "gestion-adhesions": "adhesions",
    "bureau": "composition-statutaire",
    "comite-directeur": "composition-statutaire",
    "responsabilites-fonctionnelles": "responsabilites-fonctionnelles",
    "delegations-continuite": "adjoints",
    "permissions": "acces",
    "inventaire-permissions": "inventaire-permissions",
    "documents": "documents",
    "evenements-internes": "activites",
    "evenements-externes": "activites",
    "inventaire-archerie": "inventaire-archerie",
    "inventaire-atelier": "inventaire-atelier",
    "inventaire-cibles": "inventaire-cibles",
  };
  const route = routes[sectionId];
  return route ? `/v2/organisations/${organizationId}/${route}` : null;
}

function OrganizationNavigation({ organizationId, isPresident }: { organizationId: string; isPresident: boolean }) {
  return (
    <aside className="v2-workspace-sidebar">
      <Link className="v2-workspace-back" href="/v2/organisations">← Mes Organisations</Link>
      <p className="v2-workspace-nav-caption">ESPACE ORGANISATION</p>
      <nav aria-label="Navigation de l’espace Organisation" className="v2-workspace-nav">
        {organizationNavigation.map((group) => (
          <section className="v2-workspace-nav-group" key={group.id}>
            <a className="v2-workspace-nav-title" href={`#${group.id}`}>
              <span aria-hidden="true">{group.icon}</span>{group.label}
            </a>
            {group.items.length > 0 ? (
              <ul>{group.items.map(([label, id]) => {
                const href = organizationRoute(organizationId, id);
                return id === "responsabilites-fonctionnelles" && !isPresident ? null : <li key={id}>{href ? <Link href={href}>{label}</Link> : <span className="v2-workspace-nav-unavailable" aria-disabled="true">{label}<small>À venir</small></span>}</li>;
              })}</ul>
            ) : null}
          </section>
        ))}
      </nav>
      <Link className="v2-workspace-home-link" href="/v2">Accueil Archery Manager ↗</Link>
    </aside>
  );
}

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
    <main className="v2-shell v2-workspace-shell">
      <OrganizationNavigation organizationId={organizationId} isPresident={isPresident} />
      <div className="v2-workspace-main">
        <header className="v2-workspace-header">
          <div className="v2-workspace-brand">
            <Link href="/v2" aria-label="Accueil Archery Manager"><span className="v2-brand-mark" aria-hidden="true">A<span>↗</span></span></Link>
            <div><p className="v2-eyebrow">ESPACE ORGANISATION</p><h1>{organization.displayName}</h1></div>
          </div>
          <div className="v2-workspace-header-actions">
            <span className={organization.verificationStatus === "verified" ? "v2-org-status is-verified" : "v2-org-status"}>{verificationLabels[organization.verificationStatus]}</span>
            <Link href="/v2/organisations">Changer d’organisation</Link>
          </div>
        </header>

        <section className="v2-workspace-welcome" id="tableau-de-bord">
          <div>
            <p className="v2-eyebrow">VOTRE ESPACE DE GESTION</p>
            <h2>Tableau de bord</h2>
            <p>{organization.legalName ? organization.legalName + " · " : ""}{roles.length ? `Vos responsabilités : ${roles.map((role) => responsibilityLabels[role]).join(", ")}.` : "Vous disposez d’un accès membre à cet espace."}</p>
          </div>
          <div className="v2-workspace-welcome-mark" aria-hidden="true">⌖</div>
        </section>

        {organization.isProvisional ? <p className="v2-auth-success" role="status">Espace provisoire : la fiche n’a pas encore été vérifiée. Certaines fonctions ne sont pas encore disponibles.</p> : null}

        <section className="v2-workspace-section" aria-labelledby="quick-access-title">
          <div className="v2-workspace-section-heading"><div><p className="v2-eyebrow">ACCÈS RAPIDES</p><h2 id="quick-access-title">Activité de l’organisation</h2></div><Link href={`/v2/organisations/${organizationId}/activites`}>Calendrier et activités →</Link></div>
          <div className="v2-workspace-quick-grid">
            <Link href={`/v2/organisations/${organizationId}/membres`}><span>01</span><strong>Adhérents</strong><small>Fiches et adhésions</small></Link>
            <Link href={`/v2/organisations/${organizationId}/activites`}><span>02</span><strong>Événements</strong><small>Calendrier et activités</small></Link>
            <a href="#formation"><span>03</span><strong>Formation</strong><small>Progression et séances</small></a>
            <a href="#administration"><span>04</span><strong>Administration</strong><small>Gestion et organisation</small></a>
          </div>
        </section>

        <section className="v2-workspace-section" aria-labelledby="workspace-map-title">
          <div className="v2-workspace-section-heading"><div><p className="v2-eyebrow">VOTRE ORGANISATION</p><h2 id="workspace-map-title">Rubriques de l’espace</h2></div><p>Structure de navigation initiale. Les écrans seront raccordés progressivement ; les accès dépendront des permissions attribuées.</p></div>
          <div className="v2-workspace-module-grid">
            {workspaceSections.map((section, index) => (
              <article className="v2-workspace-module" id={section.id} key={section.id}>
                <span className="v2-workspace-module-number">0{index + 1}</span>
                <h3>{section.title}</h3><p>{section.description}</p>
                <ul>{section.links.map(([label, anchor]) => {
                  const href = organizationRoute(organizationId, anchor);
                  return anchor === "responsabilites-fonctionnelles" && !isPresident ? null : <li key={anchor}>{href ? <Link href={href}>{label}</Link> : <span className="v2-workspace-nav-unavailable" aria-disabled="true">{label}<small>À venir</small></span>}</li>;
                })}</ul>
              </article>
            ))}
          </div>
        </section>

        <section className="v2-workspace-section" aria-labelledby="current-actions-title">
          <div className="v2-workspace-section-heading"><div><p className="v2-eyebrow">GESTION DISPONIBLE</p><h2 id="current-actions-title">Fonctions déjà accessibles</h2></div><p>Cette zone regroupe les écrans déjà raccordés à l’application.</p></div>
          <div className="v2-workspace-action-grid">
            {(isPresident || isVicePresident || isSecretary || canManageMembershipApplications) ? (
              <article className="v2-org-card"><h3>Membres et adhésions</h3><p>Consulter les membres et suivre les demandes d’adhésion.</p><Link className="v2-org-edit-link" href={`/v2/organisations/${organizationId}/membres`}>Consulter les membres →</Link>{canManageMembershipApplications ? <Link className="v2-org-edit-link" href={`/v2/organisations/${organizationId}/adhesions`}>Traiter les demandes →</Link> : null}</article>
            ) : null}
            {(isPresident || isVicePresident) ? (
              <article className="v2-org-card"><h3>Inscriptions et cotisations</h3><p>Définir les formules et les tarifs proposés aux candidats.</p><Link className="v2-org-edit-link" href={`/v2/organisations/${organizationId}/offres-adhesion`}>Gérer les formules →</Link></article>
            ) : null}
            {organization.verificationStatus === "verified" ? (
              <article className="v2-org-card"><h3>Profil public</h3><p>Consulter les informations visibles par les visiteurs.</p><Link className="v2-org-edit-link" href={`/v2/organisations/publiques/${organizationId}`}>Voir le profil public →</Link></article>
            ) : null}
            {(isPresident || isVicePresident) ? (
              <article className="v2-org-card"><h3>Responsables applicatifs et bureau</h3><p>Gérer les responsabilités applicatives et la composition des instances.</p><Link className="v2-org-edit-link" href={`/v2/organisations/${organizationId}/responsables`}>Gérer les responsables →</Link><Link className="v2-org-edit-link" href={`/v2/organisations/${organizationId}/composition-statutaire`}>Composition statutaire →</Link><Link className="v2-org-edit-link" href={`/v2/organisations/${organizationId}/changement-bureau`}>Changement de bureau →</Link></article>
            ) : null}
            {canViewAdjunctManagement ? (
              <article className="v2-org-card"><h3>Adjoints du Secrétaire et du Trésorier</h3><p>Gérer les adjoints et leur activation temporaire.</p><Link className="v2-org-edit-link" href={`/v2/organisations/${organizationId}/adjoints`}>Gérer les adjoints →</Link></article>
            ) : null}
            {(isPresident || isVicePresident || isItManager) ? (
              <article className="v2-org-card"><h3>Accès à l’espace</h3><p>Administrer les accès techniques selon les autorisations accordées.</p><Link className="v2-org-edit-link" href={`/v2/organisations/${organizationId}/acces`}>Administrer les accès →</Link></article>
            ) : null}
            {(isPresident || isVicePresident) ? (
              <article className="v2-org-card"><h3>Identité et visibilité publique</h3><p>Gérer les informations publiques et leur visibilité.</p><Link className="v2-org-edit-link" href={`/v2/organisations/${organizationId}/profil-public`}>Modifier le profil public →</Link></article>
            ) : null}
            {isPresident && organization.verificationStatus === "draft" ? (
              <article className="v2-org-card"><h3>Fiche Organisation</h3><p>Compléter les informations de base avant vérification.</p><Link className="v2-org-edit-link" href={`/v2/organisations/${organizationId}/modifier`}>Modifier la fiche →</Link></article>
            ) : null}
            {!isPresident && !isVicePresident && !isSecretary && !isItManager ? <article className="v2-org-card"><h3>Votre espace membre</h3><p>Les fonctions de gestion restent soumises aux permissions qui vous sont attribuées.</p></article> : null}
          </div>
        </section>
        <footer className="v2-workspace-footer"><Link href="/v2">← Accueil Archery Manager</Link><span>Archery Manager · Espace Organisation</span></footer>
      </div>
    </main>
  );
}

export default function OrganizationHomePage({ params }: { params: Promise<{ organizationId: string }> }) {
  return <Suspense fallback={<main className="v2-shell v2-workspace-loading">Chargement de l’espace Organisation…</main>}><OrganizationHomeContent params={params} /></Suspense>;
}
