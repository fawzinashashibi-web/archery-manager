export const instant = false;

import { connection } from "next/server";
import { getCurrentAccount } from "@/lib/supabase/auth";
import { signOut } from "./compte/actions";

const spaces = [
  {
    id: "federation",
    number: "01",
    name: "Fédération",
    subtitle: "Information & gestion fédérale",
    description:
      "Gérez les affiliations, les licences, les organisations affiliées, les compétitions fédérales et les résultats officiels.",
    features: ["Affiliations et licences", "Organisations affiliées", "Compétitions et résultats"],
    tone: "federation",
  },
  {
    id: "organisation",
    number: "02",
    name: "Organisation",
    subtitle: "Club, compagnie ou association",
    description:
      "Administrez vos membres, vos cotisations, vos entraînements, vos concours et les feuilles de marque de vos archers.",
    features: ["Membres et adhésions", "Entraînements et concours", "Feuilles de marque"],
    tone: "organisation",
  },
  {
    id: "archer",
    number: "03",
    name: "Archer",
    subtitle: "Votre espace personnel",
    description:
      "Retrouvez votre profil, vos affiliations, votre matériel, vos entraînements, vos feuilles de marque et vos résultats.",
    features: ["Profil et affiliations", "Activités personnelles", "Scores et historique"],
    tone: "archer",
  },
  {
    id: "visiteur",
    number: "04",
    name: "Visiteur",
    subtitle: "Découvrir le tir à l’arc",
    description:
      "Consultez les informations publiques des fédérations et organisations, les événements et les ressources de découverte.",
    features: ["Annuaire public", "Actualités et calendrier", "Découvrir le tir à l’arc"],
    tone: "visiteur",
  },
];

export default async function V2PortalPage() {
  await connection();
  const account = await getCurrentAccount();

  return (
    <main className="v2-shell min-h-screen">
      <header className="v2-header">
        <a className="v2-brand" href="/v2" aria-label="Archery Manager, accueil">
          <span className="v2-brand-mark" aria-hidden="true">A<span>↗</span></span>
          <span>
            <strong>ARCHERY MANAGER</strong>
            <small>La plateforme du tir à l’arc</small>
          </span>
        </a>
        <div className="v2-header-actions">
          <span className="v2-status"><i /> Nouvelle plateforme</span>
          {account ? (
            <>
              <a className="v2-header-link" href="/v2/compte">Mon compte</a>
              <form action={signOut}><button className="v2-header-link" type="submit">Se déconnecter</button></form>
            </>
          ) : (
            <>
              <a className="v2-header-link" href="/v2/connexion">Connexion</a>
              <a className="v2-header-link" href="/v2/inscription">Créer un compte</a>
            </>
          )}
        </div>
      </header>

      <section className="v2-hero">
        <div className="v2-hero-copy">
          <p className="v2-eyebrow">UNE PLATEFORME · QUATRE ESPACES</p>
          <h1>Tout le tir à l’arc.<br /><em>Un seul espace.</em></h1>
          <p className="v2-hero-description">
            Archery Manager rassemble archers, organisations et fédérations
            autour des entraînements, des compétitions et de la vie fédérale.
          </p>
          <a className="v2-primary-action" href="#espaces">
            Choisir mon espace <span aria-hidden="true">→</span>
          </a>
        </div>
        <div className="v2-hero-art" aria-hidden="true">
          <div className="v2-orbit v2-orbit-one" />
          <div className="v2-orbit v2-orbit-two" />
          <div className="v2-target">
            <div className="v2-target-ring"><div className="v2-target-ring"><div className="v2-target-ring"><span /></div></div></div>
          </div>
          <div className="v2-arrow">↗</div>
          <div className="v2-art-caption">PRÉCISION<br />· CONNEXION ·<br />PROGRESSION</div>
        </div>
      </section>

      <section className="v2-spaces-section" id="espaces">
        <div className="v2-section-heading">
          <div>
            <p className="v2-eyebrow">COMMENCER</p>
            <h2>Quel est votre espace ?</h2>
          </div>
          <p>Choisissez votre profil pour accéder aux services adaptés à votre rôle.</p>
        </div>

        <div className="v2-space-grid">
          {spaces.map((space) => (
            <article className={`v2-space-card v2-${space.tone}`} id={space.id} key={space.id}>
              <div className="v2-card-topline">
                <span className="v2-card-number">{space.number}</span>
                <span className="v2-card-symbol" aria-hidden="true">
                  {space.id === "federation" ? "⌘" : space.id === "organisation" ? "▦" : space.id === "archer" ? "◎" : "↗"}
                </span>
              </div>
              <p className="v2-card-subtitle">{space.subtitle}</p>
              <h3>{space.name}</h3>
              <p className="v2-card-description">{space.description}</p>
              <ul>
                {space.features.map((feature) => <li key={feature}>{feature}</li>)}
              </ul>
              <div className="v2-card-actions">
                {space.id === "visiteur" ? (
                  <a className="v2-card-primary" href="#informations-publiques">Consulter les informations <span>→</span></a>
                ) : (
                  <>
                    <a className="v2-card-primary" href={account ? (space.id === "organisation" ? "/v2/organisations" : space.id === "archer" ? "/v2/archer" : "/v2/connexion") : `/v2/connexion?next=${encodeURIComponent(space.id === "organisation" ? "/v2/organisations" : space.id === "archer" ? "/v2/archer" : "/v2/compte")}`}>{account ? "Ouvrir mon espace" : "Se connecter"} <span>→</span></a>
                    <a className="v2-card-secondary v2-card-account-link" href="/v2/inscription">{space.id === "archer" ? "Créer un compte Archer" : "Créer un compte personnel"}</a>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="v2-public-strip" id="informations-publiques">
        <div>
          <p className="v2-eyebrow">ACCÈS PUBLIC</p>
          <h2>Vous souhaitez simplement découvrir le tir à l’arc ?</h2>
          <p>Les informations publiées par les fédérations et les organisations seront consultables sans créer de compte.</p>
        </div>
        <span className="v2-public-mark" aria-hidden="true">↗</span>
      </section>

      <footer className="v2-footer">
        <a className="v2-brand v2-footer-brand" href="/v2">
          <span className="v2-brand-mark" aria-hidden="true">A<span>↗</span></span>
          <span><strong>ARCHERY MANAGER</strong><small>La plateforme du tir à l’arc</small></span>
        </a>
        <p>Un projet au service des archers, des organisations et des fédérations.</p>
        <span>V2 · Aperçu de conception</span>
      </footer>
    </main>
  );
}
