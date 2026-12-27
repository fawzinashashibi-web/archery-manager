import Link from "next/link";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { cancelAccountClosure, markNotificationRead, requestAccountClosure } from "../actions";

type ClosureRequest = {
  request_id: string;
  requested_at: string;
  due_at: string;
  status: "pending" | "cancelled" | "completed" | "suspended" | "reactivated";
  cancelled_at: string | null;
  completed_at: string | null;
};

type AccountNotification = {
  notification_id: string;
  notification_type: string;
  title: string;
  body: string;
  created_at: string;
  read_at: string | null;
  metadata: { organization_id?: string; organization_name?: string };
};

async function ClosureContent({ searchParams }: {
  searchParams: Promise<{ requested?: string; cancelled?: string; error?: string }>;
}) {
  await requireCurrentAccount();
  const params = await searchParams;
  const supabase = await createClient();
  const [requestResult, notificationResult] = await Promise.all([
    supabase.rpc("get_my_account_closure_request"),
    supabase.rpc("get_my_notifications", { p_limit: 30 }),
  ]);

  if (requestResult.error || notificationResult.error) {
    throw new Error("Impossible de charger les informations de votre compte.");
  }

  const requests = Array.isArray(requestResult.data) ? requestResult.data as ClosureRequest[] : [];
  const request = requests[0] ?? null;
  const notifications = Array.isArray(notificationResult.data)
    ? notificationResult.data as AccountNotification[]
    : [];
  const pending = request?.status === "pending";

  return (
    <section className="v2-auth-card v2-closure-card" aria-labelledby="v2-closure-title">
      <Link className="v2-auth-brand" href="/v2/compte">← Retour à mon compte</Link>
      <p className="v2-eyebrow">GESTION DU COMPTE PERSONNEL</p>
      <h1 id="v2-closure-title">Fermeture de mon compte</h1>
      <p className="v2-auth-intro">
        Lorsqu’un compte exerce des responsabilités dans une Organisation, la fermeture est précédée
        d’un délai de 30 jours calendaires. Les entités concernées sont averties afin d’organiser
        la continuité. Vous pouvez annuler votre demande à tout moment avant l’échéance ; vos accès
        et responsabilités restent actifs pendant le préavis.
      </p>
      <p className="v2-auth-legal">
        La fermeture du compte met fin à l’accès à Archery Manager ; elle ne constitue pas une demande
        de suppression de toutes vos données personnelles. Une demande distincte de suppression
        des données relève d’une procédure séparée et de vérifications adaptées.
      </p>

      {params.requested === "1" ? <p className="v2-auth-success" role="status">Votre demande est enregistrée. Vos accès et responsabilités restent inchangés pendant les 30 jours de préavis.</p> : null}
      {params.cancelled === "1" ? <p className="v2-auth-success" role="status">Votre demande a été annulée. Votre compte et vos responsabilités restent inchangés.</p> : null}
      {params.error === "not-eligible" ? <p className="v2-auth-error" role="alert">Cette procédure différée concerne les comptes qui exercent actuellement une responsabilité applicative dans une Organisation.</p> : null}
      {params.error === "acknowledgement" ? <p className="v2-auth-error" role="alert">Confirmez avoir compris les conditions de fermeture avant de poursuivre.</p> : null}
      {params.error && !["not-eligible", "acknowledgement"].includes(params.error) ? <p className="v2-auth-error" role="alert">L’opération n’a pas pu être effectuée. Réessayez ou contactez l’assistance.</p> : null}

      {pending ? (
        <div className="v2-closure-pending">
          <p className="v2-eyebrow">DEMANDE EN COURS</p>
          <h2>Votre compte reste actif</h2>
          <p>La demande a été enregistrée le {new Date(request.requested_at).toLocaleDateString("fr-FR", { dateStyle: "long" })}.</p>
          <p>Échéance du préavis : <strong>{new Date(request.due_at).toLocaleDateString("fr-FR", { dateStyle: "long" })}</strong>.</p>
          <p>Vous conservez tous vos accès et vos responsabilités pendant ce délai. Vous pouvez annuler la demande à tout moment avant l’échéance.</p>
          <form action={cancelAccountClosure}>
            <button className="v2-closure-secondary" type="submit">Annuler ma demande de fermeture</button>
          </form>
        </div>
      ) : (
        <div className="v2-closure-start">
          {request?.status === "cancelled" ? <p className="v2-auth-success">Votre précédente demande a été annulée.</p> : null}
          {request?.status === "reactivated" ? <p className="v2-auth-success">Votre compte a été réactivé après vérification de votre identité et rétablissement de la gouvernance.</p> : null}
          {request?.status === "completed" ? <p className="v2-auth-success">La fermeture du compte a été finalisée.</p> : null}
          {request?.status === "suspended" ? <p className="v2-auth-error">Le compte est en veille dans l’attente du rétablissement de la gouvernance des entités concernées.</p> : null}
          <p>La demande informe les responsables des Organisations où vous exercez une responsabilité active. Elle ne désactive pas immédiatement votre compte.</p>
          <form action={requestAccountClosure} className="v2-auth-form">
            <label className="v2-auth-legal" htmlFor="closure-policy-acknowledged">
              <input id="closure-policy-acknowledged" name="closure_policy_acknowledged" type="checkbox" value="yes" required />
              Je confirme avoir compris le délai de 30 jours calendaires, l’information des entités où j’exerce des responsabilités, la possibilité d’annuler pendant ce délai et la distinction entre fermeture du compte et suppression des données personnelles.
            </label>
            <button className="v2-closure-primary" type="submit">Demander la fermeture de mon compte <span aria-hidden="true">→</span></button>
          </form>
        </div>
      )}

      <div className="v2-closure-notifications">
        <div className="v2-closure-notifications-heading">
          <div><p className="v2-eyebrow">CENTRE DE NOTIFICATIONS</p><h2>Mes notifications</h2></div>
          <span>{notifications.filter(item => item.read_at === null).length} non lue(s)</span>
        </div>
        {notifications.length === 0 ? <p className="v2-closure-empty">Aucune notification pour le moment.</p> : (
          <ul>
            {notifications.map(item => (
              <li key={item.notification_id} className={item.read_at === null ? "is-unread" : ""}>
                <div><strong>{item.title}</strong><p>{item.body}</p><time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}</time></div>
                <div className="v2-closure-notification-actions">
                  {item.notification_type === "organization.governance_recovery_ready_for_review" ? (
                    <Link href="/v2/administration/gouvernance">Ouvrir le dossier central</Link>
                  ) : item.metadata?.organization_id && item.notification_type === "organization.governance_recovery_required" ? (
                    <Link href={`/v2/organisations/${item.metadata.organization_id}/recuperation`}>Ouvrir le dossier de l’Organisation</Link>
                  ) : null}
                  {item.read_at === null ? <form action={markNotificationRead}><input type="hidden" name="notificationId" value={item.notification_id} /><button type="submit">Marquer comme lue</button></form> : <span className="v2-closure-read-label">Lue</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export default function AccountClosurePage({ searchParams }: {
  searchParams: Promise<{ requested?: string; cancelled?: string; error?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement de la gestion du compte…</section>}>
        <ClosureContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
