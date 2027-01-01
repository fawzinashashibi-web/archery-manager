import Link from "next/link";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { markNotificationReadAction,acceptTrainingScorecardShareAction,declineTrainingScorecardShareAction } from "./actions";

type Notification = {
  notification_id: string;
  notification_type: string;
  title: string;
  body: string;
  resource_type: string | null;
  resource_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  read_at: string | null;
};

function dateLabel(value: string): string {
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/Paris",
  }).format(new Date(value));
}

async function NotificationsContent({ searchParams }: { searchParams: Promise<{ erreur?: string; lu?: string; partage_refuse?: string }> }) {
  await requireCurrentAccount();
  const query = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_my_notifications", { p_limit: 100 });
  if (error) throw new Error("Impossible de charger les notifications.");
  const notifications = (Array.isArray(data) ? data : []) as Notification[];
  const unreadCount = notifications.filter((item) => !item.read_at).length;

  return (
    <section className="v2-organizations-content">
      <Link className="v2-auth-brand" href="/v2/compte">← Mon compte</Link>
      <p className="v2-eyebrow">ESPACE PERSONNEL</p>
      <h1>Mes notifications</h1>
      {query.lu === "1" ? <p className="v2-auth-success" role="status">La notification a été marquée comme lue.</p> : null}
      {query.erreur === "lecture" ? <p className="v2-auth-error" role="alert">La notification n’a pas pu être marquée comme lue. Actualisez la page et réessayez.</p> : null}
      {query.erreur === "partage" ? <p className="v2-auth-error" role="alert">Cette opération sur la fiche partagée n’a pas abouti. Actualisez la page et réessayez.</p> : null}
      {query.partage_refuse === "1" ? <p className="v2-auth-success" role="status">La proposition de fiche a été refusée.</p> : null}
      <p className="v2-auth-intro">
        Les notifications sont personnelles. Seul votre compte peut les consulter et marquer leur lecture.
        {unreadCount ? ` ${unreadCount} notification(s) non lue(s).` : " Aucune notification non lue."}
      </p>
      {notifications.length === 0 ? (
        <div className="v2-org-empty">
          <h2>Tout est à jour</h2>
          <p>Les informations importantes concernant votre compte et vos espaces apparaîtront ici.</p>
        </div>
      ) : (
        <div className="v2-org-list">
          {notifications.map((item) => (
            <article className="v2-org-card" key={item.notification_id}>
              <div className="v2-org-card-top">
                <div>
                  <h2>{item.title}</h2>
                  <p>{dateLabel(item.created_at)}</p>
                </div>
                <span className={item.read_at ? "v2-org-status" : "v2-org-status is-verified"}>
                  {item.read_at ? "Lue" : "Non lue"}
                </span>
              </div>
              <p>{item.body}</p>
              {typeof item.metadata?.organization_name === "string" ? (
                <p className="v2-auth-legal">Organisation concernée : {item.metadata.organization_name}</p>
              ) : null}
              {item.resource_type === "account_closure_request" ? (
                <Link className="v2-org-edit-link" href="/v2/compte/fermeture">Consulter la procédure de fermeture →</Link>
              ) : null}
              {item.resource_type === "organization_board_change_cycle" &&
                typeof item.metadata?.organization_id === "string" &&
                /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(item.metadata.organization_id) ? (
                  <Link className="v2-org-edit-link" href={`/v2/organisations/${item.metadata.organization_id}/changement-bureau`}>Consulter la procédure de changement de bureau →</Link>
                ) : null}
              {item.notification_type === "training.scorecard_share_offered" &&
                item.resource_type === "archer_training_scorecard_share_offer" &&
                typeof item.resource_id === "string" &&
                /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(item.resource_id) ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Link className="v2-org-edit-link" href={"/v2/archer/activites/entrainements/partagees/" + item.resource_id}>Consulter, télécharger ou imprimer la fiche →</Link>
                    <form action={acceptTrainingScorecardShareAction}>
                      <input type="hidden" name="offer_id" value={item.resource_id}/>
                      <button className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white" type="submit">Ajouter à mes Activités</button>
                    </form>
                    <form action={declineTrainingScorecardShareAction}>
                      <input type="hidden" name="offer_id" value={item.resource_id}/>
                      <button className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium" type="submit">Refuser</button>
                    </form>
                  </div>
                ) : null}
              {!item.read_at ? (
                <form action={markNotificationReadAction} className="v2-auth-form">
                  <input type="hidden" name="notification_id" value={item.notification_id} />
                  <button className="v2-auth-secondary" type="submit">Marquer comme lue</button>
                </form>
              ) : null}
            </article>
          ))}
        </div>
      )}
      <Link className="v2-auth-brand" href="/v2/compte">← Retour à mon compte</Link>
    </section>
  );
}

export default function NotificationsPage({ searchParams }: { searchParams: Promise<{ erreur?: string; lu?: string; partage_refuse?: string }> }) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement des notifications…</section>}>
        <NotificationsContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
