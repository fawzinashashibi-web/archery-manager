import Link from "next/link";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { listMyOrganizations } from "@/lib/v2/organizations/organization-service";
const verificationLabels = {draft:"Brouillon",pending_verification:"Vérification en cours",verified:"Vérifiée",rejected:"Vérification refusée"} as const;
const responsibilityLabels = {president:"Président — responsable principal",secretary:"Secrétaire",treasurer:"Trésorier",it_manager:"Responsable informatique",vice_president:"Vice-président"} as const;
async function OrganizationsContent({searchParams}:{searchParams:Promise<{created?:string;updated?:string}>}){
 await requireCurrentAccount();const {created,updated}=await searchParams;const supabase=await createClient();const organizations=await listMyOrganizations(supabase);
 return <section className="v2-organizations-content">
  <div className="v2-organizations-heading"><div><p className="v2-eyebrow">ESPACE ORGANISATION</p><h1>Mes Organisations</h1><p className="v2-auth-intro">Les Organisations affichées ici sont celles pour lesquelles votre compte possède une adhésion et un accès à l’espace actifs. Vos responsabilités éventuelles sont indiquées séparément.</p></div><Link className="v2-org-create-link" href="/v2/organisations/nouvelle">Créer une Organisation <span aria-hidden="true">+</span></Link></div>
  {created==="1"?<p className="v2-auth-success" role="status">Votre Organisation a été créée en brouillon. Vous en êtes le responsable principal provisoire.</p>:null}
  {updated==="1"?<p className="v2-auth-success" role="status">La fiche de votre Organisation a été mise à jour.</p>:null}
  {organizations.length===0?<div className="v2-org-empty"><h2>Aucune Organisation rattachée</h2><p>Vous pouvez créer une fiche Organisation en brouillon. La création vous donnera un accès provisoire pour préparer sa vérification.</p><Link className="v2-org-create-link" href="/v2/organisations/nouvelle">Créer ma première Organisation <span aria-hidden="true">→</span></Link></div>:<div className="v2-org-list">
   {organizations.map((organization)=><article className="v2-org-card" key={organization.organizationId}>
    <div className="v2-org-card-top"><div><p className="v2-eyebrow">ORGANISATION</p><h2>{organization.displayName}</h2>{organization.legalName?<p>{organization.legalName}</p>:null}</div><span className={organization.verificationStatus==="verified"?"v2-org-status is-verified":"v2-org-status"}>{verificationLabels[organization.verificationStatus]}</span></div>
    <div className="v2-org-responsibilities">{organization.responsibilities.map((role)=><span key={role}>{responsibilityLabels[role]}</span>)}</div>
    {organization.isProvisional?<p className="v2-org-provisional">Accès provisoire : la fiche n’est pas encore vérifiée par Archery Manager.</p>:null}
    {organization.verificationStatus==="draft"&&organization.responsibilities.includes("president")?<Link className="v2-org-edit-link" href={`/v2/organisations/${organization.organizationId}/modifier`}>Modifier la fiche brouillon <span aria-hidden="true">→</span></Link>:null}
    <Link className="v2-org-edit-link" href={`/v2/organisations/${organization.organizationId}`}>Ouvrir l’espace Organisation <span aria-hidden="true">→</span></Link>
    <Link className="v2-org-edit-link" href={`/v2/organisations/${organization.organizationId}/changement-bureau`}>Déclarer un changement de bureau <span aria-hidden="true">→</span></Link>\n    {organization.responsibilities.includes("president")?<><Link className="v2-org-edit-link" href={`/v2/organisations/${organization.organizationId}/composition-statutaire`}>Gérer la composition statutaire <span aria-hidden="true">→</span></Link><Link className="v2-org-edit-link" href={`/v2/organisations/${organization.organizationId}/responsables`}>Gérer les responsables de l’application <span aria-hidden="true">→</span></Link><Link className="v2-org-edit-link" href={`/v2/organisations/${organization.organizationId}/membres`}>Gérer les adhésions et les membres <span aria-hidden="true">→</span></Link></>:null}
    {organization.responsibilities.some((role)=>role==="president"||role==="vice_president"||role==="it_manager")?<Link className="v2-org-edit-link" href={`/v2/organisations/${organization.organizationId}/acces`}>Administrer les accès à l’Organisation <span aria-hidden="true">→</span></Link>:null}
    {organization.verificationStatus==="verified"&&organization.responsibilities.includes("secretary")?<><Link className="v2-org-edit-link" href={`/v2/organisations/${organization.organizationId}/adhesions`}>Gérer les demandes d’adhésion <span aria-hidden="true">→</span></Link><div className="v2-org-share-link"><p className="v2-eyebrow">LIEN DE CANDIDATURE</p><p>Transmettez ce lien aux personnes souhaitant rejoindre votre Organisation. Il ne donne accès qu’au formulaire de candidature et ne remplace pas la décision d’admission.</p><Link href={`/v2/adhesion/${organization.organizationId}`}>{`/v2/adhesion/${organization.organizationId}`}</Link></div></>:null}
   </article>)}
  </div>}
  <Link className="v2-auth-brand" href="/v2/compte">← Retour à mon compte</Link>
 </section>;
}
export default function OrganizationsPage({searchParams}:{searchParams:Promise<{created?:string;updated?:string}>}){
 return <main className="v2-shell v2-auth-shell"><Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement de vos Organisations…</section>}><OrganizationsContent searchParams={searchParams}/></Suspense></main>;
}
