import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { listMyOrganizations } from "@/lib/v2/organizations/organization-service";
import { listOrganizationActivities, type OrganizationActivity } from "@/lib/v2/organizations/activity-service";
import { getOrganizationResponsibilityManagement } from "@/lib/v2/organizations/responsibility-management-service";
import { createOrganizationActivityAction, cancelOrganizationActivityAction, updateOrganizationActivityAction } from "./actions";
import { OrganizationCalendar } from "./organization-calendar";
const typeLabels = {
  organization_training: "Entraînement de l’Organisation",
  competition: "Compétition",
  event: "Événement",
} as const;
const statusLabels = { scheduled: "Programmé", cancelled: "Annulé" } as const;
function displayDate(value: string): string {
  // PostgreSQL returns a local wall-clock timestamp without an offset. Keep
  // its calendar/time fields intact instead of converting through UTC.
  const normalized=value.replace(" ","T");
  const [date,time="00:00:00"]=normalized.split("T");
  const [year,month,day]=date.split("-").map(Number);
  const [hour,minute]=time.split(":").map(Number);
  return new Intl.DateTimeFormat("fr-FR",{dateStyle:"full",timeStyle:"short",timeZone:"UTC"})
    .format(new Date(Date.UTC(year,month-1,day,hour,minute)));
}
async function ActivitiesContent({
  params,searchParams,
}:{
  params:Promise<{organizationId:string}>;
  searchParams:Promise<{cree?:string;annule?:string;modifie?:string;erreur?:string}>;
}) {
  await requireCurrentAccount();
  const {organizationId}=await params;
  const query=await searchParams;
  const supabase=await createClient();
  const organizations=await listMyOrganizations(supabase);
  const organization=organizations.find(item=>item.organizationId===organizationId);
  if(!organization) redirect("/v2/organisations");
  const activities=await listOrganizationActivities(supabase,organizationId);
  const parisMonthParts = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit" }).formatToParts(new Date());
  const initialMonth = parisMonthParts.find((part) => part.type === "year")!.value + "-" + parisMonthParts.find((part) => part.type === "month")!.value;
  let canPublish=false;
  if(organization.verificationStatus==="verified" &&
    (organization.responsibilities.includes("president") || organization.responsibilities.includes("vice_president"))) {
    try {
      const responsibilityManagement=await getOrganizationResponsibilityManagement(supabase,organizationId);
      canPublish=responsibilityManagement.canManage;
    } catch {
      // A Vice-President without an active presidential delegation may read the calendar but cannot publish.
    }
  }
  const grouped: Record<string,OrganizationActivity[]> = {
    organization_training: activities.filter(item=>item.activityType==="organization_training"),
    competition: activities.filter(item=>item.activityType==="competition"),
    event: activities.filter(item=>item.activityType==="event"),
  };
  return <section className="v2-organizations-content">
    <Link className="v2-auth-brand" href={`/v2/organisations/${organizationId}`}>← Espace Organisation</Link>
    <p className="v2-eyebrow">CALENDRIER COLLECTIF</p>
    <h1>Activités — {organization.displayName}</h1>
    <p className="v2-auth-intro">Ce calendrier rassemble uniquement les activités organisées par l’Organisation. Les entraînements individuels, feuilles de marque et analyses personnelles des archers n’y figurent jamais.</p>
    {query.cree==="1"?<p className="v2-auth-success" role="status">L’activité a été ajoutée au calendrier.</p>:null}
    {query.annule==="1"?<p className="v2-auth-success" role="status">L’activité a été annulée.</p>:null}
    {query.modifie==="1"?<p className="v2-auth-success" role="status">L’activité a été modifiée.</p>:null}
    {query.erreur==="creation"?<p className="v2-auth-error" role="alert">La création a échoué. Vérifiez les informations, les dates et vos droits de publication.</p>:null}
    {query.erreur==="annulation"?<p className="v2-auth-error" role="alert">L’annulation a échoué. Vérifiez vos droits et le motif saisi.</p>:null}
    {query.erreur==="modification"?<p className="v2-auth-error" role="alert">La modification a échoué. Vérifiez les informations, les dates et vos droits.</p>:null}
    <OrganizationCalendar activities={activities} initialMonth={initialMonth} />
    {canPublish?<section className="v2-org-card">
      <h2>Ajouter une activité</h2>
      <p>La publication est réservée au Président ou au Vice-président pendant sa délégation présidentielle active. Les dates sont saisies en heure locale de Paris.</p>
      <form action={createOrganizationActivityAction} className="v2-auth-form">
        <input type="hidden" name="organization_id" value={organizationId}/>
        <label htmlFor="activity-type">Type d’activité</label>
        <select id="activity-type" name="activity_type" defaultValue="organization_training" required>
          <option value="organization_training">Entraînement de l’Organisation</option>
          <option value="competition">Compétition</option>
          <option value="event">Événement</option>
        </select>
        <label htmlFor="activity-title">Intitulé</label>
        <input id="activity-title" name="title" minLength={2} maxLength={160} required placeholder="Ex. Entraînement parcours du samedi"/>
        <label htmlFor="activity-description">Description (facultatif)</label>
        <textarea id="activity-description" name="description" maxLength={4000} rows={3}/>
        <label htmlFor="activity-location">Lieu (facultatif)</label>
        <input id="activity-location" name="location" maxLength={240} placeholder="Terrain, gymnase…"/>
        <label htmlFor="activity-start">Début — heure de Paris</label>
        <input id="activity-start" name="starts_at" type="datetime-local" required/>
        <label htmlFor="activity-end">Fin — heure de Paris</label>
        <input id="activity-end" name="ends_at" type="datetime-local" required/>
        <button type="submit">Ajouter au calendrier</button>
      </form>
    </section>:null}
    <div className="v2-org-list">
      {(["organization_training","competition","event"] as const).map(type=><section className="v2-org-card" key={type}>
        <h2>{typeLabels[type]}</h2>
        {grouped[type].length===0?<p>Aucune activité dans cette catégorie.</p>:grouped[type].map(activity=><article className="v2-org-empty" key={activity.activityId}>
          <div className="v2-org-card-top"><div><h3>{activity.title}</h3><p>{displayDate(activity.startsAt)} – {displayDate(activity.endsAt)}</p></div><span className={activity.status==="cancelled"?"v2-org-status":"v2-org-status is-verified"}>{statusLabels[activity.status]}</span></div>
          {activity.location?<p><strong>Lieu :</strong> {activity.location}</p>:null}
          {activity.description?<p>{activity.description}</p>:null}
          {canPublish&&activity.status==="scheduled"?<details className="v2-org-empty">
            <summary>Modifier cette activité</summary>
            <form action={updateOrganizationActivityAction} className="v2-auth-form">
              <input type="hidden" name="organization_id" value={organizationId}/>
              <input type="hidden" name="activity_id" value={activity.activityId}/>
              <label htmlFor={`edit-type-${activity.activityId}`}>Type d’activité</label>
              <select id={`edit-type-${activity.activityId}`} name="activity_type" defaultValue={activity.activityType} required>
                <option value="organization_training">Entraînement de l’Organisation</option><option value="competition">Compétition</option><option value="event">Événement</option>
              </select>
              <label htmlFor={`edit-title-${activity.activityId}`}>Intitulé</label>
              <input id={`edit-title-${activity.activityId}`} name="title" defaultValue={activity.title} minLength={2} maxLength={160} required/>
              <label htmlFor={`edit-description-${activity.activityId}`}>Description</label>
              <textarea id={`edit-description-${activity.activityId}`} name="description" defaultValue={activity.description} maxLength={4000} rows={3}/>
              <label htmlFor={`edit-location-${activity.activityId}`}>Lieu</label>
              <input id={`edit-location-${activity.activityId}`} name="location" defaultValue={activity.location??""} maxLength={240}/>
              <label htmlFor={`edit-start-${activity.activityId}`}>Début — heure de Paris</label>
              <input id={`edit-start-${activity.activityId}`} name="starts_at" type="datetime-local" defaultValue={activity.startsAt.replace(" ", "T").slice(0,16)} required/>
              <label htmlFor={`edit-end-${activity.activityId}`}>Fin — heure de Paris</label>
              <input id={`edit-end-${activity.activityId}`} name="ends_at" type="datetime-local" defaultValue={activity.endsAt.replace(" ", "T").slice(0,16)} required/>
              <button type="submit">Enregistrer les modifications</button>
            </form>
          </details>:null}
          {canPublish&&activity.status==="scheduled"?<form action={cancelOrganizationActivityAction} className="v2-auth-form">
            <input type="hidden" name="organization_id" value={organizationId}/>
            <input type="hidden" name="activity_id" value={activity.activityId}/>
            <label htmlFor={`cancel-reason-${activity.activityId}`}>Motif d’annulation</label>
            <input id={`cancel-reason-${activity.activityId}`} name="reason" minLength={3} maxLength={500} required placeholder="Motif de l’annulation"/>
            <button type="submit" className="v2-auth-secondary">Annuler cette activité</button>
          </form>:null}
        </article>)}
      </section>)}
    </div>
    <Link className="v2-auth-brand" href={`/v2/organisations/${organizationId}`}>← Retour à l’espace Organisation</Link>
  </section>;
}
export default function OrganizationActivitiesPage(props:{
 params:Promise<{organizationId:string}>;
 searchParams:Promise<{cree?:string;annule?:string;modifie?:string;erreur?:string}>;
}) {
 return <main className="v2-shell v2-auth-shell"><Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement du calendrier…</section>}><ActivitiesContent {...props}/></Suspense></main>;
}
