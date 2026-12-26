"use client";

import { useState } from "react";
import { saveArcherTrainingCourseAction } from "./actions";
import { buildTrainingCourseSnapshot, type TrainingCourseRulePreset, type TrainingCourseTargetDraft } from "@/lib/v2/archer/training-course-draft";

const PRESETS: Array<{ value: TrainingCourseRulePreset; label: string; note: string }> = [
  { value: "animal-round", label: "Animal Round — référentiel d'entraînement IFAA", note: "Jusqu'à 3 flèches ; première flèche marquante." },
  { value: "two-shoot-fftl", label: "Two-shoot FFTL — référentiel d'entraînement", note: "2 flèches, scores additionnés." },
  { value: "two-shoot-ffta", label: "Two-shoot FFTA — référentiel d'entraînement", note: "2 flèches, barème différencié selon leur rang." },
];

export default function ArcherTrainingCourseEditor({
  sessionId,
  sessionDate,
  nextOrder,
}: {
  sessionId: string;
  sessionDate: string;
  nextOrder: number;
}) {
  const [courseName, setCourseName] = useState("");
  const [preset, setPreset] = useState<TrainingCourseRulePreset | "">("");
  const [targets, setTargets] = useState<TrainingCourseTargetDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function updateTarget(index: number, patch: Partial<TrainingCourseTargetDraft>) {
    setTargets((current) => current.map((target, targetIndex) => targetIndex === index ? { ...target, ...patch } : target));
  }
  function addTarget() {
    setTargets((current) => [...current, { name: "", kind: "simple", components: [] }]);
  }
  function removeTarget(index: number) {
    setTargets((current) => current.filter((_, targetIndex) => targetIndex !== index));
  }
  function addComponent(index: number) {
    const target = targets[index];
    updateTarget(index, { components: [...target.components, ""] });
  }
  function updateComponent(targetIndex: number, componentIndex: number, value: string) {
    const components = targets[targetIndex].components.map((name, index) => index === componentIndex ? value : name);
    updateTarget(targetIndex, { components });
  }

  return (
    <form
      className="space-y-5 rounded-xl border border-slate-200 bg-white p-5"
      action={async (formData) => {
        setSaving(true);
        setError("");
        try {
          if (!preset) throw new Error("Choisissez explicitement un règlement et un format de tir.");
          const snapshot = buildTrainingCourseSnapshot({
            sessionId,
            sessionDate,
            courseId: crypto.randomUUID(),
            courseName,
            courseOrder: nextOrder,
            rulePreset: preset,
            targets,
          });
          formData.set("session_id", sessionId);
          formData.set("course_name", courseName);
          formData.set("course_order", String(nextOrder));
          formData.set("configuration_snapshot", JSON.stringify(snapshot));
          await saveArcherTrainingCourseAction(formData);
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : "Impossible d'enregistrer ce parcours.");
          setSaving(false);
        }
      }}
    >
      <div>
        <h2 className="text-xl font-semibold">Créer un parcours pour cette séance</h2>
        <p className="mt-1 text-sm text-slate-600">Chaque enregistrement crée un instantané indépendant. Vous pouvez ajouter plusieurs parcours à la même séance.</p>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <label className="block space-y-1 text-sm font-medium">
        Nom du parcours
        <input required maxLength={160} value={courseName} onChange={(event) => setCourseName(event.target.value)} placeholder="Ex. Parcours du matin" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
      </label>
      <label className="block space-y-1 text-sm font-medium">
        Règlement et format de tir
        <select required value={preset} onChange={(event) => setPreset(event.target.value as TrainingCourseRulePreset | "")} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
          <option value="">Choisir un référentiel…</option>
          {PRESETS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
        <span className="block text-xs font-normal text-slate-500">{PRESETS.find((item) => item.value === preset)?.note ?? "Aucun barème ne sera appliqué tant que vous n’aurez pas fait ce choix."}</span>
      </label>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Composition · {targets.length} cible(s)</h3>
          <button type="button" onClick={addTarget} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50">Ajouter une cible</button>
        </div>
        {targets.length === 0 && <p className="rounded-lg border border-dashed p-4 text-sm text-slate-500">Ajoutez les cibles de ce parcours. Les numéros seront attribués dans leur ordre.</p>}
        {targets.map((target, index) => (
          <article key={index} className="space-y-3 rounded-lg border border-slate-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-medium">Cible {index + 1}</h4>
              <button type="button" onClick={() => removeTarget(index)} className="text-sm text-red-700 underline">Supprimer</button>
            </div>
            <label className="block space-y-1 text-sm">Nom ou repère
              <input required value={target.name} onChange={(event) => updateTarget(index, { name: event.target.value })} placeholder="Ex. Sanglier, cible 12…" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="block space-y-1 text-sm">Structure
              <select value={target.kind} onChange={(event) => updateTarget(index, { kind: event.target.value as "simple" | "composite", components: event.target.value === "composite" ? (target.components.length ? target.components : [""]) : [] })} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="simple">Cible simple</option>
                <option value="composite">Cible composée</option>
              </select>
            </label>
            {target.kind === "composite" && (
              <div className="space-y-2 rounded-lg bg-slate-50 p-3">
                <h5 className="text-sm font-medium">Composants physiques</h5>
                {target.components.map((component, componentIndex) => (
                  <label key={componentIndex} className="block space-y-1 text-sm">Composant {componentIndex + 1}
                    <input required value={component} onChange={(event) => updateComponent(index, componentIndex, event.target.value)} placeholder="Ex. Tête, corps…" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                  </label>
                ))}
                <button type="button" disabled={target.components.length >= 20} onClick={() => addComponent(index)} className="text-sm font-medium text-blue-700 underline disabled:opacity-50">Ajouter un composant</button>
              </div>
            )}
          </article>
        ))}
      </div>
      <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        Ces trois référentiels sont des configurations de départ destinées à l'entraînement. Ils ne remplacent pas un règlement fédéral officiel, daté et applicable à une compétition.
      </div>
      <button type="submit" disabled={saving || !preset || !courseName.trim() || targets.length === 0} className="rounded-lg bg-blue-700 px-4 py-2 font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">
        {saving ? "Enregistrement…" : "Enregistrer ce parcours"}
      </button>
    </form>
  );
}
