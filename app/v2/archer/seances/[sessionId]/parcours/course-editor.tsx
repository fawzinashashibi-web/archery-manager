"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { appendArcherTrainingOpenCourseTargetsAction, saveArcherTrainingCourseAction } from "./actions";
import { buildTrainingCourseSnapshot, getTrainingPresetScoringZones, type TrainingCourseRegulation, type TrainingCourseRulePreset, type TrainingCourseTargetDraft } from "@/lib/v2/archer/training-course-draft";
import type { ArcherTrainingRuleTemplate } from "@/lib/v2/archer/rule-template-service";
import type { ActivityRulesetSnapshot } from "@/lib/models";

const PRESETS: Array<{ value: TrainingCourseRulePreset; regulation: Exclude<TrainingCourseRegulation, "amical">; label: string; note: string }> = [
  { value: "animal-round", regulation: "fed-fftl", label: "Animal Round", note: "Jusqu'à 3 flèches ; première flèche marquante." },
  { value: "two-shoot-fftl", regulation: "fed-fftl", label: "Two-shoot FFTL", note: "2 flèches, scores additionnés." },
  { value: "two-shoot-ffta", regulation: "fed-ffta", label: "Two-shoot FFTA", note: "2 flèches, barème différencié selon leur rang." },
];

export default function ArcherTrainingCourseEditor({
  sessionId,
  sessionDate,
  nextOrder,
  appendCourse,
  templates,
}: {
  sessionId: string;
  sessionDate: string;
  nextOrder: number;
  templates: ArcherTrainingRuleTemplate[];
  appendCourse?: { id: string; snapshotCourseId: string; courseName: string; courseOrder: number; targetCount: number; regulation: TrainingCourseRegulation; preset: TrainingCourseRulePreset; rulesetTemplateSnapshot?: ActivityRulesetSnapshot; shootingFormatId?: string; scoringCategoryId?: string };
}) {
  const [courseId] = useState(() => appendCourse?.snapshotCourseId ?? crypto.randomUUID());
  const [selectedTemplateId, setSelectedTemplateId] = useState(appendCourse?.rulesetTemplateSnapshot ? "__append__" : "");
  const selectedTemplate = templates.find((template) => template.id === selectedTemplateId);
  const activeTemplateSnapshot = appendCourse?.rulesetTemplateSnapshot ?? selectedTemplate?.configuration_snapshot;
  const [selectedFormatId, setSelectedFormatId] = useState(appendCourse?.shootingFormatId ?? appendCourse?.rulesetTemplateSnapshot?.configuration.shootingFormats?.[0]?.id ?? "");
  const [selectedCategoryId, setSelectedCategoryId] = useState(appendCourse?.scoringCategoryId ?? appendCourse?.rulesetTemplateSnapshot?.configuration.categories?.[0]?.id ?? "");
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [pendingPhotoDeletions, setPendingPhotoDeletions] = useState<string[]>([]);
  const [courseName, setCourseName] = useState(appendCourse?.courseName ?? "");
  const [regulation, setRegulation] = useState<TrainingCourseRegulation | "">(appendCourse?.regulation ?? "");
  const [preset, setPreset] = useState<TrainingCourseRulePreset | "">(appendCourse?.preset ?? "");
  const [rulesValidated, setRulesValidated] = useState(Boolean(appendCourse));
  const [targetMode, setTargetMode] = useState<"fixed" | "open">(appendCourse ? "open" : "fixed");
  const [targetCount, setTargetCount] = useState("20");
  const [targets, setTargets] = useState<TrainingCourseTargetDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");


  async function uploadPhoto(file: File | undefined, targetIndex: number, componentIndex?: number) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type) || file.size < 1 || file.size > 5 * 1024 * 1024) {
      setError("Choisissez une image JPEG, PNG, WebP ou GIF de 5 Mo maximum.");
      return;
    }
    let uploadedPath: string | null = null;
    let supabaseClient: ReturnType<typeof createClient> | null = null;
    try {
      const supabase = createClient();
      supabaseClient = supabase;
      const auth = await supabase.auth.getUser();
      if (auth.error || !auth.data.user) throw new Error("Votre session a expiré. Reconnectez-vous.");
      const extension = file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1];
      const path = auth.data.user.id + "/" + sessionId + "/" + courseId + "/" + crypto.randomUUID() + "." + extension;
      const uploaded = await supabase.storage.from("archer-training-target-photos").upload(path, file, { contentType: file.type, upsert: false });
      if (uploaded.error) throw new Error(uploaded.error.message);
      uploadedPath = path;
      const signed = await supabase.storage.from("archer-training-target-photos").createSignedUrl(path, 3600);
      if (signed.error) throw new Error(signed.error.message);
      setPhotoUrls((current) => ({ ...current, [path]: signed.data.signedUrl }));
      const previousPath = componentIndex === undefined
        ? targets[targetIndex]?.photoPath
        : targets[targetIndex]?.components[componentIndex]?.photoPath;
      if (componentIndex === undefined) updateTarget(targetIndex, { photoPath: path });
      else updateComponent(targetIndex, componentIndex, { photoPath: path });
      if (previousPath) {
        setPendingPhotoDeletions((current) => [...new Set([...current, previousPath])]);
        setPhotoUrls((current) => { const next = { ...current }; delete next[previousPath]; return next; });
      }
      setError("");
    } catch (reason) {
      if (uploadedPath && supabaseClient) {
        try {
          await supabaseClient.storage.from("archer-training-target-photos").remove([uploadedPath]);
        } catch {
          // A failed cleanup may leave an orphaned private object, but must not hide the upload error.
        }
      }
      setError(reason instanceof Error ? reason.message : "Impossible d'ajouter la photo.");
    }
  }

  async function removePhoto(path: string | undefined, targetIndex: number, componentIndex?: number) {
    if (!path) return;
    setPendingPhotoDeletions((current) => [...new Set([...current, path])]);
    setPhotoUrls((current) => {
      const next = { ...current };
      delete next[path];
      return next;
    });
    if (componentIndex === undefined) updateTarget(targetIndex, { photoPath: undefined });
    else updateComponent(targetIndex, componentIndex, { photoPath: undefined });
  }

  function updateTarget(index: number, patch: Partial<TrainingCourseTargetDraft>) {
    setTargets((current) => current.map((target, targetIndex) => targetIndex === index ? { ...target, ...patch } : target));
  }
  function addTarget() {
    const targetType = activeTemplateSnapshot?.configuration.targetTypes?.find((type) => activeTemplateSnapshot.configuration.targetConfigurations?.some((configuration) => configuration.targetTypeId === type.id));
    const targetConfiguration = activeTemplateSnapshot?.configuration.targetConfigurations?.find((item) => item.targetTypeId === targetType?.id);
    setTargets((current) => [...current, { name: "", targetTypeId: targetType?.id, targetConfigurationId: targetConfiguration?.id, kind: "simple", positionCodes: ["A"], arrowsAllowed: "", stopAfterScoringHit: "", scoreAggregation: "", spotCountingEnabled: "", maxSpotsPerComponent: "", components: [], compositeType: "herd" }]);
  }
  async function removeTarget(index: number) {
    const target = targets[index];
    if (target) {
      const paths = [target.photoPath, ...target.components.map((component) => component.photoPath)].filter((value): value is string => Boolean(value));
      if (paths.length) {
        setPendingPhotoDeletions((current) => [...new Set([...current, ...paths])]);
        setPhotoUrls((current) => {
          const next = { ...current };
          paths.forEach((photoPath) => delete next[photoPath]);
          return next;
        });
      }
    }
    setTargets((current) => current.filter((_, targetIndex) => targetIndex !== index));
  }
  function getComponentLimit() {
    const selectedFormat = activeTemplateSnapshot?.configuration.shootingFormats?.find((format) => format.id === selectedFormatId);
    const configuredLimit = selectedFormat?.additionalRules?.maxComponents;
    if (typeof configuredLimit === "number" && Number.isInteger(configuredLimit) && configuredLimit > 0) return configuredLimit;
    if (preset === "animal-round") return 3;
    if (preset === "two-shoot-fftl" || preset === "two-shoot-ffta") return 2;
    return 20;
  }
  function addComponent(index: number) {
    const target = targets[index];
    if (target.components.length >= getComponentLimit()) return;
    updateTarget(index, { components: [...target.components, { name: "", positionCode: target.positionCodes[0] ?? "A", arrowsAllowed: "" }] });
  }
  function updateComponent(targetIndex: number, componentIndex: number, patch: Partial<TrainingCourseTargetDraft["components"][number]>) {
    const components = targets[targetIndex].components.map((component, index) => index === componentIndex ? { ...component, ...patch } : component);
    updateTarget(targetIndex, { components });
  }

  return (
    <form
      className="min-w-0 w-full max-w-full space-y-5 overflow-x-hidden rounded-xl border border-slate-200 bg-white p-3 sm:p-5"
      action={async (formData) => {
        setSaving(true);
        setError("");
        try {
          if (!regulation || !preset) throw new Error("Choisissez un règlement puis un format de tir.");
          if (regulation !== "amical" && !PRESETS.some((item) => item.value === preset && item.regulation === regulation)) throw new Error("Le format choisi ne correspond pas au règlement.");
          const snapshot = buildTrainingCourseSnapshot({
            sessionId,
            sessionDate,
            courseId,
            courseName,
            courseOrder: appendCourse?.courseOrder ?? nextOrder,
            targetMode,
            ...(appendCourse ? { targetStartNumber: appendCourse.targetCount } : {}),
            ...(targetMode === "fixed" ? { targetCount: Number(targetCount) } : {}),
            regulation,
            rulePreset: preset,
            ...(activeTemplateSnapshot ? { rulesetTemplateSnapshot: activeTemplateSnapshot } : {}),
            ...(selectedFormatId ? { shootingFormatId: selectedFormatId } : {}),
            ...(selectedCategoryId ? { scoringCategoryId: selectedCategoryId } : {}),
            targets,
          });
          formData.set("session_id", sessionId);
          formData.set("course_name", courseName);
          formData.set("course_order", String(appendCourse?.courseOrder ?? nextOrder));
          formData.set("configuration_snapshot", JSON.stringify(snapshot));
          formData.set("deleted_photo_paths", JSON.stringify(pendingPhotoDeletions));
          if (appendCourse) {
            formData.set("course_id", appendCourse.id);
            await appendArcherTrainingOpenCourseTargetsAction(formData);
          } else {
            await saveArcherTrainingCourseAction(formData);
          }
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : "Impossible d'enregistrer ce parcours.");
          setSaving(false);
        }
      }}
    >
      <div>
        <h2 className="text-xl font-semibold">{appendCourse ? "Ajouter des cibles au parcours Open" : "Créer un parcours pour cette séance"}</h2>
        <p className="mt-1 text-sm text-slate-600">{appendCourse ? "Les nouvelles cibles sont ajoutées à la suite du parcours existant. Les cibles déjà configurées et les impacts enregistrés sont conservés." : "Chaque enregistrement crée un instantané indépendant. En individuel, vous pouvez créer plusieurs parcours ; en collectif, un parcours commun est partagé par tous les participants."}</p>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <label className="block space-y-1 text-sm font-medium">
        Nom du parcours
        <input required maxLength={160} readOnly={Boolean(appendCourse)} value={courseName} onChange={(event) => setCourseName(event.target.value)} placeholder="Ex. Parcours du matin" className="w-full rounded-lg border border-slate-300 px-3 py-2 read-only:bg-slate-50" />
      </label>
      {!appendCourse ? <section className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
        <label className="block space-y-1 text-sm font-medium">Mode du parcours
          <select value={targetMode} onChange={(event) => setTargetMode(event.target.value as "fixed" | "open")} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
            <option value="fixed">Nombre de cibles défini</option>
            <option value="open">Entraînement libre (Open)</option>
          </select>
        </label>
        {targetMode === "fixed" ? <label className="block space-y-1 text-sm font-medium">Nombre de cibles prévu
          <input type="number" min={1} max={1000} required value={targetCount} onChange={(event) => setTargetCount(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2"/>
        </label> : <p className="self-center text-sm text-slate-600">Le nombre de cibles effectivement tirées sera confirmé à la fin de la séance, comme dans le parcours Open de V1.</p>}
      </section> : <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Parcours Open · {appendCourse?.targetCount} cible(s) déjà configurée(s). Le règlement et le format validés restent inchangés.</p>}
      {!appendCourse ? <section className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
        <label className="block space-y-1 text-sm font-medium">
          Règlement
          <select required value={regulation} onChange={(event) => { setRegulation(event.target.value as TrainingCourseRegulation | ""); setPreset(""); setSelectedTemplateId(""); setSelectedFormatId(""); setRulesValidated(false); }} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
            <option value="">Choisir un règlement…</option>
            <option value="amical">Amical</option>
            <option value="fed-fftl">Fédération Française de Tir Libre (FFTL)</option>
            <option value="fed-ffta">Fédération Française de Tir à l'Arc (FFTA)</option>
          </select>
        </label>
        <label className="block space-y-1 text-sm font-medium">
          Modèle personnel (facultatif)
          <select value={selectedTemplateId} onChange={(event) => {
            const id = event.target.value;
            setSelectedTemplateId(id);
            const template = templates.find((item) => item.id === id);
            if (template) {
              const firstFormat = template.configuration_snapshot.configuration.shootingFormats?.[0];
              setRegulation(template.regulation);
              setSelectedFormatId(firstFormat?.id ?? "");
              setSelectedCategoryId(template.configuration_snapshot.configuration.categories?.[0]?.id ?? "");
              setPreset(template.regulation === "fed-ffta" ? "two-shoot-ffta" : firstFormat?.scoreAggregation === "first_hit" ? "animal-round" : "two-shoot-fftl");
            } else {
              setSelectedFormatId("");
              setSelectedCategoryId("");
              setPreset("");
            }
            setRulesValidated(false);
          }} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
            <option value="">Aucun modèle personnel</option>
            {templates.map((template) => <option key={template.id} value={template.id}>{template.template_name}</option>)}
          </select>
          <span className="block text-xs font-normal text-slate-500">Un modèle personnel remplace le référentiel de départ et sera copié dans le nouvel instantané du parcours.</span>
        </label>
        <label className="block space-y-1 text-sm font-medium">
          Format de tir
          <select required disabled={!regulation} value={activeTemplateSnapshot ? selectedFormatId : preset} onChange={(event) => { if (activeTemplateSnapshot) setSelectedFormatId(event.target.value); else setPreset(event.target.value as TrainingCourseRulePreset | ""); setRulesValidated(false); }} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
            <option value="">Choisir un format…</option>
            {activeTemplateSnapshot ? activeTemplateSnapshot.configuration.shootingFormats?.map((format) => <option key={format.id} value={format.id}>{format.name}</option>) : null}
            {!activeTemplateSnapshot && regulation === "fed-ffta" ? <option value="two-shoot-ffta">Two-shoot FFTA</option> : null}
            {!activeTemplateSnapshot && (regulation === "fed-fftl" || regulation === "amical") ? <option value="animal-round">Animal Round</option> : null}
            {!activeTemplateSnapshot && (regulation === "fed-fftl" || regulation === "amical") ? <option value="two-shoot-fftl">Two-shoot FFTL</option> : null}
            {!activeTemplateSnapshot && regulation === "amical" ? <option value="two-shoot-ffta">Two-shoot FFTA</option> : null}
          </select>
          <span className="block text-xs font-normal text-slate-500">{PRESETS.find((item) => item.value === preset)?.note ?? "Choisissez d'abord le règlement, puis le format de tir."}</span>
        </label>
      </section> : null}
      {activeTemplateSnapshot?.configuration.categories?.length ? (
        <label className="block space-y-1 text-sm font-medium">
          Catégorie de score
          <select value={selectedCategoryId} onChange={(event) => setSelectedCategoryId(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
            {activeTemplateSnapshot.configuration.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        {!appendCourse ? <button type="button" disabled={!regulation || !(activeTemplateSnapshot ? selectedFormatId : preset)} onClick={() => setRulesValidated(true)} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">Valider règle de tir</button> : null}
        {rulesValidated ? <span role="status" className="text-sm font-medium text-emerald-700">Règlement et format validés pour ce parcours.</span> : <span className="text-sm text-slate-500">Validez le règlement et le format avant de composer le parcours.</span>}
      </div>
      {preset && rulesValidated && (
        <section className="space-y-2 rounded-lg border border-slate-200 p-3" aria-label="Zones de score du référentiel">
          <h3 className="font-semibold">Zones de score du référentiel sélectionné</h3>
          <p className="text-xs text-slate-500">Barème de départ figé dans cet instantané. Les points affichés correspondent à la première flèche ; les éventuelles valeurs des flèches suivantes sont indiquées à part.</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {(activeTemplateSnapshot ? activeTemplateSnapshot.configuration.targetZones.map((zone) => ({
              id: zone.id ?? zone.code,
              name: zone.name,
              code: zone.code,
              isSpot: Boolean(zone.isSpot),
              points: activeTemplateSnapshot.configuration.scoringRules.find((rule) => rule.targetZoneId === zone.id && (!activeTemplateSnapshot.configuration.categories?.[0]?.id || rule.categoryId === selectedCategoryId))?.points ?? 0,
              arrowOverrides: (activeTemplateSnapshot.configuration.shootingFormats?.find((format) => format.id === selectedFormatId)?.arrowScoringOverrides ?? []).filter((item) => item.targetZoneId === zone.id),
            })) : getTrainingPresetScoringZones(preset)).map((zone) => (
              <div key={zone.id} className="rounded-md bg-slate-50 p-3 text-sm">
                <div className="flex items-center justify-between gap-2"><strong>{zone.name}</strong><span className="font-semibold tabular-nums">{zone.isSpot ? "Spot" : `${zone.points} pts`}</span></div>
                <span className="text-xs text-slate-500">{zone.code}</span>
                {zone.arrowOverrides.length > 0 && <p className="mt-1 text-xs text-slate-600">{zone.arrowOverrides.map((item) => `Flèche ${item.shotNumber} : ${item.points} pts`).join(" · ")}</p>}
              </div>
            ))}
          </div>
        </section>
      )}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Cibles à {appendCourse ? "ajouter" : "configurer"} · {targets.length} nouvelle(s) cible(s) {targetMode === "fixed" ? `/ ${targetCount} prévues` : "· Open"}</h3>
          <button type="button" onClick={addTarget} disabled={!rulesValidated} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50">Ajouter une cible</button>
        </div>
        {targets.length === 0 && <p className="rounded-lg border border-dashed p-4 text-sm text-slate-500">Ajoutez les cibles de ce parcours. Les numéros seront attribués dans leur ordre.</p>}
        {targets.map((target, index) => (
          <article key={index} className="space-y-3 rounded-lg border border-slate-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-medium">Cible {(appendCourse?.targetCount ?? 0) + index + 1}</h4>
              <button type="button" onClick={() => removeTarget(index)} className="text-sm text-red-700 underline">Supprimer</button>
            </div>
            <label className="block space-y-1 text-sm">Nom ou repère
              <input required value={target.name} onChange={(event) => updateTarget(index, { name: event.target.value })} placeholder="Ex. Sanglier, cible 12…" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            {activeTemplateSnapshot ? (
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block space-y-1 text-sm">Type de cible
                  <select value={target.targetTypeId ?? activeTemplateSnapshot.configuration.targetTypes?.[0]?.id ?? ""} onChange={(event) => updateTarget(index, {
                    targetTypeId: event.target.value,
                    targetConfigurationId: activeTemplateSnapshot.configuration.targetConfigurations?.find((item) => item.targetTypeId === event.target.value)?.id,
                  })} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                    {activeTemplateSnapshot.configuration.targetTypes?.filter((type) => activeTemplateSnapshot.configuration.targetConfigurations?.some((configuration) => configuration.targetTypeId === type.id)).map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
                  </select>
                </label>
                <label className="block space-y-1 text-sm">Configuration de cible
                  <select value={target.targetConfigurationId ?? activeTemplateSnapshot.configuration.targetConfigurations?.find((item) => item.targetTypeId === target.targetTypeId)?.id ?? ""} onChange={(event) => updateTarget(index, { targetConfigurationId: event.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                    {activeTemplateSnapshot.configuration.targetConfigurations?.filter((item) => item.targetTypeId === (target.targetTypeId ?? activeTemplateSnapshot.configuration.targetTypes?.[0]?.id)).map((configuration) => <option key={configuration.id} value={configuration.id}>{configuration.name}</option>)}
                  </select>
                </label>
              </div>
            ) : null}

            <div className="space-y-2 rounded-lg border border-slate-200 p-3">
              <span className="block text-sm font-medium">Photo de la cible (facultative)</span>
              {target.photoPath && photoUrls[target.photoPath] ? <img src={photoUrls[target.photoPath]} alt={"Photo de la cible " + (index + 1)} className="h-32 w-full rounded-lg bg-slate-50 object-contain" /> : null}
              <div className="flex flex-wrap gap-3">
                <label className="cursor-pointer text-sm font-medium text-blue-700 underline">{target.photoPath ? "Remplacer la photo" : "Ajouter une photo"}
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" onChange={(event) => { void uploadPhoto(event.target.files?.[0], index); event.currentTarget.value = ""; }} />
                </label>
                {target.photoPath ? <button type="button" onClick={() => void removePhoto(target.photoPath, index)} className="text-sm text-red-700 underline">Supprimer la photo</button> : null}
              </div>
            </div>
            <label className="block space-y-1 text-sm">Structure
              <select value={target.kind} onChange={(event) => updateTarget(index, { kind: event.target.value as "simple" | "composite", components: event.target.value === "composite" ? (target.components.length ? target.components : [{ name: "", positionCode: target.positionCodes[0] ?? "A", arrowsAllowed: "" }]) : [] })} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="simple">Cible simple</option>
                <option value="composite">Cible composée</option>
              </select>
            </label>
            {target.kind === "composite" ? <label className="block space-y-1 text-sm">Type de cible composée<select value={target.compositeType ?? "herd"} onChange={(event) => updateTarget(index, { compositeType: event.target.value as "herd" | "field" | "hunter" | "other" })} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="herd">Troupeau 3D</option><option value="field">Field</option><option value="hunter">Hunter</option><option value="other">Autre</option></select></label> : null}
            <div className="space-y-3 rounded-lg bg-slate-50 p-3">
              <h5 className="text-sm font-medium">Voies de comptabilisation et comptage</h5>
              <label className="block space-y-1 text-sm">Codes des voies (séparés par des virgules)
                <input value={target.positionCodes.join(", ")} onChange={(event) => updateTarget(index, { positionCodes: event.target.value.split(",").map((code) => code.trim().toUpperCase()).filter(Boolean) })} placeholder="A, B, C" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                <span className="text-xs text-slate-500">Une voie est une unité de comptabilisation, pas un pas de tir.</span>
              </label>
              <label className="block space-y-1 text-sm">Nombre de flèches autorisées sur cette cible (facultatif)
                <input type="number" min={1} max={12} value={target.arrowsAllowed} onChange={(event) => updateTarget(index, { arrowsAllowed: event.target.value === "" ? "" : Number(event.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="block space-y-1 text-sm">Arrêt après une flèche marquante
                <select value={target.stopAfterScoringHit === "" ? "" : target.stopAfterScoringHit ? "yes" : "no"} onChange={(event) => updateTarget(index, { stopAfterScoringHit: event.target.value === "" ? "" : event.target.value === "yes" })} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="">Règle du format de tir</option><option value="yes">Oui</option><option value="no">Non</option>
                </select>
              </label>
              <label className="block space-y-1 text-sm">Comptabilisation du score de la cible
                <select value={target.scoreAggregation} onChange={(event) => updateTarget(index, { scoreAggregation: event.target.value as "" | "sum" | "first_hit" })} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="">Règle du format de tir</option><option value="sum">Additionner les scores</option><option value="first_hit">Première flèche marquante</option>
                </select>
              </label>
              <label className="block space-y-1 text-sm">Comptage des spots
                <select value={target.spotCountingEnabled === "" ? "" : target.spotCountingEnabled ? "yes" : "no"} onChange={(event) => updateTarget(index, { spotCountingEnabled: event.target.value === "" ? "" : event.target.value === "yes" })} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="">Règle du format de tir</option><option value="yes">Compter séparément</option><option value="no">Ne pas compter</option>
                </select>
              </label>
              <label className="block space-y-1 text-sm">Nombre maximal de spots par composant (facultatif)
                <input type="number" min={1} max={12} value={target.maxSpotsPerComponent} onChange={(event) => updateTarget(index, { maxSpotsPerComponent: event.target.value === "" ? "" : Number(event.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
            </div>
            {target.kind === "composite" && (
              <div className="space-y-2 rounded-lg border border-slate-200 p-3">
                <h5 className="text-sm font-medium">Composants physiques et voies associées</h5>
                {target.components.map((component, componentIndex) => (
                  <div key={componentIndex} className="grid gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-2">
                    <label className="block space-y-1 text-sm">Composant {componentIndex + 1}
                      <input required value={component.name} onChange={(event) => updateComponent(index, componentIndex, { name: event.target.value })} placeholder="Ex. Tête, corps…" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                    </label>
                    <label className="block space-y-1 text-sm">Voie de comptabilisation
                      <select value={component.positionCode} onChange={(event) => updateComponent(index, componentIndex, { positionCode: event.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                        {target.positionCodes.map((code) => <option key={code} value={code}>{code}</option>)}
                      </select>
                    </label>

                    <div className="space-y-2 sm:col-span-2">
                      <span className="block text-sm font-medium">Photo du composant (facultative)</span>
                      {component.photoPath && photoUrls[component.photoPath] ? <img src={photoUrls[component.photoPath]} alt={"Photo du composant " + (componentIndex + 1)} className="h-24 w-full rounded-lg bg-white object-contain" /> : null}
                      <div className="flex flex-wrap gap-3">
                        <label className="cursor-pointer text-sm text-blue-700 underline">{component.photoPath ? "Remplacer la photo" : "Ajouter une photo"}
                          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" onChange={(event) => { void uploadPhoto(event.target.files?.[0], index, componentIndex); event.currentTarget.value = ""; }} />
                        </label>
                        {component.photoPath ? <button type="button" onClick={() => void removePhoto(component.photoPath, index, componentIndex)} className="text-sm text-red-700 underline">Supprimer la photo</button> : null}
                      </div>
                    </div>
                    <label className="block space-y-1 text-sm">Flèches autorisées sur ce composant (facultatif)
                      <input type="number" min={1} max={12} value={component.arrowsAllowed} onChange={(event) => updateComponent(index, componentIndex, { arrowsAllowed: event.target.value === "" ? "" : Number(event.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                    </label>
                  </div>
                ))}
                <button type="button" disabled={target.components.length >= getComponentLimit()} onClick={() => addComponent(index)} className="text-sm font-medium text-blue-700 underline disabled:opacity-50">Ajouter un composant ({target.components.length}/{getComponentLimit()})</button>
              </div>
            )}
          </article>
        ))}
      </div>
      <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        Ces trois référentiels sont des configurations de départ destinées à l'entraînement. Ils ne remplacent pas un règlement fédéral officiel, daté et applicable à une compétition.
      </div>
      <button type="submit" disabled={saving || !regulation || !preset || !rulesValidated || !courseName.trim() || targets.length === 0 || (targetMode === "fixed" && (!targetCount || Number(targetCount) < 1 || targets.length > Number(targetCount)))} className="rounded-lg bg-blue-700 px-4 py-2 font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">
        {saving ? "Enregistrement…" : appendCourse ? "Ajouter ces cibles au parcours" : "Enregistrer ce parcours"}
      </button>
    </form>
  );
}
