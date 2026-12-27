import { saveArcherVisibilityAction } from "../actions";
import { listMyOrganizations } from "@/lib/v2/organizations/organization-service";
import { listMyArcherFederationLicenses } from "@/lib/v2/archer/federation-license-service";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
function ArcherNav(){return <nav className="v2-org-card" aria-label="Navigation de l’espace Archer"><h2>Mon espace Archer</h2><ul className="v2-org-list"><li><Link href="/v2/archer">Accueil de mon espace Archer</Link></li><li><Link href="/v2/archer/identite">Identité</Link></li><li><Link href="/v2/archer/confidentialite">Confidentialité de mon profil</Link></li><li><Link href="/v2/archer/affiliations">Mes affiliations et licences fédérales</Link></li><li><Link href="/v2/archer/materiel">Mon matériel</Link></li><li><Link href="/v2/archer/activites">Activités</Link></li></ul></nav>}
async function Content({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){await connection();await requireCurrentAccount();const query=await searchParams;const supabase=await createClient();const organizations=await listMyOrganizations(supabase);const federationLicenses=await listMyArcherFederationLicenses(supabase);const {data:visibilityData,error}=await supabase.rpc("get_my_archer_profile_visibility");if(error||!visibilityData||typeof visibilityData!=="object"||Array.isArray(visibilityData))throw new Error("Impossible de charger les préférences de confidentialité.");const visibilityPreferences=visibilityData as Record<string,unknown>;const isVisibilityEnabled=(field:string,audience:string)=>{const saved=visibilityPreferences[field];if(Array.isArray(saved))return saved.includes(audience);return ["first_name","last_name","city"].includes(field)&&["public","other_archers"].includes(audience)};
return <section className="v2-auth-card v2-account-card"><ArcherNav/><p className="v2-eyebrow">ESPACE ARCHER · MON COMPTE</p><h1>Confidentialité de mon profil</h1><section className="v2-org-empty" aria-labelledby="archer-visibility-title">
        <h2 id="archer-visibility-title">Confidentialité de mon profil</h2>
        <p>Par défaut, votre prénom, votre nom et votre ville sont visibles publiquement pour permettre votre recherche et votre prise de contact par messagerie interne. Vous pouvez désactiver séparément ces affichages. Votre adresse e-mail reste confidentielle et n’est jamais publiée. Ces réglages ne donnent aucun accès à vos entraînements ni à votre équipement.</p>
        <section className="v2-org-empty" aria-labelledby="archer-affiliated-clubs-title"><h2 id="archer-affiliated-clubs-title">Compagnies et Clubs auxquels j’adhère</h2>{organizations.length===0?<p>Vous n’avez actuellement aucune affiliation active à une Compagnie ou à un Club.</p>:<ul className="v2-org-list">{organizations.map((organization)=><li className="v2-org-card" key={organization.organizationId}><h3>{organization.displayName}</h3>{organization.legalName?<p>{organization.legalName}</p>:null}<p>{organization.verificationStatus==="verified"?"Organisation vérifiée":"Organisation non encore vérifiée"}</p><p>{organization.responsibilities.length>0?`Responsabilités : ${organization.responsibilities.join(", ")}`:"Adhésion active"}</p></li>)}</ul>}<p>Ces affiliations sont présentées ici à titre informatif. Leur affichage au public et aux autres archers n’est pas autorisé par défaut.</p></section>
        <section className="v2-org-empty" aria-labelledby="archer-federation-licenses-title"><h2 id="archer-federation-licenses-title">Numéros de licences fédérales</h2>{federationLicenses.length===0?<p>Aucun numéro de licence fédérale enregistré.</p>:<ul className="v2-org-list">{federationLicenses.map((license)=><li className="v2-org-card" key={license.licenseId}><h3>{license.federationName}</h3><p>Numéro : {license.licenseNumber}</p>{license.season?<p>Saison : {license.season}</p>:null}</li>)}</ul>}<p>Ces numéros restent privés vis-à-vis des visiteurs et des autres archers, sauf autorisation explicite dans les préférences ci-dessous. Les Organisations auxquelles vous adhérez peuvent les consulter pour la gestion de votre affiliation.</p></section>
        <form action={saveArcherVisibilityAction} className="v2-auth-form">
          {([
            ["first_name", "Prénom"],
            ["last_name", "Nom"],
            ["city", "Ville"],
            ["department", "Département"],
            ["country", "Pays"],
            ["birth_date", "Date de naissance / âge"],
            ["profile_photo", "Photo de profil"],
            ["license_numbers", "Numéros de licences fédérales"],
          ] as const).map(([field, label]) => (
            <fieldset key={field} className="v2-org-card">
              <legend>{label}</legend>
              <label className="flex items-center gap-2">
                <input type="checkbox" name={"visibility_" + field} value="public" defaultChecked={isVisibilityEnabled(field, "public")} />
                Visible par les visiteurs
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name={"visibility_" + field} value="other_archers" defaultChecked={isVisibilityEnabled(field, "other_archers")} />
                Visible par les autres archers
              </label>
            </fieldset>
          ))}
          <div className="v2-org-card">
            <h3>Adresse e-mail de contact</h3>
            <p>Votre e-mail reste invisible au public et aux autres archers. Il est accessible à chacune de vos Organisations d’affiliation pour la gestion de votre adhésion ; ce partage ne nécessite pas d’option d’affichage publique.</p>
          </div>
          <div className="v2-org-card">
            <h3>Photo, date de naissance et licences fédérales</h3>
            <p>Ces informations restent privées par défaut vis-à-vis du public et des autres archers. Vos Organisations d’affiliation doivent pouvoir les consulter pour la gestion de l’adhésion. Vous pouvez autoriser séparément leur affichage public ou aux autres archers avec les cases ci-dessus.</p>
            <p>Les numéros de licences sont associés à la fédération concernée. Lors d’une inscription à une compétition officielle ou amicale, les informations utiles sont demandées ou confirmées pour déterminer votre catégorie de tir.</p>
          </div>
          <p className="text-sm">L’adresse postale, les contacts d’urgence, le matériel et les données d’entraînement ne sont pas publiés par ces réglages.</p>
          <button type="submit">Enregistrer mes préférences de confidentialité</button>
        </form>
      </section></section>}
export default function Page({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){return <main className="v2-shell v2-auth-shell"><Suspense fallback={<section className="v2-auth-card">Chargement…</section>}><Content searchParams={searchParams}/></Suspense></main>}