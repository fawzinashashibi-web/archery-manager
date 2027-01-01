import Link from "next/link";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { listMyMembershipApplications } from "@/lib/v2/organizations/membership-application-service";
import { withdrawMembershipApplicationAction } from "./actions";
const statusLabels={submitted:"En attente de décision",approved:"Décision favorable — adhésion à enregistrer",refused:"Candidature refusée",withdrawn:"Candidature retirée",admitted:"Adhésion enregistrée"} as const;
async function ApplicationsContent({searchParams}:{searchParams:Promise<{erreur?:string;retire?:string;deposee?:string}>}){
 const account=await requireCurrentAccount();const {erreur,retire,deposee}=await searchParams;
 return <section className="v2-organizations-content"><Link className="v2-auth-brand" href="/v2/compte">← Mon compte</Link><p className="v2-eyebrow">ESPACE PERSONNEL</p><h1>Mes demandes d’adhésion</h1><p className="v2-auth-intro">Retrouvez l’historique de vos candidatures auprès des Organisations. Une candidature refusée reste dans votre historique et n’empêche pas un nouveau dépôt ultérieur.</p>
  {deposee==="1"?<p className="v2-auth-success" role="status">Votre candidature a été transmise à l’Organisation.</p>:null}
  {retire==="1"?<p className="v2-auth-success" role="status">Votre demande a été retirée.</p>:null}
  {erreur==="retrait"?<p className="v2-auth-error" role="alert">La demande n’a pas pu être retirée. Elle a peut-être déjà été traitée.</p>:null}
  {account.status!=="active"?<p className="v2-auth-error" role="status">L’accès aux opérations d’adhésion nécessite un compte personnel actif.</p>:<ApplicationHistory/>}
 </section>;
}
async function ApplicationHistory(){
 const supabase=await createClient();const applications=await listMyMembershipApplications(supabase);
 if(applications.length===0)return <div className="v2-org-empty"><h2>Aucune candidature</h2><p>Lorsqu’une Organisation vous transmettra son lien de candidature, votre demande apparaîtra ici après son dépôt.</p></div>;
 return <div className="v2-org-list">{applications.map((application)=><article className="v2-org-card" key={application.applicationId}><div className="v2-org-card-top"><div><p className="v2-eyebrow">ORGANISATION</p><h2>{application.organizationName}</h2></div><span className="v2-org-status">{statusLabels[application.status]}</span></div><dl className="v2-account-details"><div><dt>Déposée le</dt><dd>{new Date(application.submittedAt).toLocaleDateString("fr-FR")}</dd></div>{application.decidedAt?<div><dt>Décision enregistrée le</dt><dd>{new Date(application.decidedAt).toLocaleDateString("fr-FR")}</dd></div>:null}</dl>
  {application.selectedOfferLabel ? <div className="v2-org-empty"><h3>Formule choisie</h3><p><strong>{application.selectedOfferLabel}</strong> · {((application.selectedOfferAmountCents ?? 0)/100).toLocaleString("fr-FR",{style:"currency",currency:application.selectedOfferCurrency ?? "EUR"})} · {application.selectedOfferPeriodLabel}</p></div> : null}
  {application.status==="submitted"?<form action={withdrawMembershipApplicationAction}><input type="hidden" name="application_id" value={application.applicationId}/><button className="v2-auth-secondary" type="submit">Retirer ma candidature</button></form>:null}</article>)}</div>;
}
export default function MembershipApplicationsPage({searchParams}:{searchParams:Promise<{erreur?:string;retire?:string;deposee?:string}>}){
 return <main className="v2-shell v2-auth-shell"><Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement de vos demandes…</section>}><ApplicationsContent searchParams={searchParams}/></Suspense></main>;
}
