"use client";

import { useEffect, useState } from "react";

type DraftState = {
  name: string;
  targetCount: number;
  ready: boolean;
};

export default function ArcherTrainingCourseDraftSidebar({
  initialName = "",
  initialTargetCount = 0,
  initialReady = false,
}: {
  initialName?: string;
  initialTargetCount?: number;
  initialReady?: boolean;
}) {
  const [draft, setDraft] = useState<DraftState>({
    name: initialName,
    targetCount: initialTargetCount,
    ready: initialReady,
  });

  useEffect(() => {
    function onDraftUpdate(event: Event) {
      const detail = (event as CustomEvent<Partial<DraftState>>).detail;
      if (!detail) return;
      setDraft((current) => ({
        name: typeof detail.name === "string" ? detail.name : current.name,
        targetCount: typeof detail.targetCount === "number" ? detail.targetCount : current.targetCount,
        ready: typeof detail.ready === "boolean" ? detail.ready : current.ready,
      }));
    }
    window.addEventListener("archery-manager:course-draft-update", onDraftUpdate);
    return () => window.removeEventListener("archery-manager:course-draft-update", onDraftUpdate);
  }, []);

  return (
    <section className="mt-3 rounded-lg border border-blue-200 bg-blue-50/60 p-3" aria-live="polite">
      <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">Parcours en cours</p>
      <p className="mt-1 break-words text-sm font-semibold text-slate-900">
        {draft.name.trim() || "Nouveau parcours"}
      </p>
      <p className="mt-1 text-xs text-slate-600">{draft.targetCount} cible(s) renseignée(s)</p>
      <button
        type="submit"
        form="training-course-editor-form"
        disabled={!draft.ready}
        className="mt-3 w-full rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
      >
        Valider le parcours
      </button>
      {!draft.ready ? <p className="mt-2 text-xs text-slate-600">Le bouton sera activé lorsque le règlement, le format et toutes les cibles seront validés.</p> : null}
    </section>
  );
}
