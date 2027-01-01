"use client";

import { useMemo, useState } from "react";
import {
  addCustomStatutoryOffice,
  assignStatutoryOfficeHolder,
  createDefaultStatutoryBoardComposition,
  removeStatutoryOffice,
  type StatutoryBoardComposition,
} from "@/lib/v2/organizations/statutory-board";
import type {
  BoardChangeReporterRole,
  OrganizationBoardChangeCycleView,
} from "@/lib/v2/organizations/board-change-service";
import { openBoardChangeCycleAction, submitBoardChangeReportAction } from "./actions";

const roleLabels: Record<BoardChangeReporterRole, string> = {
  president: "Président",
  secretary: "Secrétaire",
  secretary_adjunct: "Secrétaire adjoint",
  treasurer: "Trésorier",
  treasurer_adjunct: "Trésorier adjoint",
};

export default function BoardChangeEditor({
  organizationId,
  cycle,
  members,
  opened,
  submitted,
  error,
}: {
  organizationId: string;
  cycle: OrganizationBoardChangeCycleView | null;
  members: string[];
  opened: boolean;
  submitted: boolean;
  error: string | null;
}) {
  const [composition, setComposition] = useState<StatutoryBoardComposition>(
    cycle?.own_report?.board_composition ?? cycle?.current_statutory_composition ?? createDefaultStatutoryBoardComposition(),
  );
  const [newPresident, setNewPresident] = useState(
    cycle?.own_report?.new_president_account_id ?? "",
  );
  const [newOfficeLabel, setNewOfficeLabel] = useState("");
  const [message, setMessage] = useState("");
  const serialized = useMemo(() => JSON.stringify(composition), [composition]);
  const canEdit = Boolean(cycle?.can_submit);

  function addOffice() {
    const label = newOfficeLabel.trim();
    if (label.length < 2) {
      setMessage("Indiquez un intitulé d’au moins deux caractères.");
      return;
    }
    const slug = label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    try {
      setComposition((current) => addCustomStatutoryOffice(current, {
        id: `${slug || "fonction"}-${current.offices.length + 1}`,
        label,
      }));
      setNewOfficeLabel("");
      setMessage("");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Ajout impossible.");
    }
  }

  if (!cycle) {
    return (
      <section className="v2-org-card">
        <h2>Ouvrir une déclaration de changement de bureau</h2>
        <p>Le Président peut ouvrir une procédure. Sa déclaration sera ensuite soumise à une seconde personne habilitée, qui remplira sa propre déclaration sans voir la première.</p>
        {opened ? <p className="v2-auth-success" role="status">La procédure est ouverte. Vous pouvez compléter votre déclaration.</p> : null}
        <form action={openBoardChangeCycleAction} className="v2-auth-form">
          <input type="hidden" name="organization_id" value={organizationId} />
          <button type="submit">Ouvrir la procédure →</button>
        </form>
      </section>
    );
  }

  return (
    <div className="v2-org-card">
      <h2>Déclaration indépendante</h2>
      <p className="v2-auth-legal">Votre rôle de déclarant : <strong>{cycle.required_reporter_role ? roleLabels[cycle.required_reporter_role] : "participant"}</strong>. Les déclarations restent privées jusqu’à la seconde confirmation.</p>
      {submitted ? <p className="v2-auth-success" role="status">Votre déclaration a été transmise.</p> : null}
      {error ? <p className="v2-auth-error" role="alert">{error}</p> : null}
      {message ? <p className="v2-auth-error" role="alert">{message}</p> : null}
      {cycle.status === "confirmed" ? (
        <section>
          <p className="v2-auth-success">Les deux déclarations concordent. La composition statutaire a été confirmée.</p>
          <p>Président déclaré pour l’application : {cycle.confirmed_president_account_id}</p>
          <p>Fonctions statutaires confirmées : {cycle.confirmed_board_composition?.offices.length ?? 0}</p>
        </section>
      ) : null}
      {cycle.status === "divergent" ? (
        <section className="v2-auth-error" role="status">
          <h3>Les deux déclarations ne concordent pas</h3>
          <p>Cette procédure reste conservée dans l’historique. Le Président peut ouvrir un nouveau cycle ; les deux nouvelles déclarations seront indépendantes et ne modifieront pas celles déjà enregistrées.</p>
          <form action={openBoardChangeCycleAction} className="v2-auth-form">
            <input type="hidden" name="organization_id" value={organizationId} />
            <button type="submit">Ouvrir une nouvelle procédure →</button>
          </form>
        </section>
      ) : null}
      {cycle.status === "awaiting_confirmation" && cycle.own_report ? (
        <p className="v2-auth-legal">Votre déclaration est enregistrée. En attente de la déclaration indépendante de l’autre personne habilitée. Vous ne pouvez pas la modifier après transmission.</p>
      ) : null}
      {canEdit && cycle.required_reporter_role ? (
        <form action={submitBoardChangeReportAction} className="v2-auth-form">
          <input type="hidden" name="organization_id" value={organizationId} />
          <input type="hidden" name="cycle_id" value={cycle.id} />
          <input type="hidden" name="reporter_role" value={cycle.required_reporter_role} />
          <input type="hidden" name="composition" value={serialized} />
          <h3>Président désigné pour Archery Manager</h3>
          <p className="v2-auth-legal">Ce choix concerne les responsabilités dans l’application. Il ne remplace pas la composition statutaire ci-dessous.</p>
          <label htmlFor="new-president">Compte du nouveau Président de l’application</label>
          <select id="new-president" name="new_president_account_id" required value={newPresident} onChange={(event) => setNewPresident(event.target.value)}>
            <option value="">Choisir un membre actif</option>
            {members.map((id, index) => <option key={id} value={id}>Membre actif {index + 1}</option>)}
          </select>
          <h3>Composition statutaire</h3>
          <p className="v2-auth-legal">Les intitulés peuvent être modifiés, ajoutés ou retirés. Une personne peut occuper plusieurs fonctions.</p>
          {composition.offices.map((office) => (
            <article className="v2-org-card" key={office.id}>
              <label htmlFor={`office-label-${office.id}`}>Intitulé de la fonction</label>
              <input id={`office-label-${office.id}`} value={office.label} maxLength={100} minLength={2} required onChange={(event) => setComposition((current) => ({
                ...current,
                offices: current.offices.map((item) => item.id === office.id ? { ...item, label: event.target.value } : item),
              }))} />
              <label htmlFor={`office-holder-${office.id}`}>Titulaire</label>
              <select id={`office-holder-${office.id}`} value={office.holderAccountId ?? ""} onChange={(event) => setComposition((current) => assignStatutoryOfficeHolder(current, office.id, event.target.value || null))}>
                <option value="">Non renseigné</option>
                {members.map((id, index) => <option key={id} value={id}>Membre actif {index + 1}</option>)}
              </select>
              <button className="v2-auth-secondary" type="button" onClick={() => {
                try { setComposition((current) => removeStatutoryOffice(current, office.id)); setMessage(""); }
                catch (cause) { setMessage(cause instanceof Error ? cause.message : "Suppression impossible."); }
              }}>Retirer cette fonction</button>
            </article>
          ))}
          <section className="v2-org-card">
            <label htmlFor="new-office-label">Ajouter une fonction statutaire</label>
            <input id="new-office-label" value={newOfficeLabel} maxLength={100} onChange={(event) => setNewOfficeLabel(event.target.value)} />
            <button type="button" className="v2-auth-secondary" onClick={addOffice}>Ajouter</button>
          </section>
          <button type="submit" disabled={!newPresident}>Transmettre ma déclaration indépendante →</button>
        </form>
      ) : null}
    </div>
  );
}
