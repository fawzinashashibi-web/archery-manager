import { listMyOrganizations } from "@/lib/v2/organizations/organization-service";import { listMyArcherFederationLicenses } from "@/lib/v2/archer/federation-license-service";import { saveArcherFederationLicenseAction,deleteArcherFederationLicenseAction } from "../federation-license-actions";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
function ArcherNav(){return <nav className="v2-org-card" aria-label="Navigation de l’espace Archer"><h2>Mon espace Archer</h2><ul className="v2-org-list"><li><Link href="/v2/archer">Accueil de mon espace Archer</Link></li><li><Link href="/v2/archer/identite">Identité</Link></li><li><Link href="/v2/archer/confidentialite">Confidentialité de mon profil</Link></li><li><Link href="/v2/archer/affiliations">Mes affiliations et licences fédérales</Link></li><li><Link href="/v2/archer/materiel">Mon matériel</Link></li><li><Link href="/v2/archer/activites">Activités</Link></li></ul></nav>}
async function Content({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){await connection();await requireCurrentAccount();const query=await searchParams;const supabase=await createClient();const organizations=await listMyOrganizations(supabase);const federationLicenses=await listMyArcherFederationLicenses(supabase);
return <section className="v2-auth-card v2-account-card"><ArcherNav/><p className="v2-eyebrow">ESPACE ARCHER · MON COMPTE</p><h1>Mes affiliations et licences fédérales</h1><div className="v2-org-empty">
        <h2 id="archer-affiliations-title">Mes affiliations</h2>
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
      <section className="v2-org-empty" aria-labelledby="archer-federation-licenses-title">
        <h2 id="archer-federation-licenses-title">Mes licences fédérales</h2>
        <p>Renseignez les numéros de licence des fédérations auxquelles vous êtes affilié. Ils restent privés vis-à-vis du public et des autres archers, sauf autorisation explicite dans vos préférences de confidentialité. Les responsables habilités de chacune de vos Organisations d’affiliation peuvent les consulter pour la gestion de votre adhésion.</p>
        {federationLicenses.length === 0 ? <p>Aucune licence fédérale enregistrée.</p> : <ul className="v2-org-list">
          {federationLicenses.map((license) => <li className="v2-org-card" key={license.licenseId}>
            <h3>{license.federationName}</h3>
            <p>Numéro : {license.licenseNumber}</p>
            {license.season ? <p>Saison : {license.season}</p> : null}
            <p>Statut : {license.status === "active" ? "Active" : license.status === "expired" ? "Expirée" : "Inactive"}</p>
            <details>
              <summary>Modifier cette licence</summary>
              <form action={saveArcherFederationLicenseAction} className="v2-auth-form">
                <input type="hidden" name="license_id" value={license.licenseId}/>
                <label htmlFor={"license-federation-" + license.licenseId}>Fédération</label>
                <input id={"license-federation-" + license.licenseId} name="federation_name" maxLength={160} defaultValue={license.federationName} required/>
                <label htmlFor={"license-number-" + license.licenseId}>Numéro de licence</label>
                <input id={"license-number-" + license.licenseId} name="license_number" maxLength={100} defaultValue={license.licenseNumber} required/>
                <label htmlFor={"license-season-" + license.licenseId}>Saison (facultatif)</label>
                <input id={"license-season-" + license.licenseId} name="season" maxLength={40} defaultValue={license.season ?? ""}/>
                <label htmlFor={"license-status-" + license.licenseId}>Statut</label>
                <select id={"license-status-" + license.licenseId} name="status" defaultValue={license.status}>
                  <option value="active">Active</option><option value="inactive">Inactive</option><option value="expired">Expirée</option>
                </select>
                <button type="submit">Enregistrer</button>
              </form>
            </details>
            <form action={deleteArcherFederationLicenseAction}>
              <input type="hidden" name="license_id" value={license.licenseId}/>
              <button type="submit" className="v2-auth-secondary">Supprimer cette licence</button>
            </form>
          </li>)}
        </ul>}
        <form action={saveArcherFederationLicenseAction} className="v2-auth-form">
          <h3>Ajouter une licence fédérale</h3>
          <label htmlFor="archer-license-federation">Fédération</label>
          <input id="archer-license-federation" name="federation_name" maxLength={160} required placeholder="Nom de la fédération"/>
          <label htmlFor="archer-license-number">Numéro de licence</label>
          <input id="archer-license-number" name="license_number" maxLength={100} required/>
          <label htmlFor="archer-license-season">Saison (facultatif)</label>
          <input id="archer-license-season" name="season" maxLength={40} placeholder="Ex. 2026-2027"/>
          <input type="hidden" name="status" value="active"/>
          <button type="submit">Ajouter cette licence</button>
        </form>
      </section></section>}
export default function Page({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){return <main className="v2-shell v2-auth-shell"><Suspense fallback={<section className="v2-auth-card">Chargement…</section>}><Content searchParams={searchParams}/></Suspense></main>}