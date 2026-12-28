"use client";

import { useState } from "react";
import { deleteArcherTrainingRuleTemplateAction, saveArcherTrainingRuleTemplateAction } from "./rule-template-actions";
import type { ArcherTrainingRuleTemplate } from "@/lib/v2/archer/rule-template-service";
import type { ActivityRulesetSnapshot } from "@/lib/models";
import ArcherTrainingRuleTemplateBuilder from "./rule-template-builder";

type Source = { courseId: string; courseName: string; snapshot: ActivityRulesetSnapshot; regulation: "amical" | "fed-fftl" | "fed-ffta" };

export default function ArcherTrainingRuleTemplateLibrary({ sessionId, templates, saved, deleted, error }: {
  sessionId: string;
  templates: ArcherTrainingRuleTemplate[];
  saved?: boolean;
  deleted?: boolean;
  error?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section className="min-w-0 w-full max-w-full space-y-3" aria-labelledby="rule-template-library-title">
      <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm font-semibold hover:bg-slate-50">Créer un format de parcours {open ? "−" : "+"}</button>
      {open ? <div className="min-w-0 w-full max-w-full overflow-hidden rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <div>
        <h2 id="rule-template-library-title" className="text-lg font-semibold">Ma bibliothèque de règlements</h2>
        <p className="mt-1 text-sm text-slate-600">Conservez vos configurations de tir pour les réutiliser. Chaque parcours et chaque ancienne feuille de marque gardent leur propre instantané, même si vous modifiez ou supprimez un modèle ici.</p>
      </div>
      {saved ? <p role="status" className="text-sm text-emerald-700">Le modèle a été enregistré dans votre bibliothèque.</p> : null}
      {deleted ? <p role="status" className="text-sm text-emerald-700">Le modèle a été supprimé. Les parcours déjà créés restent inchangés.</p> : null}
      {error ? <p role="alert" className="text-sm text-red-700">L'opération sur la bibliothèque n'a pas abouti. Vérifiez le nom du modèle et réessayez.</p> : null}
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Créer ou modifier un modèle personnel</h3>
        <ArcherTrainingRuleTemplateBuilder sessionId={sessionId} templates={templates}/>
      </div>
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Modèles enregistrés · {templates.length}/50</h3>
        {templates.length === 0 ? <p className="text-sm text-slate-500">Votre bibliothèque est vide.</p> : templates.map((template) => (
          <article key={template.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
            <div className="min-w-0">
              <strong className="block break-words">{template.template_name}</strong>
              <span className="text-xs text-slate-500">Libre / Custom · {template.configuration_snapshot.configuration.shootingFormats?.length ?? 0} format(s) · {template.configuration_snapshot.configuration.targetTypes?.length ?? 0} type(s) de cible · {template.configuration_snapshot.configuration.scoringRules.length} règle(s) de score</span>
            </div>
            <form action={deleteArcherTrainingRuleTemplateAction}>
              <input type="hidden" name="session_id" value={sessionId}/>
              <input type="hidden" name="template_id" value={template.id}/>
              <button type="submit" className="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-700">Supprimer</button>
            </form>
          </article>
        ))}
      </div>
      </div> : null}
    </section>
  );
}
