import Link from "next/link";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { saveArcherProfileAction } from "./actions";
import { listMyOrganizations } from "@/lib/v2/organizations/organization-service";
import { listMyArcherEquipment } from "@/lib/v2/archer/equipment-service";
import { deleteArcherEquipmentAction, saveArcherEquipmentAction } from "./equipment-actions";

type ArcherProfile = {
  first_name: string;
  last_name: string;
  city: string | null;
  department: string | null;
  country: string;
};

async function ArcherProfileContent({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; enregistre?: string; equipement?: string; supprime?: string }>;
}) {
  const account = await requireCurrentAccount();
  const query = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_my_archer_profile");
  const organizations = await listMyOrganizations(supabase);
  const equipment = await listMyArcherEquipment(supabase);

  if (error || !data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Impossible de charger le profil Archer.");
  }

  const profile = data as ArcherProfile;

  return (
    <section className="v2-auth-card v2-account-card" aria-labelledby="v2-archer-title">
      <Link className="v2-auth-brand" href="/v2">← Accueil Archery Manager</Link>
      <p className="v2-eyebrow">ESPACE ARCHER · PROFIL PERSONNEL</p>
      <h1 id="v2-archer-title">Mon profil Archer</h1>
      <p className="v2-auth-intro">
        Ce profil est privé et modifiable uniquement par vous. Il est distinct de votre compte de connexion et de vos adhésions aux Organisations.
      </p>
      {query.enregistre === "1" ? <p className="v2-auth-success" role="status">Votre profil a été enregistré.</p> : null}
      {query.erreur === "profil" ? <p className="v2-auth-error" role="alert">Le profil n’a pas pu être enregistré. Vérifiez les champs et réessayez.</p> : null}
      {query.equipement === "1" ? <p className="v2-auth-success" role="status">Le matériel a été enregistré.</p> : null}
      {query.supprime === "1" ? <p className="v2-auth-success" role="status">Le matériel a été supprimé.</p> : null}
      {query.erreur === "equipement" ? <p className="v2-auth-error" role="alert">L’opération sur le matériel a échoué. Vérifiez les informations et réessayez.</p> : null}

      <dl className="v2-account-details">
        <div><dt>Adresse de connexion</dt><dd>{account.email ?? "Non renseignée"}</dd></div>
        <div><dt>Identifiant personnel</dt><dd>{account.id}</dd></div>
      </dl>

      <form action={saveArcherProfileAction} className="v2-auth-form">
        <label htmlFor="archer-first-name">Prénom</label>
        <input id="archer-first-name" name="first_name" type="text" minLength={1} maxLength={100} defaultValue={profile.first_name} autoComplete="given-name" required />
        <label htmlFor="archer-last-name">Nom</label>
        <input id="archer-last-name" name="last_name" type="text" minLength={1} maxLength={100} defaultValue={profile.last_name} autoComplete="family-name" required />
        <label htmlFor="archer-city">Ville (facultatif)</label>
        <input id="archer-city" name="city" type="text" maxLength={120} defaultValue={profile.city ?? ""} autoComplete="address-level2" />
        <label htmlFor="archer-department">Département (facultatif)</label>
        <input id="archer-department" name="department" type="text" maxLength={120} defaultValue={profile.department ?? ""} />
        <label htmlFor="archer-country">Pays</label>
        <input id="archer-country" name="country" type="text" minLength={2} maxLength={100} defaultValue={profile.country || "France"} autoComplete="country-name" required />
        <button type="submit">Enregistrer mon profil <span aria-hidden="true">→</span></button>
      </form>

      <div className="v2-org-empty">
        <h2>Mes affiliations</h2>
        {organizations.length === 0 ? (
          <p>Votre compte ne possède actuellement aucune adhésion active avec accès à un espace Organisation.</p>
        ) : (
          <ul className="v2-org-list">
            {organizations.map((organization) => (
              <li className="v2-org-card" key={organization.organizationId}>
                <h3>{organization.displayName}</h3>
                {organization.legalName ? <p>{organization.legalName}</p> : null}
                <p>{organization.verificationStatus === "verified" ? "Organisation vérifiée" : "Organisation non encore vérifiée"}</p>
                <p>{organization.responsibilities.length > 0 ? `Responsabilités : ${organization.responsibilities.join(", ")}` : "Membre de l’Organisation"}</p>
              </li>
            ))}
          </ul>
        )}
        <Link className="v2-org-edit-link" href="/v2/compte/adhesions">Consulter mes demandes d’adhésion <span aria-hidden="true">→</span></Link>
      </div>
      <div className="v2-org-empty">
        <h2>Mes autres espaces personnels</h2>
        <p>L’équipement, les entraînements, les feuilles de marque et les analyses seront ajoutés progressivement à cet espace. Vos entraînements personnels resteront privés.</p>
      </div>
      <Link className="v2-auth-brand" href="/v2/compte">← Retour à mon compte</Link>
    </section>
  );
}

export default function ArcherPage({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; enregistre?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement de votre espace Archer…</section>}>
        <ArcherProfileContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
