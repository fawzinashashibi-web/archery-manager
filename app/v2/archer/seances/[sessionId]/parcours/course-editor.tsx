"use client";

import { createUuid } from "@/lib/uuid";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { appendArcherTrainingOpenCourseTargetsAction, saveArcherTrainingCourseAction } from "./actions";
import { buildTrainingCourseSnapshot, type TrainingCourseRegulation, type TrainingCourseRulePreset, type TrainingCourseTargetDraft } from "@/lib/v2/archer/training-course-draft";
import type { ArcherTrainingRuleTemplate } from "@/lib/v2/archer/rule-template-service";
import type { ActivityRulesetSnapshot } from "@/lib/models";

const PRESETS: Array<{ value: TrainingCourseRulePreset; regulation: Exclude<TrainingCourseRegulation, "amical">; label: string; note: string }> = [
  { value: "animal-round", regulation: "fed-fftl", label: "Animal Round", note: "Jusqu'à 3 flèches ; première flèche marquante." },
  { value: "two-shoot-fftl", regulation: "fed-fftl", label: "FFTL 2-shoot", note: "2 flèches, scores additionnés." },
  { value: "two-shoot-ffta", regulation: "fed-ffta", label: "FFTA 2-shoot", note: "2 flèches, barème différencié selon leur rang." },
];

