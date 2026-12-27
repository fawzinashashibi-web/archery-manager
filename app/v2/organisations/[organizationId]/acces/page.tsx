import Link from "next/link";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { listOrganizationMemberAccess, listOrganizationMemberAccessEvents, OrganizationMemberAccessError } from "@/lib/v2/organizations/member-access-admin-service";
import { manageOrganizationMemberAccessAction } from "./actions";

const statusLabel = { active: "Accès actif", suspended: "Accès suspendu" } as const;
const actionLabels = {
  grant: "Créer l’accès",
  suspend: "Suspendre",
  reactivate: "Rétablir",
  revoke: "Retirer définitivement",
} as const;

async function AccessContent({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ erreur?: string; operation?: string }>;
}) {
  await requireCurrentAccount();
  const { organizationId } = await params;
  const query = await searchParams;
  const supabase = await createClient();
  let members;
  let accessHistory: Awaited<ReturnType<typeof listOrganizationMemberAccessEvents>> = [];
  let denied = false;
  try {
    members = await listOrganizationMemberAccess(supabase, organizationId);
    accessHistory = await listOrganizationMemberAccessEvents(supabase, organizationId);
  } catch (error) {
    if (error instanceof OrganizationMemberAccessError && error.code === "42501") denied = true;
    else throw error;
  }

  return (
    <section className="v2-organizations-content">
      <Link className="v2-auth-brand" href="/v2/organisations">← Mes Organisations</Link>
      <p className="v2-eyebrow">ADMINISTRATION DES ACCÈS</p>
      <h1>Accès à l’espace Organisation</h1>
      <p className="v2-auth-intro">
        Cette gestion concerne uniquement l’accès à l’espace de cette Organisation. Elle ne modifie ni l’adhésion, ni le compte personnel Archery Manager, ni les droits dans une autre Organisation. Chaque décision exige un motif et conserve son historique.
      </p>
      {query.operation === "grant" ? <p className="v2-auth-success" role="status">L’accès a été créé.</p> : null}
      {query.operation === "suspend" ? <p className="v2-auth-success" role="status">L’accès a été suspendu.</p> : null}
      {query.operation === "reactivate" ? <p className="v2-auth-success" role="status">L’accès a été rétabli.</p> : null}
      {query.operation === "revoke" ? <p className="v2-auth-success" role="status">L’accès a été retiré. L’historique est conservé.</p> : null}
      {query.erreur ? <p className="v2-auth-error" role="alert">L’opération a été refusée. Vérifiez vos autorisations, l’état de l’adhésion et le motif saisi.</p> : null}
      {denied ? (
        <div className="v2-org-empty">
          <h2>Accès non autorisé</h2>
          <p>Cette fonction est réservée au Président, au Vice-président pendant une délégation présidentielle active, ou au Responsable informatique ayant reçu l’autorisation explicite du Président.</p>
        </div>
      ) : (
        <div className="v2-org-list">
          {(members ?? []).map((member) => (
            <article className="v2-org-card" key={member.membershipId}>
              <div className="v2-org-card-top">
                <div>
                  <p className="v2-eyebrow">ADHÉSION ACTIVE</p>
                  <h2>{member.email ?? member.accountId}</h2>
                  <p>Membre depuis le {new Date(`${member.joinedOn}T00:00:00`).toLocaleDateString("fr-FR")}</p>
                </div>
                <span className="v2-org-status">
                  {member.accessStatus ? statusLabel[member.accessStatus] : "Aucun accès attribué"}
                </span>
              </div>
              <form action={manageOrganizationMemberAccessAction} className="v2-auth-form">
                <input type="hidden" name="organization_id" value={organizationId} />
                <input type="hidden" name="membership_id" value={member.membershipId} />
                <label htmlFor={`reason-${member.membershipId}`}>Motif de la décision</label>
                <input id={`reason-${member.membershipId}`} name="reason" type="text" minLength={3} maxLength={500} required placeholder="Motif obligatoire (3 à 500 caractères)" />
                {member.accessStatus === null ? (
                  <button className="v2-auth-secondary" type="submit" name="action" value="grant">{actionLabels.grant}</button>
                ) : member.accessStatus === "active" ? (
                  <>
                    <button className="v2-auth-secondary" type="submit" name="action" value="suspend">{actionLabels.suspend}</button>
                    <button className="v2-auth-secondary" type="submit" name="action" value="revoke">{actionLabels.revoke}</button>
                  </>
                ) : (
                  <>
                    <button className="v2-auth-secondary" type="submit" name="action" value="reactivate">{actionLabels.reactivate}</button>
                    <button className="v2-auth-secondary" type="submit" name="action" value="revoke">{actionLabels.revoke}</button>
                  </>
                )}
              </form>
            </article>
          ))}
          {(members ?? []).length === 0 ? <div className="v2-org-empty"><h2>Aucun membre actif</h2><p>Un accès ne peut être attribué qu’à une personne disposant d’une adhésion active.</p></div> : null}
        </div>
      )}
      {!denied ? (
        <section className="v2-org-card">
          <h2>Historique des décisions d’accès</h2>
          <p>Les créations, suspensions, rétablissements et retraits sont conservés avec leur motif, leur auteur et leur date. Cet historique concerne uniquement cette Organisation.</p>
          {accessHistory.length === 0 ? <p>Aucune décision enregistrée.</p> : (
            <div className="v2-org-list">
              {accessHistory.map((event) => (
                <article className="v2-org-empty" key={event.eventId}>
                  <div className="v2-org-card-top">
                    <div>
                      <h3>{({
                        access_granted: "Accès créé",
                        access_suspended: "Accès suspendu",
                        access_reactivated: "Accès rétabli",
                        access_revoked: "Accès retiré",
                      } as const)[event.eventType]}</h3>
                      <p>Personne concernée : {event.memberEmail ?? event.accountId}</p>
                      <p>Décision prise par : {event.actorEmail ?? "Compte indisponible"}</p>
                    </div>
                    <span className="v2-org-status">{new Date(event.recordedAt).toLocaleString("fr-FR")}</span>
                  </div>
                  <p><strong>Motif :</strong> {event.reason}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : null}
      <Link className="v2-auth-brand" href="/v2/organisations">← Retour aux Organisations</Link>
    </section>
  );
}

export default function OrganizationAccessPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ erreur?: string; operation?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement des accès…</section>}>
        <AccessContent params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
