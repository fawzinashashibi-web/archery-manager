"use client";

import { Suspense, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { Activity, ActivityCourse, ActivityTarget, ActivityTargetComponent } from "@/lib/models";
import { getActivity } from "@/lib/data/activity-service";
import { associateRulesetWithCourse, createActivityCourse, deleteActivityCourse, deleteActivityTarget, duplicateCourse, ensureCourseDataReady, getActivityCourseData, reorderActivityCourses, reorderActivityTargets, saveActivityTarget, saveActivityTargetWithComponents, saveTargetComponent, updateActivityCourse, validateActivityCourseTargets, validateOpenTrainingTargetCount } from "@/lib/data/course-service";
import { getRulesetData } from "@/lib/data/ruleset-service";
import { createMediaObjectUrl, importImageFile } from "@/lib/data/media-service";
import type { ActivityCourseData } from "@/lib/data/course-service";
import type { RulesetData } from "@/lib/data/ruleset-service";
import { federations } from "@/lib/data/references";
import { filterShootingFormatsForRegulation } from "@/lib/data/shooting-configuration";

const emptyCourseData: ActivityCourseData = { courses: [], targets: [], components: [], positions: [], componentPositions: [], shootingConfigurations: [], snapshots: [], rulesetSnapshots: [] };
const emptyRules: RulesetData = { rulesets: [], categories: [], equipmentRules: [], scoringRules: [], shootingFormats: [], targetTypes: [], targetConfigurations: [], targetZones: [] };
/**
 * Génère un identifiant compatible avec les navigateurs mobiles en HTTP local.
 */
function createCompatibleId(): string {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === "function") return cryptoApi.randomUUID();
  if (typeof cryptoApi?.getRandomValues !== "function") {
    throw new Error("Ce navigateur ne permet pas de générer un identifiant sécurisé. Ouvrez l'application dans un navigateur à jour.");
  }
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

const newId = () => createCompatibleId();
const stamp = () => new Date().toISOString();

function Button({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} className={`rounded-lg px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${props.className ?? "border border-slate-300 bg-white hover:bg-slate-50"}`}>{children}</button>;
}
function Input(props: React.InputHTMLAttributes<HTMLInputElement>) { return <input {...props} className={`w-full rounded-lg border border-slate-300 px-3 py-2 ${props.className ?? ""}`} />; }
function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) { return <select {...props} className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2 ${props.className ?? ""}`} />; }

function ActivityCoursesContent() {
  const { id: activityId } = useParams<{ id: string }>();
  const [activity, setActivity] = useState<Activity | null>(null);
  const [data, setData] = useState<ActivityCourseData>(emptyCourseData);
  const [references, setReferences] = useState<RulesetData>(emptyRules);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [courseName, setCourseName] = useState("");
  const [courseDescription, setCourseDescription] = useState("");
  const [courseTargetCount, setCourseTargetCount] = useState("");
  const [courseTargetMode, setCourseTargetMode] = useState<"fixed" | "open">("fixed");
  const [openFinalTargetCount, setOpenFinalTargetCount] = useState("");
  const [courseEdit, setCourseEdit] = useState<ActivityCourse | null>(null);
  const [targetEdit, setTargetEdit] = useState<ActivityTarget | null>(null);
  const [targetKind, setTargetKind] = useState<"simple" | "composite">("simple");
  const [targetName, setTargetName] = useState("");
  const [targetInsertAt, setTargetInsertAt] = useState("");
  const [targetCategory, setTargetCategory] = useState("");
  const [targetDistanceYards, setTargetDistanceYards] = useState("");
  const [targetImageAssetId, setTargetImageAssetId] = useState("");
  const [compositeComponentCount, setCompositeComponentCount] = useState("2");
  const [compositeComponentNames, setCompositeComponentNames] = useState<string[]>(["", ""]);

  const [courseFederationId, setCourseFederationId] = useState("");
  const [courseRulesetId, setCourseRulesetId] = useState("");
  const [courseCategoryId, setCourseCategoryId] = useState("");
  const [courseFormatId, setCourseFormatId] = useState("");
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});

  async function reload(keepCourse = selectedCourseId) {
    const [found, next, ruleData] = await Promise.all([getActivity(activityId), getActivityCourseData(activityId), getRulesetData()]);
    setActivity(found ?? null); setData(next); setReferences(ruleData);
    const chosen = next.courses.some((course) => course.id === keepCourse) ? keepCourse : next.courses[0]?.id ?? "";
    setSelectedCourseId(chosen);
    const course = next.courses.find((item) => item.id === chosen);
    const savedRuleset = ruleData.rulesets.find((item) => item.id === course?.rulesetId);
    setCourseFederationId(course?.regulationType === "friendly" ? "amical" : savedRuleset ? savedRuleset.federationId ?? "amical" : "");
    setCourseRulesetId(course?.rulesetId ?? ""); setCourseCategoryId(course?.scoringCategoryId ?? ""); setCourseFormatId(course?.shootingFormatId ?? "");
    setOpenFinalTargetCount(course?.targetMode === "open" ? String(course.validatedTargetCount ?? (next.targets.filter((target) => target.courseId === course.id).length || "")) : "");
  }
  useEffect(() => {
    let active = true;
    void ensureCourseDataReady().then(() => Promise.all([getActivity(activityId), getActivityCourseData(activityId), getRulesetData()])).then(([found, next, ruleData]) => {
      if (!active) return;
      setActivity(found ?? null); setData(next); setReferences(ruleData); setSelectedCourseId(next.courses[0]?.id ?? "");
      const initialRuleset = ruleData.rulesets.find((item) => item.id === next.courses[0]?.rulesetId);
      setCourseFederationId(next.courses[0]?.regulationType === "friendly" ? "amical" : initialRuleset ? initialRuleset.federationId ?? "amical" : "");
      setCourseRulesetId(next.courses[0]?.rulesetId ?? ""); setCourseCategoryId(next.courses[0]?.scoringCategoryId ?? ""); setCourseFormatId(next.courses[0]?.shootingFormatId ?? "");
      }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Chargement impossible."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [activityId]);
  useEffect(() => {
    let active = true;
    const revokers: Array<() => void> = [];
    const assetIds = new Set<string>();
    data.targets.forEach((target) => {
      if (target.imageAssetId) assetIds.add(target.imageAssetId);
      const imageAssetId = references.targetConfigurations.find((item) => item.id === target.targetConfigurationId)?.imageAssetId;
      if (imageAssetId) assetIds.add(imageAssetId);
    });
    data.components.forEach((component) => {
      if (component.imageAssetId) assetIds.add(component.imageAssetId);
      const imageAssetId = references.targetConfigurations.find((item) => item.id === component.targetConfigurationId)?.imageAssetId;
      if (imageAssetId) assetIds.add(imageAssetId);
    });

    void Promise.all([...assetIds].map(async (assetId) => {
      const result = await createMediaObjectUrl(assetId);
      if (!result) return [assetId, ""] as const;
      if (active) revokers.push(result.revoke);
      else result.revoke();
      return [assetId, result.url] as const;
    })).then((rows) => {
      if (active) setMediaUrls(Object.fromEntries(rows.filter(([, url]) => Boolean(url))));
    });

    return () => {
      active = false;
      revokers.forEach((revoke) => revoke());
    };
  }, [data.targets, data.components, references.targetConfigurations]);

  const course = data.courses.find((item) => item.id === selectedCourseId) ?? null;
  const targets = useMemo(() => course ? data.targets.filter((item) => item.courseId === course.id).sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true })) : [], [data.targets, course]);
  const selectedRuleset = references.rulesets.find((item) => item.id === courseRulesetId);
  const activeCategories = references.categories.filter((item) => item.rulesetId === courseRulesetId && item.isActive);
  const activeRulesets = references.rulesets.filter((item) => item.status === "active" || item.id === course?.rulesetId);
  const availableFormats = filterShootingFormatsForRegulation(
    references.shootingFormats,
    references.rulesets,
    courseFederationId,
    course?.shootingFormatId,
    course?.rulesetId,
  );
  const selectedFormat = references.shootingFormats.find((item) => item.id === courseFormatId);

  async function run(action: () => Promise<unknown>, success: string, keep = selectedCourseId) {
    setSaving(true); setError(""); setNotice("");
    try { const result = await action(); await reload(typeof result === "string" ? result : keep); setNotice(success); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "L'opération a échoué."); }
    finally { setSaving(false); }
  }
  function validateOpenCount() {
    if (!course || !openFinalTargetCount) return;
    void run(() => validateOpenTrainingTargetCount(course.id, Number(openFinalTargetCount)), "Nombre final commun de cibles validé.", course.id);
  }

  function createCourse(event: FormEvent) {
    event.preventDefault();
    void run(async () => { const created = await createActivityCourse({ activityId, name: courseName, description: courseDescription || undefined, targetCount: courseTargetMode === "fixed" && courseTargetCount ? Number(courseTargetCount) : undefined, targetMode: courseTargetMode }); setCourseName(""); setCourseDescription(""); setCourseTargetCount(""); setCourseTargetMode("fixed"); setTargetEdit(null); setTargetName(""); setCompositeComponentCount("2"); setCompositeComponentNames(["", ""]); return created.id; }, "Parcours créé.");
  }
  function saveCourse(event: FormEvent) {
    event.preventDefault(); if (!courseEdit) return;
    void run(() => updateActivityCourse(courseEdit.id, { name: courseEdit.name, description: courseEdit.description, targetCount: courseEdit.targetCount, targetMode: courseEdit.targetMode ?? "fixed" }), "Parcours enregistré.", courseEdit.id).then(() => setCourseEdit(null));
  }
  function submitTarget(event: FormEvent) {
    event.preventDefault();
    if (!course || !targetName.trim()) return;
    if (!targetEdit && course.targetMode !== "open" && course.targetCount !== undefined && targets.length >= course.targetCount) {
      setError(`Le parcours contient déjà les ${course.targetCount} cibles prévues.`);
      return;
    }
    const insertRank = Math.max(1, Math.min(targets.length + 1, Number(targetInsertAt) || targets.length + 1));
    const nextNumber = targetEdit?.number ?? String(insertRank);
    const selectedCategoryId = course.scoringCategoryId ?? courseCategoryId;
    const requiredCategoryIds = selectedCategoryId ? [selectedCategoryId] : activeCategories.map((item) => item.id);
    const defaultTargetTypeId = references.targetTypes.find((item) =>
      item.isActive && (!item.rulesetId || item.rulesetId === course.rulesetId) &&
      requiredCategoryIds.length > 0 &&
      requiredCategoryIds.every((categoryId) => references.scoringRules.some((rule) =>
        rule.rulesetId === course.rulesetId && rule.categoryId === categoryId && rule.targetTypeId === item.id
      )),
    )?.id;
    if (!defaultTargetTypeId) { setError("Aucun type de cible ne possède de barème dans toutes les catégories concernées. Choisissez une catégorie de calcul dans le parcours ou vérifiez le règlement."); return; }
    const value: ActivityTarget = {
      id: targetEdit?.id ?? newId(), activityId, courseId: course.id, number: nextNumber,
      name: targetName.trim(),
      imageAssetId: targetImageAssetId || targetEdit?.imageAssetId,
      category: (targetCategory || undefined) as ActivityTarget["category"],
      distanceYards: targetDistanceYards.trim() ? Number(targetDistanceYards) : undefined,
      createdAt: targetEdit?.createdAt ?? stamp(), updatedAt: stamp(),
      ...(targetKind === "simple" ? { kind: "simple" as const, targetTypeId: defaultTargetTypeId } : { kind: "composite" as const, compositeType: "other" as const }),
    };
    void run(async () => {
      if (value.kind === "composite") {
        const count = Math.max(1, Math.min(20, Number(compositeComponentCount) || 1));
        const existing = targetEdit ? data.components.filter((item) => item.activityTargetId === targetEdit.id).sort((a, b) => a.order - b.order) : [];
        const components: ActivityTargetComponent[] = Array.from({ length: count }, (_, index) => {
          const previous = existing[index];
          return {
            ...(previous ?? {}),
            id: previous?.id ?? newId(), activityTargetId: value.id, order: index + 1,
            targetTypeId: previous?.targetTypeId ?? defaultTargetTypeId,
            name: compositeComponentNames[index]?.trim() ?? "",
            createdAt: previous?.createdAt ?? stamp(), updatedAt: stamp(),
          };
        });
        if (components.some((item) => !item.name)) throw new Error("Donnez un nom à chaque composant de la cible.");
        await saveActivityTargetWithComponents(value as Extract<ActivityTarget, { kind: "composite" }>, components, targetEdit ? undefined : insertRank);
      } else {
        await saveActivityTarget(value, targetEdit ? undefined : insertRank);
      }
    }, targetEdit ? "Cible modifiée." : "Cible ajoutée.").then(() => { setTargetEdit(null); setTargetName(""); setTargetInsertAt(""); setTargetCategory(""); setTargetDistanceYards(""); setTargetImageAssetId(""); setCompositeComponentCount("2"); setCompositeComponentNames(["", ""]); });
  }
  function startTargetEdit(target: ActivityTarget) {
    setTargetEdit(target); setTargetName(target.name ?? ""); setTargetKind(target.kind);
    setTargetInsertAt(target.number); setTargetCategory(target.category ?? "");
    setTargetDistanceYards(target.distanceYards === undefined ? "" : String(target.distanceYards));
    setTargetImageAssetId(target.imageAssetId ?? "");
    const existingComponents = data.components.filter((item) => item.activityTargetId === target.id).sort((a, b) => a.order - b.order);
    setCompositeComponentCount(String(existingComponents.length || 1));
    setCompositeComponentNames(existingComponents.map((item) => item.name ?? ""));
  }
  async function uploadTargetPhoto(file: File | undefined) {
    if (!file) return;
    try {
      const asset = await importImageFile(file);
      setTargetImageAssetId(asset.id);
      setNotice("Photo de la cible chargée. Enregistrez la cible pour la conserver.");
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible d’ajouter la photo de la cible.");
    }
  }
  async function uploadComponentPhoto(file: File | undefined, component: ActivityTargetComponent) {
    if (!file) return;
    try {
      const asset = await importImageFile(file);
      await run(() => saveTargetComponent({ ...component, imageAssetId: asset.id, updatedAt: stamp() }), "Photo ajoutée au composant.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible d'ajouter la photo.");
    }
  }
  function moveTarget(targetId: string, delta: -1 | 1) {
    const index = targets.findIndex((item) => item.id === targetId); const next = index + delta;
    if (index < 0 || next < 0 || next >= targets.length || !course) return;
    const ordered = targets.map((item) => item.id); [ordered[index], ordered[next]] = [ordered[next], ordered[index]];
    void run(() => reorderActivityTargets(course.id, ordered), "Ordre des cibles mis à jour.");
  }
  function openCourseEdit(item: ActivityCourse) {
    setSelectedCourseId(item.id);
    setCourseEdit({ ...item });
    const ruleset = references.rulesets.find((entry) => entry.id === item.rulesetId);
    setCourseFederationId(item.regulationType === "friendly" ? "amical" : ruleset ? ruleset.federationId ?? "amical" : "");
    setCourseRulesetId(item.rulesetId ?? "");
    setCourseCategoryId(item.scoringCategoryId ?? "");
    setCourseFormatId(item.shootingFormatId ?? "");
    setTargetEdit(null);
    setTargetName("");
    setError("");
  }

  async function duplicateAndEdit(item: ActivityCourse) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const created = await duplicateCourse(item.id);
      await reload(created.id);
      openCourseEdit(created);
      setNotice("Parcours dupliqué. Vous pouvez maintenant le renommer et modifier sa configuration.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "La duplication du parcours a échoué.");
    } finally {
      setSaving(false);
    }
  }

  function removeCourse(item: ActivityCourse) {
    if (window.confirm(`Supprimer « ${item.name} » ? Les feuilles de marque déjà créées conserveront leurs informations.`)) void run(() => deleteActivityCourse(item.id), "Parcours supprimé.", "");
  }

  if (loading) return <main className="mx-auto max-w-6xl p-6"><p>Chargement des parcours…</p></main>;
  if (!activity) return <main className="mx-auto max-w-6xl space-y-3 p-6"><p>Activité introuvable.</p><Link className="text-blue-700 underline" href="/activites">Retour aux activités</Link></main>;
  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6 text-slate-900">
      <header><Link href={`/activites/${activityId}`} className="text-sm text-blue-700 underline">← Retour à l’activité</Link><h1 className="mt-3 text-3xl font-bold">Parcours et cibles</h1><p className="text-slate-600">{activity.title}</p></header>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}{notice && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
      <section className="grid gap-5 lg:grid-cols-[19rem_1fr]">
        <aside className="space-y-4 rounded-xl border bg-white p-4">
          <h2 className="text-lg font-semibold">Parcours ({data.courses.length})</h2>
          {activity.type === "collective_training" && data.courses.length > 0 ? <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900">Un entraînement collectif utilise un seul parcours commun. Modifiez le parcours existant pour adapter ses cibles.</p> : <form onSubmit={createCourse} className="space-y-2"><Input required placeholder="Nom du parcours" value={courseName} onChange={(e) => setCourseName(e.target.value)} /><Input placeholder="Description" value={courseDescription} onChange={(e) => setCourseDescription(e.target.value)} /><Select aria-label="Mode du parcours" value={courseTargetMode} onChange={(e) => setCourseTargetMode(e.target.value as "fixed" | "open")}><option value="fixed">Nombre de cibles défini</option><option value="open">Entraînement libre</option></Select>{courseTargetMode === "fixed" && <Input required type="number" min="1" placeholder="Nombre de cibles" value={courseTargetCount} onChange={(e) => setCourseTargetCount(e.target.value)} />}<Button disabled={saving} className="w-full bg-blue-700 text-white">Ajouter un parcours</Button></form>}
          <ol className="space-y-2">{data.courses.map((item, index) => <li key={item.id} className={`rounded-lg border p-3 ${item.id === selectedCourseId ? "border-blue-500 bg-blue-50" : ""}`}><button type="button" className="w-full text-left font-semibold" onClick={() => { setSelectedCourseId(item.id); setTargetEdit(null); setTargetName(""); setCompositeComponentCount("2"); setCompositeComponentNames(["", ""]); setError(""); setOpenFinalTargetCount(item.targetMode === "open" ? String(item.validatedTargetCount ?? (data.targets.filter((target) => target.courseId === item.id).length || "")) : ""); const ruleset = references.rulesets.find((entry) => entry.id === item.rulesetId); setCourseFederationId(item.regulationType === "friendly" ? "amical" : ruleset ? ruleset.federationId ?? "amical" : ""); setCourseRulesetId(item.rulesetId ?? ""); setCourseCategoryId(item.scoringCategoryId ?? ""); setCourseFormatId(item.shootingFormatId ?? ""); }}>{item.order}. {item.name}</button><p className="text-xs text-slate-600">{data.targets.filter((target) => target.courseId === item.id).length} cible(s) · {item.targetMode === "open" ? "entraînement libre" : "nombre défini"}</p><div className="mt-2 flex flex-wrap gap-1"><Button type="button" disabled={index === 0 || saving} aria-label="Monter le parcours" onClick={() => void run(() => reorderActivityCourses(activityId, data.courses.map((row) => row.id).filter((id) => id !== item.id).slice(0, index).concat(item.id, data.courses.map((row) => row.id).filter((id) => id !== item.id).slice(index))), "Ordre mis à jour.")}>↑</Button><Button type="button" disabled={index === data.courses.length - 1 || saving} aria-label="Descendre le parcours" onClick={() => { const ids = data.courses.map((row) => row.id); [ids[index], ids[index + 1]] = [ids[index + 1], ids[index]]; void run(() => reorderActivityCourses(activityId, ids), "Ordre mis à jour."); }}>↓</Button><Button type="button" onClick={() => openCourseEdit(item)}>Modifier</Button><Button type="button" disabled={activity.type === "collective_training" || saving} onClick={() => duplicateAndEdit(item)}>Dupliquer</Button><Button type="button" className="text-red-700" onClick={() => removeCourse(item)}>Supprimer</Button></div></li>)}</ol>
        </aside>

        {!course ? <div className="rounded-xl border border-dashed p-8 text-slate-600">Créez ou sélectionnez un parcours pour configurer ses cibles.</div> : <div className="space-y-5">
          {courseEdit?.id === course.id && <form onSubmit={saveCourse} className="grid gap-2 rounded-xl border bg-white p-4 sm:grid-cols-3"><Input required aria-label="Nom du parcours" value={courseEdit.name} onChange={(e) => setCourseEdit({ ...courseEdit, name: e.target.value })} /><Input aria-label="Description du parcours" value={courseEdit.description ?? ""} onChange={(e) => setCourseEdit({ ...courseEdit, description: e.target.value || undefined })} /><Select aria-label="Mode du parcours" value={courseEdit.targetMode ?? "fixed"} onChange={(e) => setCourseEdit({ ...courseEdit, targetMode: e.target.value as "fixed" | "open", targetCount: e.target.value === "open" ? undefined : courseEdit.targetCount, validatedTargetCount: undefined, targetCountValidatedAt: undefined })}><option value="fixed">Nombre de cibles défini</option><option value="open">Entraînement libre</option></Select>{(courseEdit.targetMode ?? "fixed") === "fixed" && <Input required aria-label="Nombre de cibles" type="number" min="1" value={courseEdit.targetCount ?? ""} onChange={(e) => setCourseEdit({ ...courseEdit, targetCount: e.target.value ? Number(e.target.value) : undefined })} />}<Button type="submit" className="bg-blue-700 text-white">Enregistrer</Button><Button type="button" onClick={() => setCourseEdit(null)}>Annuler</Button></form>}
          {course && activity?.type === "collective_training" && course.targetMode === "open" && <section className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-5"><h2 className="text-lg font-semibold">Nombre final de cibles — Open collectif</h2><p className="text-sm text-slate-700">Le parcours est partagé : le marqueur confirme une seule fois le nombre final commun de cibles pour toutes les feuilles. Cette validation est nécessaire pour clôturer l’entraînement. Si un archer quitte le peloton plus tôt, son nombre individuel peut être validé depuis sa feuille de marque.</p><div className="flex flex-wrap items-end gap-3"><label className="block space-y-1 text-sm font-medium">Nombre de cibles effectivement tirées<Input type="number" min="1" max={targets.length || undefined} value={openFinalTargetCount} onChange={(event) => setOpenFinalTargetCount(event.target.value)} disabled={saving || activity.status === "completed" || activity.status === "cancelled" || targets.length === 0} /><span className="text-xs font-normal text-slate-600">{targets.length} cible(s) actuellement ajoutée(s) au parcours partagé.</span></label><Button type="button" disabled={saving || activity.status === "completed" || activity.status === "cancelled" || !openFinalTargetCount || targets.length === 0 || Number(openFinalTargetCount) > targets.length} onClick={validateOpenCount}>Valider le nombre commun</Button></div>{course.targetCountValidatedAt && <p className="text-sm font-semibold text-emerald-800">Nombre commun validé : {course.validatedTargetCount} cible(s).</p>}</section>}
          <section className="space-y-3 rounded-xl border bg-white p-5"><h2 className="text-xl font-semibold">Règlement et format du parcours</h2><div className="grid gap-3 md:grid-cols-2"><label className="space-y-1 text-sm font-medium">Règlement<Select value={courseFederationId} onChange={(e) => { setCourseFederationId(e.target.value); setCourseRulesetId(""); setCourseCategoryId(""); setCourseFormatId(""); }}><option value="">Choisir une fédération ou Amical</option>{federations.filter((item) => item.isActive).map((item) => <option key={item.id} value={item.id}>{item.abbreviation ?? item.name}</option>)}<option value="amical">Amical</option></Select></label><label className="space-y-1 text-sm font-medium">Format de tir<Select value={courseFormatId} onChange={(e) => { const formatId = e.target.value; const format = references.shootingFormats.find((item) => item.id === formatId); const rulesetId = format?.rulesetId ?? ""; setCourseFormatId(formatId); setCourseRulesetId(rulesetId); setCourseCategoryId(""); }} disabled={!courseFederationId}><option value="">Choisir un format de tir</option>{availableFormats.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label></div><label className="mt-3 block max-w-md space-y-1 text-sm font-medium">Catégorie de calcul (facultative)<Select value={courseCategoryId} onChange={(e) => setCourseCategoryId(e.target.value)} disabled={!courseRulesetId}><option value="">Aucune — barème commun à toutes les catégories</option>{activeCategories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select><span className="block text-xs font-normal text-slate-600">À renseigner uniquement si les points diffèrent selon la catégorie. Sans sélection, le calcul vérifie que le barème est identique pour toutes les catégories.</span></label>{selectedFormat?.description && <p className="text-xs text-slate-600">{selectedFormat.description}</p>}<div className="flex flex-wrap items-center gap-3"><Button disabled={saving || !courseRulesetId || !courseFormatId} className="bg-blue-700 text-white" onClick={() => void run(() => associateRulesetWithCourse(course.id, courseRulesetId, courseCategoryId || undefined, courseFormatId, courseFederationId === "amical" ? "friendly" : "federation"), "Règle de tir validée.")}>Valider règle de tir</Button></div>{course.rulesetId && !selectedRuleset && <p className="text-sm text-amber-800">Le règlement associé n’est pas disponible. L’instantané historique reste conservé.</p>}</section>

          <section className="space-y-4 rounded-xl border bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-xl font-semibold">Cibles · {course.name}</h2><p className="text-sm text-slate-600">{course.targetMode === "open" ? `${targets.length} cible(s) créée(s) à ce jour.` : `${targets.length} / ${course.targetCount ?? 0} cible(s) renseignée(s).`} Les numéros sont attribués automatiquement.</p></div></div>
            {targetEdit || (course.targetMode !== "open" && targets.length < (course.targetCount ?? Number.POSITIVE_INFINITY)) ? (
              <form onSubmit={submitTarget} className="space-y-3 rounded-lg bg-slate-50 p-3"><div className="grid gap-2 md:grid-cols-2"><Input required aria-label="Nom ou identifiant de la cible" placeholder="Nom ou identifiant (ex. Lynx grimpant)" value={targetName} onChange={(e) => setTargetName(e.target.value)} /><Select value={targetKind} disabled={Boolean(targetEdit)} onChange={(e) => { const kind = e.target.value as "simple" | "composite"; setTargetKind(kind); if (kind === "composite" && compositeComponentNames.length === 0) setCompositeComponentNames(["", ""]); }}><option value="simple">Cible simple</option><option value="composite">Cible composée</option></Select>{!targetEdit && <label className="space-y-1 text-sm font-medium">Insérer au rang<Input type="number" min="1" max={targets.length + 1} value={targetInsertAt} placeholder={String(targets.length + 1)} onChange={(e) => setTargetInsertAt(e.target.value)} /></label>}<label className="space-y-1 text-sm font-medium">Catégorie (facultative)<Select value={targetCategory} onChange={(e) => setTargetCategory(e.target.value)}><option value="">Aucune catégorie</option><option value="Groupe I">Groupe I</option><option value="Groupe II">Groupe II</option><option value="Groupe III">Groupe III</option><option value="Groupe IV">Groupe IV</option></Select></label><label className="space-y-1 text-sm font-medium">Distance en yards (facultative)<Input type="number" min="0.01" step="any" placeholder="Ex. 30" value={targetDistanceYards} onChange={(e) => setTargetDistanceYards(e.target.value)} />{targetDistanceYards && Number(targetDistanceYards) > 0 && <span className="text-xs text-slate-500">Soit {(Number(targetDistanceYards) * 0.9144).toFixed(2)} m</span>}</label><div className="space-y-2"><p className="text-sm font-medium">Photo de la cible</p><label className="inline-flex cursor-pointer items-center rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-sm hover:bg-amber-400 focus-within:outline-none focus-within:ring-2 focus-within:ring-amber-600 focus-within:ring-offset-2">Parcourir<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" onChange={(event) => void uploadTargetPhoto(event.target.files?.[0])} /></label>{targetImageAssetId && <span className="block text-xs text-green-700">Photo sélectionnée</span>}</div>{targetKind === "composite" && <Input required type="number" min="1" max="20" aria-label="Nombre de composants" placeholder="Nombre de composants" value={compositeComponentCount} onChange={(e) => { const count = Math.max(1, Math.min(20, Number(e.target.value) || 1)); setCompositeComponentCount(e.target.value); setCompositeComponentNames((names) => Array.from({ length: count }, (_, index) => names[index] ?? "")); }} />}</div>{targetKind === "composite" && <div className="grid gap-2 sm:grid-cols-2">{Array.from({ length: Math.max(1, Math.min(20, Number(compositeComponentCount) || 1)) }, (_, index) => <label key={index} className="space-y-1 text-sm font-medium">Nom du composant {index + 1}<Input required aria-label={`Nom du composant ${index + 1}`} placeholder={index === 0 ? "Ex. Tête" : "Ex. Corps"} value={compositeComponentNames[index] ?? ""} onChange={(e) => setCompositeComponentNames((names) => names.map((name, itemIndex) => itemIndex === index ? e.target.value : name))} /></label>)}</div>}<div className="flex flex-wrap gap-2"><Button disabled={saving} className="bg-blue-700 text-white">{targetEdit ? "Enregistrer la cible" : "Ajouter la cible"}</Button>{targetEdit && <Button type="button" onClick={() => { setTargetEdit(null); setTargetName(""); setTargetInsertAt(""); setTargetCategory(""); setTargetDistanceYards(""); setTargetImageAssetId(""); setCompositeComponentNames(["", ""]); setCompositeComponentCount("2"); }}>Annuler</Button>}</div></form>
            ) : course.targetMode === "open" ? (
              <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900">En entraînement libre, les cibles sont créées depuis la feuille de marque au moment du passage à la cible suivante.</p>
            ) : (
              <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{targets.length > (course.targetCount ?? 0) ? `Le parcours contient ${targets.length - (course.targetCount ?? 0)} cible(s) de trop. Supprimez les cibles excédentaires avant de le valider.` : `Les ${course.targetCount} cibles prévues ont toutes été renseignées.`}</p>
            )}
            {course.targetMode !== "open" && course.targetCount !== undefined && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                <div className="text-sm">
                  {course.targetsValidatedAt
                    ? <p className="font-medium text-green-800">Parcours validé le {new Date(course.targetsValidatedAt).toLocaleString("fr-FR")}.</p>
                    : <p className="text-slate-700">{targets.length === course.targetCount ? "Toutes les cibles sont renseignées. Vous pouvez valider le parcours." : targets.length > course.targetCount ? `Il y a ${targets.length - course.targetCount} cible(s) de trop pour ce parcours.` : `Il reste ${course.targetCount - targets.length} cible(s) à renseigner avant validation.`}</p>}
                </div>
                <Button type="button" disabled={saving || targets.length !== course.targetCount || !course.rulesetSnapshotId || Boolean(course.targetsValidatedAt)} className="bg-blue-700 text-white" onClick={() => void run(() => validateActivityCourseTargets(course.id), "Parcours validé. Il est prêt à être utilisé.")}>Valider le parcours</Button>
              </div>
            )}
            <div className="space-y-4">{targets.map((target, targetIndex) => {
              const components = data.components.filter((item) => item.activityTargetId === target.id).sort((a, b) => a.order - b.order);
              return <article key={target.id} className="space-y-4 rounded-xl border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1"><h3 className="text-lg font-semibold">Cible {target.number} · {target.name || "Sans nom"}</h3><p className="text-sm text-slate-600">{target.kind === "simple" ? "Cible simple" : `Cible composée · ${components.length} composant(s)`}{target.category ? ` · ${target.category}` : ""}{target.distanceYards ? ` · ${target.distanceYards} yd (${(target.distanceYards * 0.9144).toFixed(2)} m)` : ""}</p>{mediaUrls[target.imageAssetId ?? ""] && <img src={mediaUrls[target.imageAssetId!]} alt={`Photo de la cible ${target.number}`} className="mt-2 h-28 max-w-full rounded-lg object-contain" />}</div>
                  <div className="flex flex-wrap gap-1"><Button type="button" disabled={targetIndex === 0 || saving} onClick={() => moveTarget(target.id, -1)} aria-label="Monter la cible">↑</Button><Button type="button" disabled={targetIndex === targets.length - 1 || saving} onClick={() => moveTarget(target.id, 1)} aria-label="Descendre la cible">↓</Button><Button type="button" onClick={() => startTargetEdit(target)}>Modifier</Button><Button type="button" className="text-red-700" onClick={() => { if (window.confirm(`Supprimer la cible ${target.number} ?`)) void run(() => deleteActivityTarget(target.id), "Cible supprimée."); }}>Supprimer</Button></div>
                </div>
                {target.kind === "composite" && <div className="space-y-2 rounded-lg bg-slate-50 p-3"><h4 className="font-medium">Composants de la cible</h4><ol className="space-y-1">{components.map((component) => <li key={component.id} className="flex items-center gap-2 rounded border bg-white p-2 text-sm"><span className="font-medium">{component.order}.</span><span className="flex-1">{component.name || `Composant ${component.order}`}</span>{mediaUrls[component.imageAssetId ?? ""] && <img src={mediaUrls[component.imageAssetId!]} alt="" className="h-10 w-10 rounded object-cover" />}<label className="inline-flex cursor-pointer items-center rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400">Parcourir<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" onChange={(event) => void uploadComponentPhoto(event.target.files?.[0], component)} /></label></li>)}</ol></div>}
                
            </article>; })}</div>
          </section>
        </div>}
      </section>
      <p className="text-xs text-slate-500">Les numéros de cible sont attribués automatiquement. Chaque composant d’une cible composée constitue une unité de comptabilisation distincte. Les feuilles de marque déjà créées conservent leurs données.</p>
    </main>
  );
}

export default function ActivityCoursesPage() {
  return <Suspense fallback={<main className="mx-auto max-w-6xl p-6">Chargement des paramètres de route…</main>}><ActivityCoursesContent /></Suspense>;
}
