"use client";

export default function ScorecardPrintActions() {
  function openPrintDialog() {
    window.requestAnimationFrame(() => {
      window.focus();
      window.print();
    });
  }

  return (
    <div className="scorecard-print-actions mb-4 flex flex-wrap items-center gap-2">
      <button type="button" onClick={openPrintDialog} className="rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-700">
        Télécharger en PDF
      </button>
      <button type="button" onClick={openPrintDialog} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50">
        Imprimer
      </button>
      <p className="basis-full text-xs text-slate-500">Dans la fenêtre qui s’ouvre, choisissez « Enregistrer au format PDF » pour conserver une copie, ou sélectionnez votre imprimante.</p>
    </div>
  );
}
