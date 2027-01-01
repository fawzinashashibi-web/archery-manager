import { createClient } from "@/lib/supabase/server";
import { getParisDateInputValue } from "@/lib/v2/organizations/date-utils";
import { listLocalOrganizationFormerMembers, listLocalOrganizationMemberPeriodHistory, listLocalOrganizationMemberRecords } from "@/lib/v2/organizations/local-member-record-service";
import { createLocalOrganizationMemberRecordAction, transitionLocalOrganizationMemberPeriodAction, updateLocalOrganizationMemberRecordAction } from "./local-member-actions";

function getDefaultLocalRejoinDate(lastEndedOn: string): string {
  const [year, month, day] = lastEndedOn.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
  const today = getParisDateInputValue();
  return next > today ? next : today;
}

export async function LocalOrganizationMemberRecords({
  organizationId,
  notice,
  query = "",
  fromDate = "",
  toDate = "",
}: {
  organizationId: string;
  notice?: string;
  query?: string;
  fromDate?: string;
  toDate?: string;
}) {
  const supabase = await createClient();
  let records: Awaited<ReturnType<typeof listLocalOrganizationMemberRecords>> = [];
  let formerMembers: Awaited<ReturnType<typeof listLocalOrganizationFormerMembers>> = [];
  let periodHistory: Awaited<ReturnType<typeof listLocalOrganizationMemberPeriodHistory>> = [];
  let loadError = false;
  try {
    [records, formerMembers, periodHistory] = await Promise.all([
      listLocalOrganizationMemberRecords(supabase, organizationId),
      listLocalOrganizationFormerMembers(supabase, organizationId),
      listLocalOrganizationMemberPeriodHistory(supabase, organizationId),
    ]);
  } catch {
    loadError = true;
  }

  const normalizedQuery = query.trim().toLocaleLowerCase("fr-FR");
  const matchesQuery = (values: Array<string | null | undefined>) =>
    !normalizedQuery || values.some((value) => value?.toLocaleLowerCase("fr-FR").includes(normalizedQuery));
  const matchesDateRange = (date: string) => (!fromDate || date >= fromDate) && (!toDate || date <= toDate);
  const hasFilters = Boolean(normalizedQuery || fromDate || toDate);
  const filteredRecords = records.filter((record) =>
    matchesQuery([record.firstName, record.lastName, record.email, record.phone]) && matchesDateRange(record.joinedOn));
  const filteredFormerMembers = formerMembers.filter((member) =>
    matchesQuery([member.firstName, member.lastName, member.email, member.phone]) && matchesDateRange(member.lastJoinedOn));
  const filteredPeriodHistory = periodHistory.filter((period) =>
    matchesQuery([period.firstName, period.lastName]) && matchesDateRange(period.joinedOn));

  return (
    <section className="v2-org-card">
      <p className="v2-eyebrow">FICHES LOCALES</p>
      <h2>Adhérents sans compte Archer</h2>
      <p>
        Ces fiches appartiennent à l’Organisation. Leur création n’ouvre pas de compte personnel Archer ;
        un compte pourra être associé ultérieurement si la personne en possède un. Chaque première adhésion doit être appuyée par une décision favorable de l’instance compétente ; le Secrétaire enregistre cette décision sans la prendre lui-même.
      </p>
      {notice === "cree" ? <p className="v2-auth-success" role="status">La fiche locale a été créée. Aucun compte Archer n’a été créé.</p> : null}
      {notice === "modifie" ? <p className="v2-auth-success" role="status">La fiche locale a été mise à jour.</p> : null}
      {notice === "erreur-modification" ? <p className="v2-auth-error" role="alert">La modification a été refusée. Vérifiez les informations et vos droits d’accès.</p> : null}
      {notice === "periode-cloturee" ? <p className="v2-auth-success" role="status">La période d’adhésion a été clôturée. La fiche et son historique sont conservés.</p> : null}
      {notice === "periode-renouvelee" ? <p className="v2-auth-success" role="status">La nouvelle période d’adhésion a été enregistrée sur la même fiche.</p> : null}
      {notice === "erreur-periode" ? <p className="v2-auth-error" role="alert">L’opération sur la période a été refusée. Vérifiez la date, l’ordre des périodes et vos droits.</p> : null}
      {notice === "erreur" ? <p className="v2-auth-error" role="alert">La fiche n’a pas pu être créée. Vérifiez les informations et vos droits d’accès.</p> : null}

      <form action={createLocalOrganizationMemberRecordAction} className="v2-auth-form">
        <input type="hidden" name="organization_id" value={organizationId} />
        <h3>Créer une fiche et enregistrer l’admission</h3>
        <label htmlFor="local-member-first-name">Prénom</label>
        <input id="local-member-first-name" name="first_name" type="text" maxLength={120} autoComplete="given-name" required />
        <label htmlFor="local-member-last-name">Nom</label>
        <input id="local-member-last-name" name="last_name" type="text" maxLength={120} autoComplete="family-name" required />
        <label htmlFor="local-member-email">E-mail (facultatif)</label>
        <input id="local-member-email" name="email" type="email" maxLength={320} autoComplete="email" />
        <label htmlFor="local-member-phone">Téléphone (facultatif)</label>
        <input id="local-member-phone" name="phone" type="tel" maxLength={40} autoComplete="tel" />
        <label htmlFor="local-member-decision-date">Date de la décision d’admission</label>
        <input id="local-member-decision-date" name="decided_on" type="date" max={getParisDateInputValue()} defaultValue={getParisDateInputValue()} required />
        <label htmlFor="local-member-competent-body">Instance ayant pris la décision</label>
        <input id="local-member-competent-body" name="competent_body" type="text" minLength={2} maxLength={160} placeholder="Conseil d’administration" required />
        <label htmlFor="local-member-source-reference">Référence du procès-verbal ou de la décision (facultatif)</label>
        <input id="local-member-source-reference" name="source_reference" type="text" maxLength={500} />
        <label htmlFor="local-member-joined-on">Date d’effet de l’adhésion (égale ou postérieure à la décision)</label>
        <input id="local-member-joined-on" name="joined_on" type="date" defaultValue={getParisDateInputValue()} required />
        <button type="submit" className="v2-auth-secondary">Enregistrer la décision et créer l’adhésion</button>
      </form>

      <h3>Adhérents actifs ou à venir ({filteredRecords.length}{hasFilters ? ` sur ${records.length}` : ""})</h3>
      {loadError ? (
        <p className="v2-auth-error" role="alert">Impossible de charger les fiches locales pour le moment.</p>
      ) : filteredRecords.length === 0 ? (
        <p className="v2-auth-legal">Aucune fiche locale sans compte Archer n’est actuellement active ou prévue.</p>
      ) : (
        <div className="v2-org-list">
          {filteredRecords.map((record) => (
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
                  <label htmlFor={"local-first-" + record.recordId}>Prénom</label>
                  <input id={"local-first-" + record.recordId} name="first_name" type="text" maxLength={120} defaultValue={record.firstName} required />
                  <label htmlFor={"local-last-" + record.recordId}>Nom</label>
                  <input id={"local-last-" + record.recordId} name="last_name" type="text" maxLength={120} defaultValue={record.lastName} required />
                  <label htmlFor={"local-email-" + record.recordId}>E-mail (facultatif)</label>
                  <input id={"local-email-" + record.recordId} name="email" type="email" maxLength={320} defaultValue={record.email ?? ""} />
                  <label htmlFor={"local-phone-" + record.recordId}>Téléphone (facultatif)</label>
                  <input id={"local-phone-" + record.recordId} name="phone" type="tel" maxLength={40} defaultValue={record.phone ?? ""} />
                  <button type="submit" className="v2-auth-secondary">Enregistrer les modifications</button>
                </form>
              </details>
              {record.isEffective ? (
                <form action={transitionLocalOrganizationMemberPeriodAction} className="v2-auth-form">
                  <input type="hidden" name="organization_id" value={organizationId} />
                  <input type="hidden" name="record_id" value={record.recordId} />
                  <input type="hidden" name="period_action" value="end" />
                  <label htmlFor={"local-end-" + record.recordId}>Date d’effet de fin d’adhésion</label>
                  <input id={"local-end-" + record.recordId} name="effective_on" type="date" min={record.joinedOn} max={getParisDateInputValue()} defaultValue={getParisDateInputValue()} required />
                  <button type="submit" className="v2-auth-secondary">Clôturer cette période</button>
                </form>
              ) : null}
            </article>
          ))}
        </div>
      )}
      <h3>Anciens adhérents locaux ({filteredFormerMembers.length}{hasFilters ? ` sur ${formerMembers.length}` : ""})</h3>
      {loadError ? (
        <p className="v2-auth-error" role="alert">Impossible de charger l’historique des fiches locales.</p>
      ) : filteredFormerMembers.length === 0 ? (
        <p className="v2-auth-legal">Aucune ancienne période locale clôturée.</p>
      ) : (
        <div className="v2-org-list">
          {filteredFormerMembers.map((member) => (
            <article className="v2-org-empty" key={member.recordId}>
              <h4>{member.firstName} {member.lastName}</h4>
              <p>Dernière période : du {new Date(member.lastJoinedOn + "T00:00:00").toLocaleDateString("fr-FR")} au {new Date(member.lastEndedOn + "T00:00:00").toLocaleDateString("fr-FR")}</p>
              {member.email ? <p>E-mail : {member.email}</p> : null}
              {member.phone ? <p>Téléphone : {member.phone}</p> : null}
              <form action={transitionLocalOrganizationMemberPeriodAction} className="v2-auth-form">
                <input type="hidden" name="organization_id" value={organizationId} />
                <input type="hidden" name="record_id" value={member.recordId} />
                <input type="hidden" name="period_action" value="renew" />
                <h5>Décision favorable de réadhésion</h5>
                <label htmlFor={"local-rejoin-decision-" + member.recordId}>Date de la décision</label>
                <input id={"local-rejoin-decision-" + member.recordId} name="decided_on" type="date" max={getParisDateInputValue()} defaultValue={getParisDateInputValue()} required />
                <label htmlFor={"local-rejoin-body-" + member.recordId}>Instance ayant pris la décision</label>
                <input id={"local-rejoin-body-" + member.recordId} name="competent_body" type="text" minLength={2} maxLength={160} placeholder="Conseil d’administration" required />
                <label htmlFor={"local-rejoin-reference-" + member.recordId}>Référence du procès-verbal ou de la décision (facultatif)</label>
                <input id={"local-rejoin-reference-" + member.recordId} name="source_reference" type="text" maxLength={500} />
                <label htmlFor={"local-rejoin-" + member.recordId}>Date d’effet de la nouvelle adhésion</label>
                <input id={"local-rejoin-" + member.recordId} name="effective_on" type="date" min={new Date(new Date(member.lastEndedOn + "T00:00:00Z").getTime() + 86400000).toISOString().slice(0, 10)} defaultValue={getDefaultLocalRejoinDate(member.lastEndedOn)} required />
                <button type="submit" className="v2-auth-secondary">Enregistrer la décision et la réadhésion</button>
              </form>
            </article>
          ))}
        </div>
      )}
      <h3>Historique complet des périodes d’adhésion locales ({filteredPeriodHistory.length}{hasFilters ? ` sur ${periodHistory.length}` : ""})</h3>
      {loadError ? (
        <p className="v2-auth-error" role="alert">Impossible de charger l’historique complet des périodes.</p>
      ) : filteredPeriodHistory.length === 0 ? (
        <p className="v2-auth-legal">Aucune période enregistrée.</p>
      ) : (
        <div className="v2-org-list">
          {filteredPeriodHistory.map((period, index) => (
            <article className="v2-org-empty" key={period.recordId + "-" + period.joinedOn + "-" + index}>
              <h4>{period.firstName} {period.lastName}</h4>
              <p>Du {new Date(period.joinedOn + "T00:00:00").toLocaleDateString("fr-FR")}{period.endedOn ? " au " + new Date(period.endedOn + "T00:00:00").toLocaleDateString("fr-FR") : " · sans date de fin enregistrée"}</p>
              <span className="v2-org-status">{period.status === "active" ? "Période active ou à venir" : "Période clôturée"}</span>
              {period.decisionDate && period.competentBody ? (
                <p className="v2-auth-legal">
                  Décision favorable du {new Date(period.decisionDate + "T00:00:00").toLocaleDateString("fr-FR")} · Instance : {period.competentBody}
                  {period.decisionReference ? " · Référence : " + period.decisionReference : ""}
                </p>
              ) : (
                <p className="v2-auth-legal">Aucune décision liée à cette période n’est disponible dans le registre.</p>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
