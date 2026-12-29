"use client";

import { useEffect, useState } from "react";

type Orientation = "portrait" | "landscape";

export default function ScorecardPrintActions() {
  const [orientation, setOrientation] = useState<Orientation>("portrait");

  function applyPageOrientation(value: Orientation) {
    document.documentElement.dataset.scorecardOrientation = value;
    let style = document.getElementById("scorecard-print-page-rule") as HTMLStyleElement | null;
    if (!style) {
      style = document.createElement("style");
      style.id = "scorecard-print-page-rule";
      document.head.appendChild(style);
    }
    style.textContent = `@page { size: A5 ${value}; margin: 4mm; }`;
  }

  useEffect(() => {
    applyPageOrientation("portrait");
  }, []);

  function chooseOrientation(value: Orientation) {
    setOrientation(value);
    applyPageOrientation(value);
  }

  function openPrintDialog() {
    applyPageOrientation(orientation);
    window.focus();
    window.print();
  }

  return (
    <div className="scorecard-print-actions mb-4 flex flex-wrap items-center gap-3">
      <fieldset className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2">
        <legend className="px-1 text-xs font-semibold text-slate-600">Format papier A5</legend>
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
          <input type="radio" name="scorecard-orientation" value="portrait" checked={orientation === "portrait"} onChange={() => chooseOrientation("portrait")} />
          Portrait
        </label>
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
          <input type="radio" name="scorecard-orientation" value="landscape" checked={orientation === "landscape"} onChange={() => chooseOrientation("landscape")} />
          Paysage
        </label>
      </fieldset>
      <button type="button" onClick={openPrintDialog} className="rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-700">
        Télécharger en PDF
      </button>
      <button type="button" onClick={openPrintDialog} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50">
        Imprimer
      </button>
      <p className="basis-full text-xs text-slate-500">Le navigateur ouvre sa fenêtre d’impression : choisissez « Enregistrer au format PDF » pour créer le fichier, ou sélectionnez votre imprimante.</p>
    </div>
  );
}
