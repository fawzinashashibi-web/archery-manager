"use client";

import { offerArcherTrainingParticipantScorecardAction } from "@/app/v2/archer/training-participant-actions";

type Props = {
  sessionId: string;
  scorecardId: string;
  status: "pending" | "accepted" | "declined" | null;
  enabled: boolean;
};

export default function ScorecardShareCheckbox({ sessionId, scorecardId, status, enabled }: Props) {
  const alreadySent = status === "pending" || status === "accepted";
  return (
    <form action={offerArcherTrainingParticipantScorecardAction} className="mt-3 border-t border-slate-200 pt-3">
      <input type="hidden" name="session_id" value={sessionId} />
      <input type="hidden" name="scorecard_id" value={scorecardId} />
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          name="offer"
          value="yes"
          checked={alreadySent}
          disabled={!enabled || alreadySent}
          onChange={(event) => {
            if (event.currentTarget.checked) event.currentTarget.form?.requestSubmit();
          }}
          className="mt-1"
        />
        <span>
          <strong>Proposer cette fiche à l’Archer dans son compte Archery Manager</strong>
          <span className="block text-xs text-slate-500">
            {status === "accepted"
              ? "Copie personnelle ajoutée aux Activités du destinataire."
              : status === "pending"
                ? "Proposition envoyée : le destinataire doit choisir quoi en faire."
                : enabled
                  ? "Le destinataire recevra une notification et restera libre d’ajouter, télécharger ou imprimer la fiche."
                  : "Disponible uniquement lorsque la fiche est terminée."}
          </span>
        </span>
      </label>
    </form>
  );
}