export default function ArcherTrainingCourseEditor({
  sessionId,
  sessionDate,
  nextOrder,
  appendCourse,
  editCourse,
  initialPhotoUrls,
  templates,
  clearDraft = false,
}: {
  sessionId: string;
  sessionDate: string;
  nextOrder: number;
  templates: ArcherTrainingRuleTemplate[];
  initialPhotoUrls?: Record<string, string>;
  clearDraft?: boolean;
  appendCourse?: { id: string; snapshotCourseId: string; courseName: string; courseDescription?: string; courseOrder: number; targetCount: number; regulation: TrainingCourseRegulation; preset: TrainingCourseRulePreset; rulesetTemplateSnapshot?: ActivityRulesetSnapshot; shootingFormatId?: string; scoringCategoryId?: string };
  editCourse?: { id: string; snapshotCourseId: string; courseName: string; courseDescription?: string; courseOrder: number; targetMode: "fixed" | "open"; targetCount?: number; regulation: TrainingCourseRegulation; preset: TrainingCourseRulePreset | ""; rulesetTemplateSnapshot: ActivityRulesetSnapshot; shootingFormatId: string; scoringCategoryId?: string; targets: TrainingCourseTargetDraft[] };
}) {
  const [courseId] = useState(() => editCourse?.snapshotCourseId ?? appendCourse?.snapshotCourseId ?? createUuid());
  const [selectedTemplateId, setSelectedTemplateId] = useState(editCourse ? "__edit__" : appendCourse?.rulesetTemplateSnapshot ? "__append__" : "");
  const selectedTemplate = templates.find((template) => template.id === selectedTemplateId);
  const activeTemplateSnapshot = appendCourse?.rulesetTemplateSnapshot ?? (selectedTemplateId === "__edit__" ? editCourse?.rulesetTemplateSnapshot : selectedTemplate?.configuration_snapshot);
  const [selectedFormatId, setSelectedFormatId] = useState(editCourse?.shootingFormatId ?? appendCourse?.shootingFormatId ?? appendCourse?.rulesetTemplateSnapshot?.configuration.shootingFormats?.[0]?.id ?? "");
  const [selectedCategoryId, setSelectedCategoryId] = useState(editCourse?.scoringCategoryId ?? appendCourse?.scoringCategoryId ?? appendCourse?.rulesetTemplateSnapshot?.configuration.categories?.[0]?.id ?? "");
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>(initialPhotoUrls ?? {});
  const [selectedPhotoNames, setSelectedPhotoNames] = useState<Record<string, string>>({});
  const [pendingPhotoDeletions, setPendingPhotoDeletions] = useState<string[]>([]);
  const [courseName, setCourseName] = useState(editCourse?.courseName ?? appendCourse?.courseName ?? "");
  const [courseDescription, setCourseDescription] = useState(editCourse?.courseDescription ?? appendCourse?.courseDescription ?? "");
  const [regulation, setRegulation] = useState<TrainingCourseRegulation | "">(editCourse?.regulation ?? appendCourse?.regulation ?? "");
  const [preset, setPreset] = useState<TrainingCourseRulePreset | "">(editCourse?.preset ?? appendCourse?.preset ?? "");
  const rulesReady = Boolean(regulation && (activeTemplateSnapshot ? selectedFormatId : preset));
  const [courseStarted, setCourseStarted] = useState(Boolean(appendCourse || editCourse));
  const [targetMode, setTargetMode] = useState<"fixed" | "open">(editCourse?.targetMode ?? "open");
  const [targetCount, setTargetCount] = useState(editCourse?.targetCount ? String(editCourse.targetCount) : "");
  const [targets, setTargets] = useState<TrainingCourseTargetDraft[]>(editCourse?.targets ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [draftReady, setDraftReady] = useState(Boolean(appendCourse || editCourse));
  const draftKey = "archery-manager:training-course-draft:" + sessionId;

  useEffect(() => {
    if (appendCourse || editCourse) return;
    try {
      if (clearDraft) {
        window.localStorage.removeItem(draftKey);
      } else {
        const raw = window.localStorage.getItem(draftKey);
        if (raw) {
          const draft = JSON.parse(raw) as Record<string, unknown>;
          // Restoring a saved browser draft intentionally hydrates several related form states.
          // eslint-disable-next-line react-hooks/set-state-in-effect
          if (typeof draft.courseName === "string") setCourseName(draft.courseName);
          if (typeof draft.courseDescription === "string") setCourseDescription(draft.courseDescription);
          if (draft.regulation === "" || draft.regulation === "amical" || draft.regulation === "fed-fftl" || draft.regulation === "fed-ffta") setRegulation(draft.regulation);
          if (draft.preset === "" || draft.preset === "animal-round" || draft.preset === "two-shoot-fftl" || draft.preset === "two-shoot-ffta") setPreset(draft.preset);
          if (typeof draft.selectedTemplateId === "string") setSelectedTemplateId(draft.selectedTemplateId);
          if (typeof draft.selectedFormatId === "string") setSelectedFormatId(draft.selectedFormatId);
          if (typeof draft.selectedCategoryId === "string") setSelectedCategoryId(draft.selectedCategoryId);
          if (draft.targetMode === "fixed" || draft.targetMode === "open") setTargetMode(draft.targetMode);
          if (typeof draft.targetCount === "string") setTargetCount(draft.targetCount);
          if (typeof draft.courseStarted === "boolean") setCourseStarted(draft.courseStarted);
          if (Array.isArray(draft.targets)) setTargets(draft.targets as TrainingCourseTargetDraft[]);
          if (Array.isArray(draft.pendingPhotoDeletions)) setPendingPhotoDeletions(draft.pendingPhotoDeletions.filter((item): item is string => typeof item === "string"));
          if (draft.selectedPhotoNames && typeof draft.selectedPhotoNames === "object") setSelectedPhotoNames(draft.selectedPhotoNames as Record<string, string>);
        }
      }
    } catch {
      window.localStorage.removeItem(draftKey);
    }
    // Draft hydration is complete; subsequent edits may now be persisted.
    setDraftReady(true);
  }, [appendCourse, editCourse, clearDraft, draftKey]);

  useEffect(() => {
    if (!draftReady || appendCourse || editCourse) return;
    try {
      window.localStorage.setItem(draftKey, JSON.stringify({
        courseName, courseDescription, regulation, preset, selectedTemplateId,
        selectedFormatId, selectedCategoryId, targetMode, targetCount,
        courseStarted, targets,
        pendingPhotoDeletions, selectedPhotoNames,
      }));
    } catch {
      // Report a local-storage write failure from this persistence effect.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError("Le brouillon n’a pas pu être conservé dans ce navigateur (espace de stockage indisponible).");
    }
  }, [draftReady, appendCourse, editCourse, clearDraft, draftKey, courseName, courseDescription, regulation, preset, selectedTemplateId, selectedFormatId, selectedCategoryId, targetMode, targetCount, courseStarted, targets, pendingPhotoDeletions, selectedPhotoNames]);

  useEffect(() => {
    const fixedCountValid = targetMode !== "fixed" || (Boolean(targetCount) && Number(targetCount) >= 1 && targets.length === Number(targetCount));
    const formatValid = Boolean(regulation && (activeTemplateSnapshot ? selectedFormatId : preset));
    // An existing course (including a freshly duplicated one) must always expose
    // the validation action. The save action still performs the full snapshot validation.
    const ready = !appendCourse && !saving && Boolean(courseName.trim()) && formatValid
      && targets.length > 0 && targets.every((target) => target.validated) && fixedCountValid;
    window.dispatchEvent(new CustomEvent("archery-manager:course-draft-update", {
      detail: { name: courseName, targetCount: targets.length, ready },
    }));
  }, [courseName, targets, regulation, activeTemplateSnapshot, selectedFormatId, preset, targetMode, targetCount, saving, appendCourse, editCourse]);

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
      const path = auth.data.user.id + "/" + sessionId + "/" + courseId + "/" + createUuid() + "." + extension;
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
    setTargets((current) => current.map((target, targetIndex) => targetIndex === index
      ? { ...target, ...patch, ...(Object.prototype.hasOwnProperty.call(patch, "validated") ? {} : { validated: false }) }
      : target));
  }
  function moveTargetToRank(index: number, rank: number) {
    setTargets((current) => {
      if (!Number.isInteger(rank) || rank < 1 || rank > current.length || index < 0 || index >= current.length) return current;
      const next = [...current];
      const [target] = next.splice(index, 1);
      next.splice(rank - 1, 0, target);
      return next;
    });
  }
  function validateTarget(index: number) {
    const target = targets[index];
    if (!target) return;
    updateTarget(index, { validated: true });
    setError("");
  }
  function createBlankTarget(previous?: TrainingCourseTargetDraft): TrainingCourseTargetDraft {
    const targetType = activeTemplateSnapshot?.configuration.targetTypes?.find((type) => activeTemplateSnapshot.configuration.targetConfigurations?.some((configuration) => configuration.targetTypeId === type.id));
    const targetConfiguration = activeTemplateSnapshot?.configuration.targetConfigurations?.find((item) => item.targetTypeId === targetType?.id);
    return previous ? {
      name: "", validated: false, category: undefined, distanceYards: undefined,
      targetTypeId: previous.targetTypeId ?? targetType?.id,
      targetConfigurationId: previous.targetConfigurationId ?? targetConfiguration?.id,
      kind: previous.kind, compositeType: previous.compositeType ?? "herd",
      positionCodes: [...previous.positionCodes], arrowsAllowed: "",
      stopAfterScoringHit: "", scoreAggregation: "", spotCountingEnabled: "",
      maxSpotsPerComponent: "",
      components: previous.kind === "composite"
        ? (previous.components.length ? previous.components : [{ name: "", positionCode: previous.positionCodes[0] ?? "A", arrowsAllowed: "" }]).map((component) => ({ name: "", positionCode: component.positionCode, arrowsAllowed: "" }))
        : [],
    } : {
      name: "", validated: false, category: undefined, distanceYards: undefined,
      targetTypeId: targetType?.id, targetConfigurationId: targetConfiguration?.id,
      kind: "simple", positionCodes: ["A"], arrowsAllowed: "", stopAfterScoringHit: "",
      scoreAggregation: "", spotCountingEnabled: "", maxSpotsPerComponent: "",
      components: [], compositeType: "herd",
    };
  }
  function addTarget() {
    setTargets((current) => {
      if (targetMode === "fixed" && current.length >= Number(targetCount)) return current;
      return [...current, createBlankTarget(current[current.length - 1])];
    });
  }
  function startOrUpdateCourse() {
    if (!courseName.trim() || !regulation || (!activeTemplateSnapshot && !preset)) {
      setError("Renseignez le nom, le règlement et le format de tir avant de continuer.");
      return;
    }
    if (targetMode === "fixed") {
      const count = Number(targetCount);
      if (!Number.isInteger(count) || count < 1 || count > 1000) {
        setError("Indiquez un nombre de cibles prévu compris entre 1 et 1 000.");
        return;
      }
      synchronizeFixedTargetCount(targetCount);
    }
    setCourseStarted(true);
    setError("");
  }

  function synchronizeFixedTargetCount(rawCount: string) {
    const count = Number(rawCount);
    if (!Number.isInteger(count) || count < 1 || count > 1000) return;
    if (targets.length > count) {
      const removedTargets = targets.slice(count);
      const removedPaths = removedTargets.flatMap((target) => [target.photoPath, ...target.components.map((component) => component.photoPath)])
        .filter((value): value is string => Boolean(value));
      if (removedPaths.length) {
        setPendingPhotoDeletions((current) => [...new Set([...current, ...removedPaths])]);
        setPhotoUrls((current) => {
          const next = { ...current };
          removedPaths.forEach((photoPath) => delete next[photoPath]);
          return next;
        });
      }
      setTargets((current) => current.slice(0, count));
    } else if (targets.length < count) {
      setTargets((current) => {
        const next = [...current];
        while (next.length < count) next.push(createBlankTarget(next[next.length - 1]));
        return next;
      });
    }
  }
  function moveTarget(index: number, direction: -1 | 1) {
    setTargets((current) => {
      const destination = index + direction;
      if (destination < 0 || destination >= current.length) return current;
      const next = [...current];
      [next[index], next[destination]] = [next[destination], next[index]];
      return next;
    });
  }
  function duplicateTarget(index: number) {
    const target = targets[index];
    if (!target || (targetMode === "fixed" && targets.length >= Number(targetCount))) return;
    const duplicate: TrainingCourseTargetDraft = {
      ...target,
      name: target.name ? target.name + " (copie)" : "",
      validated: false,
      photoPath: undefined,
      components: target.components.map((component) => ({ ...component, photoPath: undefined })),
    };
    setTargets((current) => [...current, duplicate]);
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
    const formatName = selectedFormat?.name?.toLowerCase() ?? "";
    const presetLimit = preset === "animal-round" || formatName.includes("animal round")
      ? 3
      : preset === "two-shoot-fftl" || preset === "two-shoot-ffta" || /two.?shoot|2.?shoot/.test(formatName)
        ? 2
        : 20;
    const configuredLimit = selectedFormat?.additionalRules?.maxComponents;
    return typeof configuredLimit === "number" && Number.isInteger(configuredLimit) && configuredLimit > 0
      ? Math.min(presetLimit, configuredLimit)
      : presetLimit;
  }
  function setComponentCount(index: number, requestedCount: number) {
    const target = targets[index];
    if (!target || !Number.isInteger(requestedCount)) return;
    const count = Math.max(1, Math.min(getComponentLimit(), requestedCount));
    setTargets((current) => current.map((item, targetIndex) => {
      if (targetIndex !== index) return item;
      const components = Array.from({ length: count }, (_, componentIndex) =>
        item.components[componentIndex] ?? { name: "", positionCode: item.positionCodes[0] ?? "A", arrowsAllowed: "" }
      );
      return { ...item, components, validated: false };
    }));
  }
  function addComponent(index: number) {
    const target = targets[index];
    if (target.components.length >= getComponentLimit()) return;
    setComponentCount(index, target.components.length + 1);
  }
  function updateComponent(targetIndex: number, componentIndex: number, patch: Partial<TrainingCourseTargetDraft["components"][number]>) {
    const components = targets[targetIndex].components.map((component, index) => index === componentIndex ? { ...component, ...patch } : component);
    updateTarget(targetIndex, { components });
  }
  function moveComponent(targetIndex: number, componentIndex: number, direction: -1 | 1) {
    const components = [...targets[targetIndex].components];
    const destination = componentIndex + direction;
    if (destination < 0 || destination >= components.length) return;
    [components[componentIndex], components[destination]] = [components[destination], components[componentIndex]];
    updateTarget(targetIndex, { components });
  }
  function removeComponent(targetIndex: number, componentIndex: number) {
    updateTarget(targetIndex, { components: targets[targetIndex].components.filter((_, index) => index !== componentIndex) });
  }

  return (
    <form
      id="training-course-editor-form"
      className="min-w-0 w-full max-w-full space-y-5 overflow-x-hidden rounded-xl border border-slate-200 bg-white p-3 sm:p-5"
      action={async (formData) => {
        setSaving(true);
        setError("");
        try {
          if (!regulation || (!activeTemplateSnapshot && !preset)) throw new Error("Choisissez un règlement puis un format de tir.");
          if (preset && regulation !== "amical" && !PRESETS.some((item) => item.value === preset && item.regulation === regulation)) throw new Error("Le format choisi ne correspond pas au règlement.");
          const snapshot = buildTrainingCourseSnapshot({
            sessionId,
            sessionDate,
            courseId,
            courseName,
            courseDescription,
            courseOrder: editCourse?.courseOrder ?? appendCourse?.courseOrder ?? nextOrder,
            targetMode,
            ...(appendCourse ? { targetStartNumber: appendCourse.targetCount } : {}),
            ...(targetMode === "fixed" ? { targetCount: Number(targetCount) } : {}),
            regulation,
            ...(preset ? { rulePreset: preset } : {}),
            ...(activeTemplateSnapshot ? { rulesetTemplateSnapshot: activeTemplateSnapshot } : {}),
            ...(selectedFormatId ? { shootingFormatId: selectedFormatId } : {}),
            ...(selectedCategoryId ? { scoringCategoryId: selectedCategoryId } : {}),
            targets,
          });
          formData.set("session_id", sessionId);
          formData.set("course_name", courseName);
          formData.set("course_order", String(editCourse?.courseOrder ?? appendCourse?.courseOrder ?? nextOrder));
          formData.set("configuration_snapshot", JSON.stringify(snapshot));
          formData.set("deleted_photo_paths", JSON.stringify(pendingPhotoDeletions));
          if (appendCourse) formData.set("course_id", appendCourse.id);
          if (editCourse) formData.set("edit_course_id", editCourse.id);
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : "Impossible de préparer ce parcours.");
          setSaving(false);
          return;
        }

        // Server actions redirect after a successful save. Keep that redirect outside
        // the local validation catch so Next.js can complete its navigation.
        if (appendCourse) await appendArcherTrainingOpenCourseTargetsAction(formData);
        else await saveArcherTrainingCourseAction(formData);
      }}
    >
      <div>
        <h2 className="text-xl font-semibold">{editCourse ? "Modifier le parcours" : appendCourse ? "Ajouter des cibles au parcours Open" : "Créer un parcours pour cette séance"}</h2>
        <p className="mt-1 text-sm text-slate-600">{editCourse ? "Vous pouvez modifier cette configuration tant qu’aucun impact n’a été enregistré. Les parcours avec des impacts restent protégés." : appendCourse ? "Les nouvelles cibles sont ajoutées à la suite du parcours existant. Les cibles déjà configurées et les impacts enregistrés sont conservés." : "Chaque enregistrement crée un instantané indépendant. En individuel, vous pouvez créer plusieurs parcours ; en collectif, un parcours commun est partagé par tous les participants."}</p>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <label className="block min-w-0 space-y-1 text-sm font-medium">
          Nom du parcours
          <input name="course_name" required maxLength={160} readOnly={Boolean(appendCourse)} value={courseName} onChange={(event) => setCourseName(event.target.value)} placeholder="Ex. Parcours du matin" className="w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2 read-only:bg-slate-50" />
        </label>
        <label className="block min-w-0 space-y-1 text-sm font-medium">
          Description (facultative)
          <textarea maxLength={4000} rows={2} readOnly={Boolean(appendCourse)} value={courseDescription} onChange={(event) => setCourseDescription(event.target.value)} placeholder="Informations sur le parcours" className="w-full min-w-0 resize-y rounded-lg border border-slate-300 px-3 py-2 read-only:bg-slate-50" />
        </label>
      </div>
      {!appendCourse ? <section className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
        <label className="block space-y-1 text-sm font-medium">Mode du parcours
          <select value={targetMode} onChange={(event) => { const mode = event.target.value as "fixed" | "open"; setTargetMode(mode); if (mode === "fixed") synchronizeFixedTargetCount(targetCount); }} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
            <option value="fixed">Nombre de cibles défini</option>
            <option value="open">Nombre de cibles non défini</option>
          </select>
        </label>
        {targetMode === "fixed" ? <label className="block space-y-1 text-sm font-medium">Nombre de cibles prévu
          <input type="number" min={1} max={1000} required value={targetCount} onChange={(event) => { setTargetCount(event.target.value); synchronizeFixedTargetCount(event.target.value); }} className="w-full rounded-lg border border-slate-300 px-3 py-2"/>
        </label> : <p className="self-center text-sm text-slate-600">Le nombre de cibles réellement utilisé sera validé à la fin de l’activité.</p>}
      </section> : <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Parcours Open · {appendCourse?.targetCount} cible(s) déjà configurée(s). Le règlement et le format validés restent inchangés.</p>}
      {!appendCourse ? <section className="grid min-w-0 gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
        <h3 className="font-semibold sm:col-span-2">Règlement et format du parcours</h3>
        <label className="block min-w-0 space-y-1 text-sm font-medium">
          Règlement
          <select required value={regulation} onChange={(event) => { setRegulation(event.target.value as TrainingCourseRegulation | ""); setPreset(""); setSelectedTemplateId(""); setSelectedFormatId(""); setSelectedCategoryId(""); setTargets((current) => current.map((target) => ({ ...target, validated: false }))); }} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
            <option value="">Choisir un règlement…</option>
            <option value="amical">Amical</option>
            <option value="fed-fftl">Fédération Française de Tir Libre (FFTL)</option>
            <option value="fed-ffta">Fédération Française de Tir à l&apos;Arc (FFTA)</option>
          </select>
        </label>
        <label className="block space-y-1 text-sm font-medium">
          Format de tir
          <select required disabled={!regulation} value={activeTemplateSnapshot ? "custom:" + selectedTemplateId : preset} onChange={(event) => {
            const value = event.target.value;
            if (value === "custom:__edit__" && editCourse) {
              setSelectedTemplateId("__edit__");
              setRegulation(editCourse.regulation);
              setSelectedFormatId(editCourse.shootingFormatId);
              setSelectedCategoryId(editCourse.scoringCategoryId ?? "");
              setPreset("");
              setTargets((current) => current.map((target) => ({ ...target, validated: false })));
              return;
            }
            if (value.startsWith("custom:")) {
              const template = templates.find((item) => item.id === value.slice(7));
              if (!template) return;
              const format = template.configuration_snapshot.configuration.shootingFormats?.[0];
              setSelectedTemplateId(template.id);
              setRegulation(template.regulation);
              setSelectedFormatId(format?.id ?? "");
              setSelectedCategoryId(template.configuration_snapshot.configuration.categories?.[0]?.id ?? "");
              setPreset("");
              setTargets((current) => current.map((target) => ({ ...target, validated: false })));
            } else {
              setSelectedTemplateId("");
              setSelectedFormatId("");
              setSelectedCategoryId("");
              setPreset(value as TrainingCourseRulePreset | "");
              setTargets((current) => current.map((target) => ({ ...target, validated: false })));
            }
          }} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
            <option value="">Choisir un format…</option>
            {editCourse ? <option value="custom:__edit__">Configuration enregistrée</option> : null}
            {regulation === "fed-ffta" ? <option value="two-shoot-ffta">FFTA 2-shoot</option> : null}
            {(regulation === "fed-fftl" || regulation === "amical") ? <option value="animal-round">Animal Round</option> : null}
            {(regulation === "fed-fftl" || regulation === "amical") ? <option value="two-shoot-fftl">FFTL 2-shoot</option> : null}
            {regulation === "amical" ? <option value="two-shoot-ffta">FFTA 2-shoot</option> : null}
            {templates.filter((template) => regulation === "amical" && template.regulation === "amical").map((template) => {
              const format = template.configuration_snapshot.configuration.shootingFormats?.[0];
              return format ? <option key={template.id} value={"custom:" + template.id}>Libre / Custom · {template.template_name}</option> : null;
            })}
          </select>
          <span className="block text-xs font-normal text-slate-500">{activeTemplateSnapshot ? "Format Free Format personnel : ses paramètres enregistrés sont repris comme base indépendante." : PRESETS.find((item) => item.value === preset)?.note ?? "Choisissez d'abord le règlement, puis le format de tir."}</span>
        </label>
      </section> : null}
      {!appendCourse ? <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={startOrUpdateCourse} disabled={!courseName.trim() || !regulation || !(activeTemplateSnapshot ? selectedFormatId : preset) || (targetMode === "fixed" && (!targetCount || !Number.isInteger(Number(targetCount)) || Number(targetCount) < 1 || Number(targetCount) > 1000))} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">Ajouter/Modifier le parcours</button>
      </div> : null}
      {!appendCourse && courseStarted ? <p role="status" className="text-sm font-medium text-emerald-700">Configuration prête. Vous pouvez encore la modifier avec « Ajouter/Modifier le parcours ». Définissez les cibles, puis utilisez « Valider le parcours » pour enregistrer définitivement ce parcours.</p> : null}
      {appendCourse || courseStarted ? <>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Cibles · {targets.length} renseignée(s) {targetMode === "fixed" ? `/ ${targetCount} prévues` : "· nombre non défini"}</h3>
          <div className="flex flex-wrap items-end gap-2">
            <button type="button" onClick={addTarget} disabled={!rulesReady || targetMode === "fixed"} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">Ajouter une cible</button>
          </div>
        </div>
        {targets.length === 0 && <p className="rounded-lg border border-dashed p-4 text-sm text-slate-500">{targetMode === "fixed" ? "Les cibles seront créées automatiquement lorsque vous ajouterez ou modifierez le parcours." : "Ajoutez les cibles une par une. Vous pourrez valider le parcours dès que les cibles souhaitées seront renseignées."}</p>}
        {targets.map((target, index) => (
          <article key={index} className="space-y-3 rounded-lg border border-slate-200 p-3">
            <div className="flex min-w-0 items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-2 sm:px-3">
              <h4 className="min-w-0 flex-1 truncate text-sm font-semibold sm:text-base">Cible {(appendCourse?.targetCount ?? 0) + index + 1} - {target.name.trim() || "Sans nom"}</h4>
              <div className="flex shrink-0 flex-nowrap items-center gap-1">
                <button type="button" disabled={targetMode === "fixed" && targets.length >= Number(targetCount)} onClick={() => duplicateTarget(index)} className="whitespace-nowrap rounded border border-slate-300 px-1.5 py-1 text-xs disabled:opacity-40 sm:px-2 sm:text-sm">Dupliquer</button>
                <button type="button" onClick={() => void removeTarget(index)} className="whitespace-nowrap rounded border border-red-200 px-1.5 py-1 text-xs text-red-700 sm:px-2 sm:text-sm">Supprimer</button>
                <button type="button" disabled={index === 0} onClick={() => moveTarget(index, -1)} className="rounded border border-slate-300 px-1.5 py-1 text-xs disabled:opacity-40 sm:px-2 sm:text-sm" aria-label="Monter la cible">↑</button>
                <button type="button" disabled={index === targets.length - 1} onClick={() => moveTarget(index, 1)} className="rounded border border-slate-300 px-1.5 py-1 text-xs disabled:opacity-40 sm:px-2 sm:text-sm" aria-label="Descendre la cible">↓</button>
              </div>
            </div>
            <div className="grid min-w-0 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_100px_minmax(170px,0.7fr)]">
              <label className="block min-w-0 space-y-1 text-sm font-medium">Nom de la cible (facultatif)
                <input value={target.name} onChange={(event) => updateTarget(index, { name: event.target.value })} placeholder="Ex. Sanglier, cible 12…" className="w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="block space-y-1 text-sm font-medium">Rang
                <input type="number" min={(appendCourse?.targetCount ?? 0) + 1} max={(appendCourse?.targetCount ?? 0) + targets.length} value={(appendCourse?.targetCount ?? 0) + index + 1} onChange={(event) => moveTargetToRank(index, Number(event.target.value) - (appendCourse?.targetCount ?? 0))} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="block min-w-0 space-y-1 text-sm font-medium">Structure
                <select value={target.kind} onChange={(event) => updateTarget(index, { kind: event.target.value as "simple" | "composite", components: event.target.value === "composite" ? (target.components.length ? target.components : [{ name: "", positionCode: target.positionCodes[0] ?? "A", arrowsAllowed: "" }]) : [] })} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="simple">Cible simple</option>
                  <option value="composite">Cible composée</option>
                </select>
              </label>
            </div>
            {target.kind === "composite" && (
              <div className="space-y-2 rounded-lg border border-slate-200 p-3">
                <h5 className="text-sm font-semibold">Composants de la cible</h5>
                <label className="block max-w-xs space-y-1 text-sm font-medium">Nombre de composants
                  <input type="number" min={1} max={getComponentLimit()} step={1} required value={target.components.length} onChange={(event) => setComponentCount(index, Number(event.target.value))} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                  <span className="block text-xs font-normal text-slate-600">{target.components.length} composant(s) configuré(s) · maximum autorisé : {getComponentLimit()}.</span>
                </label>
                {target.components.map((component, componentIndex) => (
                  <div key={componentIndex} className="grid items-center gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-[3.5rem_minmax(0,1fr)_minmax(12rem,0.8fr)]">
                    <span className="text-sm font-medium">{(appendCourse?.targetCount ?? 0) + index + 1}.{componentIndex + 1}</span>
                    <label className="min-w-0 space-y-1 text-sm">Nom du composant (facultatif)
                      <input value={component.name} onChange={(event) => updateComponent(index, componentIndex, { name: event.target.value })} placeholder="Nom du composant" className="w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2" />
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      {component.photoPath && photoUrls[component.photoPath] ? <img src={photoUrls[component.photoPath]} alt={"Photo du composant " + (componentIndex + 1)} className="h-12 w-12 rounded object-cover" /> : null}
                      <label className="inline-flex cursor-pointer items-center rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400">Photo
                        <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" capture="environment" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) setSelectedPhotoNames((current) => ({ ...current, ["component-" + index + "-" + componentIndex]: file.name })); void uploadPhoto(file, index, componentIndex); event.currentTarget.value = ""; }} />
                      </label>
                      {selectedPhotoNames["component-" + index + "-" + componentIndex] ? <span className="max-w-32 truncate text-xs text-slate-600">{selectedPhotoNames["component-" + index + "-" + componentIndex]}</span> : null}
                      {component.photoPath ? <button type="button" onClick={() => void removePhoto(component.photoPath, index, componentIndex)} className="text-xs text-red-700 underline">Retirer</button> : null}
                      <div className="flex gap-1">
                        <button type="button" disabled={componentIndex === 0} onClick={() => moveComponent(index, componentIndex, -1)} className="rounded border border-slate-300 px-2 py-1 text-xs disabled:opacity-40" aria-label="Monter le composant">↑</button>
                        <button type="button" disabled={componentIndex === target.components.length - 1} onClick={() => moveComponent(index, componentIndex, 1)} className="rounded border border-slate-300 px-2 py-1 text-xs disabled:opacity-40" aria-label="Descendre le composant">↓</button>
                        <button type="button" disabled={target.components.length <= 1} onClick={() => removeComponent(index, componentIndex)} className="rounded border border-red-200 px-2 py-1 text-xs text-red-700 disabled:opacity-40">×</button>
                      </div>
                    </div>
                  </div>
                ))}
                <button type="button" disabled={target.components.length >= getComponentLimit()} onClick={() => addComponent(index)} className="text-sm font-medium text-blue-700 underline disabled:opacity-50">Ajouter un composant ({target.components.length}/{getComponentLimit()})</button>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-sm">Groupe (facultatif)
                <select value={target.category ?? ""} onChange={(event) => updateTarget(index, { category: event.target.value || undefined })} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="">Aucun groupe</option>
                  <option value="Groupe I">Groupe I</option>
                  <option value="Groupe II">Groupe II</option>
                  <option value="Groupe III">Groupe III</option>
                  <option value="Groupe IV">Groupe IV</option>
                </select>
              </label>
              <label className="block space-y-1 text-sm">Distance en yards (facultative)
                <input type="number" min="0.01" step="any" value={target.distanceYards ?? ""} onChange={(event) => updateTarget(index, { distanceYards: event.target.value ? Number(event.target.value) : undefined })} placeholder="Ex. 30" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                {target.distanceYards !== undefined && Number.isFinite(target.distanceYards) && target.distanceYards > 0
                  ? <span className="block text-xs font-normal text-slate-600">Soit {(target.distanceYards * 0.9144).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} mètre(s).</span>
                  : null}
              </label>
            </div>
            <div className="space-y-2 rounded-lg border border-slate-200 p-3">
              <span className="block text-sm font-medium">Photo de la cible (facultative)</span>
              {target.photoPath && photoUrls[target.photoPath] ? <img src={photoUrls[target.photoPath]} alt={"Photo de la cible " + (index + 1)} className="h-32 w-full rounded-lg bg-slate-50 object-contain" /> : null}
              <div className="flex flex-wrap gap-3">
                <label className="inline-flex cursor-pointer items-center rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-sm hover:bg-amber-400 focus-within:outline-none focus-within:ring-2 focus-within:ring-amber-600 focus-within:ring-offset-2">Parcourir
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) setSelectedPhotoNames((current) => ({ ...current, ["target-" + index]: file.name })); void uploadPhoto(file, index); event.currentTarget.value = ""; }} />
                </label>
                {selectedPhotoNames["target-" + index] ? <span className="text-xs text-slate-600">{selectedPhotoNames["target-" + index]}</span> : null}
                {target.photoPath ? <button type="button" onClick={() => void removePhoto(target.photoPath, index)} className="text-sm text-red-700 underline">Supprimer la photo</button> : null}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => validateTarget(index)} disabled={Boolean(target.validated)} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{target.validated ? "Cible validée" : "Valider la cible"}</button>
              {target.validated ? <span className="text-xs font-medium text-emerald-700" role="status">Cette cible est prête.</span> : <span className="text-xs text-slate-500">Validez cette cible après avoir terminé ses informations et sa photo.</span>}
            </div>
          </article>
        ))}
      </div>
      <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        Les règles et le barème sont figés dans le parcours enregistré. Ils ne remplacent pas un règlement fédéral officiel, daté et applicable à une compétition.
      </div>
      {appendCourse ? (
        <button type="submit" disabled={saving || !regulation || (!activeTemplateSnapshot && !preset) || targets.length === 0 || targets.some((target) => !target.validated)} className="rounded-lg bg-blue-700 px-4 py-2 font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">
          {saving ? "Enregistrement…" : "Ajouter ces cibles au parcours"}
        </button>
      ) : (
        <button type="submit" disabled={saving || !rulesReady || !courseName.trim() || targets.length === 0 || targets.some((target) => !target.validated) || (targetMode === "fixed" && (!targetCount || targets.length !== Number(targetCount)))} className="rounded-lg bg-blue-700 px-4 py-2 font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">
          {saving ? "Enregistrement…" : "Valider le parcours"}
        </button>
      )}
      </> : null}
    </form>
  );
}
