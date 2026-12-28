import { deleteArcherTrainingRuleTemplateAction, saveArcherTrainingRuleTemplateAction } from "./rule-template-actions";
import type { ArcherTrainingRuleTemplate } from "@/lib/v2/archer/rule-template-service";
import type { ActivityRulesetSnapshot } from "@/lib/models";
import ArcherTrainingRuleTemplateBuilder from "./rule-template-builder";

type Source = { courseId: string; courseName: string; snapshot: ActivityRulesetSnapshot; regulation: "amical" | "fed-fftl" | "fed-ffta" };

export default function ArcherTrainingRuleTemplateLibrary({ sessionId, templates, sources, saved, deleted, error }: {
  sessionId: string;
  templates: ArcherTrainingRuleTemplate[];
  sources: Source[];
  saved?: boolean;
  deleted?: boolean;
  error?: boolean;
}) {
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5" aria-labelledby="rule-template-library-title">
      <div>
        <h2 id="rule-template-library-title" className="text-lg font-semibold">Ma bibliothèque de règlements</h2>
        <p className="mt-1 text-sm text-slate-600">Conservez vos configurations de tir pour les réutiliser. Chaque parcours et chaque ancienne feuille de marque gardent leur propre instantané, même si vous modifiez ou supprimez un modèle ici.</p>
      </div>
      {saved ? <p role="status" className="text-sm text-emerald-700">Le modèle a été enregistré dans votre bibliothèque.</p> : null}
      {deleted ? <p role="status" className="text-sm text-emerald-700">Le modèle a été supprimé. Les parcours déjà créés restent inchangés.</p> : null}
      {error ? <p role="alert" className="text-sm text-red-700">L'opération sur la bibliothèque n'a pas abouti. Vérifiez le nom du modèle et réessayez.</p> : null}
      {sources.length > 0 ? (
        <div className="space-y-2 rounded-lg bg-slate-50 p-3">
          <h3 className="text-sm font-semibold">Enregistrer un règlement depuis un parcours existant</h3>
          {sources.map((source) => (
            <form key={source.courseId} action={saveArcherTrainingRuleTemplateAction} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
              <input type="hidden" name="session_id" value={sessionId}/>
              <input type="hidden" name="regulation" value={source.regulation}/>
              <input type="hidden" name="configuration_snapshot" value={JSON.stringify(source.snapshot)}/>
              <label className="min-w-0 space-y-1 text-xs font-medium text-slate-600">
                Parcours source
                <input readOnly value={source.courseName} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"/>
              </label>
              <label className="min-w-0 space-y-1 text-xs font-medium text-slate-600">
                Nom du modèle
                <input name="template_name" required maxLength={120} defaultValue={source.snapshot.rulesetName} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"/>
              </label>
              <button type="submit" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-white">Enregistrer</button>
            </form>
          ))}
        </div>
      ) : <p className="text-sm text-slate-500">Créez d'abord un parcours avec un règlement pour pouvoir enregistrer sa configuration comme modèle.</p>}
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
              <span className="text-xs text-slate-500">{template.regulation === "amical" ? "Amical" : template.regulation === "fed-fftl" ? "FFTL" : "FFTA"} · {template.configuration_snapshot.configuration.shootingFormats?.length ?? 0} format(s) · {template.configuration_snapshot.configuration.targetTypes?.length ?? 0} type(s) de cible · {template.configuration_snapshot.configuration.scoringRules.length} règle(s) de score</span>
            </div>
            <form action={deleteArcherTrainingRuleTemplateAction}>
              <input type="hidden" name="session_id" value={sessionId}/>
              <input type="hidden" name="template_id" value={template.id}/>
              <button type="submit" className="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-700">Supprimer</button>
            </form>
          </article>
        ))}
      </div>
    </section>
  );
}
