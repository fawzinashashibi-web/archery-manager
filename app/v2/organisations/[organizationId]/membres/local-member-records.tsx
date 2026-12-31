import { createClient } from "@/lib/supabase/server";
import { getParisDateInputValue } from "@/lib/v2/organizations/date-utils";
import { listLocalOrganizationMemberRecords } from "@/lib/v2/organizations/local-member-record-service";
import { createLocalOrganizationMemberRecordAction, updateLocalOrganizationMemberRecordAction } from "./local-member-actions";

export async function LocalOrganizationMemberRecords({
  organizationId,
  notice,
}: {
  organizationId: string;
  notice?: string;
}) {
  const supabase = await createClient();
  let records: Awaited<ReturnType<typeof listLocalOrganizationMemberRecords>> = [];
  let loadError = false;
  try {
    records = await listLocalOrganizationMemberRecords(supabase, organizationId);
  } catch {
    loadError = true;
  }

  return (
    <section className="v2-org-card">
      <p className="v2-eyebrow">FICHES LOCALES</p>
      <h2>Adhérents sans compte Archer</h2>
      <p>
        Ces fiches appartiennent à l’Organisation. Leur création n’ouvre pas de compte personnel Archer ;
        un compte pourra être associé ultérieurement si la personne en possède un.
      </p>
      {notice === "cree" ? (
        <p className="v2-auth-success" role="status">La fiche locale a été créée. Aucun compte Archer n’a été créé.</p>
      ) : null}
      {notice === "modifie" ? (\n        <p className="v2-auth-success" role="status">La fiche locale a été mise à jour.</p>\n      ) : null}\n      {notice === "erreur-modification" ? (\n        <p className="v2-auth-error" role="alert">La modification a été refusée. Vérifiez les informations et vos droits d’accès.</p>\n      ) : null}\n      {notice === "erreur" ? (
        <p className="v2-auth-error" role="alert">La fiche n’a pas pu être créée. Vérifiez les informations et vos droits d’accès.</p>
      ) : null}

      <form action={createLocalOrganizationMemberRecordAction} className="v2-auth-form">
        <input type="hidden" name="organization_id" value={organizationId} />
        <h3>Créer une fiche d’adhérent</h3>
        <label htmlFor="local-member-first-name">Prénom</label>
        <input id="local-member-first-name" name="first_name" type="text" maxLength={120} autoComplete="given-name" required />
        <label htmlFor="local-member-last-name">Nom</label>
        <input id="local-member-last-name" name="last_name" type="text" maxLength={120} autoComplete="family-name" required />
        <label htmlFor="local-member-email">E-mail (facultatif)</label>
        <input id="local-member-email" name="email" type="email" maxLength={320} autoComplete="email" />
        <label htmlFor="local-member-phone">Téléphone (facultatif)</label>
        <input id="local-member-phone" name="phone" type="tel" maxLength={40} autoComplete="tel" />
        <label htmlFor="local-member-joined-on">Date d’effet de l’adhésion</label>
        <input id="local-member-joined-on" name="joined_on" type="date" defaultValue={getParisDateInputValue()} required />
        <button type="submit" className="v2-auth-secondary">Créer la fiche locale</button>
      </form>

      <h3>Fiches locales enregistrées ({records.length})</h3>
      {loadError ? (
        <p className="v2-auth-error" role="alert">Impossible de charger les fiches locales pour le moment.</p>
      ) : records.length === 0 ? (
        <p className="v2-auth-legal">Aucune fiche locale sans compte Archer n’est enregistrée.</p>
      ) : (
        <div className="v2-org-list">
          {records.map((record) => (
            <article className="v2-org-empty" key={record.recordId}>
              <div className="v2-org-card-top">
                <div>
                  <h3>{record.firstName} {record.lastName}</h3>
                  <p>Adhésion prévue le {new Date(record.joinedOn + "T00:00:00").toLocaleDateString("fr-FR")}</p>
                  {record.email ? <p>E-mail : {record.email}</p> : null}
                  {record.phone ? <p>Téléphone : {record.phone}</p> : null}
                </div>
                <span className="v2-org-status">{record.isEffective ? "Adhésion effective" : "Prise d’effet à venir"}</span>
              </div>
              <p className="v2-auth-legal">Fiche locale indépendante · Aucun compte Archer associé</p>
              <details className="v2-auth-form">
                <summary>Modifier l’identité et les coordonnées</summary>
                <form action={updateLocalOrganizationMemberRecordAction} className="v2-auth-form">
                  <input type="hidden" name="organization_id" value={organizationId} />
                  <input type="hidden" name="record_id" value={record.recordId} />
                  <label htmlFor={`local-first-${record.recordId}`}>Prénom</label>
                  <input id={`local-first-${record.recordId}`} name="first_name" type="text" maxLength={120} defaultValue={record.firstName} required />
                  <label htmlFor={`local-last-${record.recordId}`}>Nom</label>
                  <input id={`local-last-${record.recordId}`} name="last_name" type="text" maxLength={120} defaultValue={record.lastName} required />
                  <label htmlFor={`local-email-${record.recordId}`}>E-mail (facultatif)</label>
                  <input id={`local-email-${record.recordId}`} name="email" type="email" maxLength={320} defaultValue={record.email ?? ""} />
                  <label htmlFor={`local-phone-${record.recordId}`}>Téléphone (facultatif)</label>
                  <input id={`local-phone-${record.recordId}`} name="phone" type="tel" maxLength={40} defaultValue={record.phone ?? ""} />
                  <button type="submit" className="v2-auth-secondary">Enregistrer les modifications</button>
                </form>
              </details>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
