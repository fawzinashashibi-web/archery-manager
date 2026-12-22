"use client";

import { Suspense, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { Activity, ActivityCourse, ActivityTarget, ActivityTargetComponent, ActivityTargetShootingConfiguration } from "@/lib/models";
import { getActivity } from "@/lib/data/activity-service";
import { associateRulesetWithCourse, createActivityCourse, deleteActivityCourse, deleteTargetShootingConfiguration, duplicateCourse, ensureCourseDataReady, getActivityCourseData, reorderActivityCourses, reorderActivityTargets, saveActivityTarget, saveTargetShootingConfiguration, updateActivityCourse } from "@/lib/data/course-service";
import { getRulesetData } from "@/lib/data/ruleset-service";
import { createMediaObjectUrl } from "@/lib/data/media-service";
import type { ActivityCourseData } from "@/lib/data/course-service";
import type { RulesetData } from "@/lib/data/ruleset-service";

const emptyCourseData: ActivityCourseData = { courses: [], targets: [], components: [], positions: [], componentPositions: [], shootingConfigurations: [], snapshots: [], rulesetSnapshots: [] };
const emptyRules: RulesetData = { rulesets: [], categories: [], equipmentRules: [], scoringRules: [], shootingFormats: [], targetTypes: [], targetConfigurations: [], targetZones: [] };
const newId = () => crypto.randomUUID();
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
  const [courseEdit, setCourseEdit] = useState<ActivityCourse | null>(null);
  const [targetEdit, setTargetEdit] = useState<ActivityTarget | null>(null);
  const [targetKind, setTargetKind] = useState<"simple" | "composite">("simple");
  const [targetName, setTargetName] = useState("");
  const [compositeComponentCount, setCompositeComponentCount] = useState("2");
  const [targetTypeId, setTargetTypeId] = useState("");

  const [shootingFormatId, setShootingFormatId] = useState("");
  const [shootingArrows, setShootingArrows] = useState("");
  const [shootingEditId, setShootingEditId] = useState("");
  const [shootingStopAfterHit, setShootingStopAfterHit] = useState("");
  const [shootingAggregation, setShootingAggregation] = useState("");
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
    setCourseRulesetId(course?.rulesetId ?? ""); setCourseCategoryId(course?.scoringCategoryId ?? ""); setCourseFormatId(course?.shootingFormatId ?? ""); setShootingFormatId(course?.shootingFormatId ?? "");
    setTargetTypeId(ruleData.targetTypes.find((item) => item.isActive)?.id ?? "");
  }
  useEffect(() => {
    let active = true;
    void ensureCourseDataReady().then(() => Promise.all([getActivity(activityId), getActivityCourseData(activityId), getRulesetData()])).then(([found, next, ruleData]) => {
      if (!active) return;
      setActivity(found ?? null); setData(next); setReferences(ruleData); setSelectedCourseId(next.courses[0]?.id ?? "");
      setCourseRulesetId(next.courses[0]?.rulesetId ?? ""); setCourseCategoryId(next.courses[0]?.scoringCategoryId ?? ""); setCourseFormatId(next.courses[0]?.shootingFormatId ?? ""); setShootingFormatId(next.courses[0]?.shootingFormatId ?? "");
      setTargetTypeId(ruleData.targetTypes.find((item) => item.isActive)?.id ?? "");
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Chargement impossible."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [activityId]);
  useEffect(() => {
    let active = true;
    const revokers: Array<() => void> = [];
    const assetIds = new Set<string>();
    data.targets.forEach((target) => {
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
  const applicableFormats = references.shootingFormats.filter((item) => item.rulesetId === courseRulesetId && item.isActive);

  async function run(action: () => Promise<unknown>, success: string, keep = selectedCourseId) {
    setSaving(true); setError(""); setNotice("");
    try { await action(); await reload(keep); setNotice(success); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "L'opération a échoué."); }
    finally { setSaving(false); }
  }
  function createCourse(event: FormEvent) {
    event.preventDefault();
    void run(async () => { const created = await createActivityCourse({ activityId, name: courseName, description: courseDescription || undefined, targetCount: courseTargetMode === "fixed" && courseTargetCount ? Number(courseTargetCount) : undefined, targetMode: courseTargetMode }); setCourseName(""); setCourseDescription(""); setCourseTargetCount(""); setCourseTargetMode("fixed"); setSelectedCourseId(created.id); }, "Parcours créé.", selectedCourseId);
  }
  function saveCourse(event: FormEvent) {
    event.preventDefault(); if (!courseEdit) return;
    void run(() => updateActivityCourse(courseEdit.id, { name: courseEdit.name, description: courseEdit.description, targetCount: courseEdit.targetCount, targetMode: courseEdit.targetMode ?? "fixed" }), "Parcours enregistré.", courseEdit.id).then(() => setCourseEdit(null));
  }
  function submitTarget(event: FormEvent) {
    event.preventDefault();
    if (!course || !targetName.trim()) return;
    const nextNumber = targetEdit?.number ?? String(targets.reduce((maximum, item) => Math.max(maximum, Number(item.number) || 0), 0) + 1);
    const defaultTargetTypeId = targetTypeId || references.targetTypes.find((item) => item.isActive)?.id;
    if (!defaultTargetTypeId) { setError("Aucun type de référence n'est disponible pour appliquer le barème de ce règlement."); return; }
    const value: ActivityTarget = {
      id: targetEdit?.id ?? newId(), activityId, courseId: course.id, number: nextNumber,
      name: targetName.trim(), createdAt: targetEdit?.createdAt ?? stamp(), updatedAt: stamp(),
      ...(targetKind === "simple" ? { kind: "simple" as const, targetTypeId: defaultTargetTypeId } : { kind: "composite" as const, compositeType: "other" as const }),
    };
    void run(async () => {
      await saveActivityTarget(value);
      if (targetKind === "composite" && !targetEdit) {
        const count = Math.max(1, Math.min(20, Number(compositeComponentCount) || 1));
        for (let index = 1; index <= count; index += 1) await saveTargetComponent({
          id: newId(), activityTargetId: value.id, order: index, targetTypeId: defaultTargetTypeId,
          name: `Composant ${index}`, createdAt: stamp(), updatedAt: stamp(),
        });
      }
    }, targetEdit ? "Cible modifiée." : "Cible ajoutée.").then(() => { setTargetEdit(null); setTargetName(""); setCompositeComponentCount("2"); });
  }
  function startTargetEdit(target: ActivityTarget) {
    setTargetEdit(target); setTargetName(target.name ?? ""); setTargetKind(target.kind);
    setCompositeComponentCount(String(data.components.filter((item) => item.activityTargetId === target.id).length || 1));
  }
  function addShootingConfiguration(event: FormEvent, target: ActivityTarget) {
    event.preventDefault(); if (!shootingFormatId) return;
    const previous = data.shootingConfigurations.find((item) => item.id === shootingEditId);
    const value: ActivityTargetShootingConfiguration = { id: previous?.id ?? newId(), activityTargetId: target.id, shootingFormatId, arrowsAllowed: shootingArrows ? Number(shootingArrows) : undefined, stopAfterScoringHit: activity?.type === "collective_training" || shootingStopAfterHit === "" ? undefined : shootingStopAfterHit === "true", scoreAggregation: activity?.type === "collective_training" || !shootingAggregation ? undefined : shootingAggregation as ActivityTargetShootingConfiguration["scoreAggregation"], createdAt: previous?.createdAt ?? stamp(), updatedAt: stamp() };
    void run(() => saveTargetShootingConfiguration(value), previous ? "Adaptation de tir modifiée." : "Configuration de tir enregistrée.").then(() => { setShootingArrows(""); setShootingStopAfterHit(""); setShootingAggregation(""); setShootingEditId(""); });
  }
  function moveTarget(targetId: string, delta: -1 | 1) {
    const index = targets.findIndex((item) => item.id === targetId); const next = index + delta;
    if (index < 0 || next < 0 || next >= targets.length || !course) return;
    const ordered = targets.map((item) => item.id); [ordered[index], ordered[next]] = [ordered[next], ordered[index]];
    void run(() => reorderActivityTargets(course.id, ordered), "Ordre des cibles mis à jour.");
  }
  function removeCourse(item: ActivityCourse) {
    if (window.confirm(`Supprimer « ${item.name} » et sa configuration active ? Les snapshots historiques seront conservés.`)) void run(() => deleteActivityCourse(item.id), "Parcours supprimé.", "");
  }
  function editTargetConfigSelection(value: string) { setTargetConfigurationId(value); }

  if (loading) return <main className="mx-auto max-w-6xl p-6"><p>Chargement des parcours…</p></main>;
  if (!activity) return <main className="mx-auto max-w-6xl space-y-3 p-6"><p>Activité introuvable.</p><Link className="text-blue-700 underline" href="/activites">Retour aux activités</Link></main>;
  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6 text-slate-900">
      <header><Link href={`/activites/${activityId}`} className="text-sm text-blue-700 underline">← Retour à l’activité</Link><h1 className="mt-3 text-3xl font-bold">Parcours, cibles et configuration de tir</h1><p className="text-slate-600">{activity.title} · modifications enregistrées dans IndexedDB hors connexion</p></header>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}{notice && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
      <section className="grid gap-5 lg:grid-cols-[19rem_1fr]">
        <aside className="space-y-4 rounded-xl border bg-white p-4">
          <h2 className="text-lg font-semibold">Parcours ({data.courses.length})</h2>
          {activity.type === "collective_training" && data.courses.length > 0 ? <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900">Un entraînement collectif utilise un seul parcours commun. Modifiez le parcours existant pour adapter ses cibles.</p> : <form onSubmit={createCourse} className="space-y-2"><Input required placeholder="Nom du parcours" value={courseName} onChange={(e) => setCourseName(e.target.value)} /><Input placeholder="Description" value={courseDescription} onChange={(e) => setCourseDescription(e.target.value)} /><Select aria-label="Mode du parcours" value={courseTargetMode} onChange={(e) => setCourseTargetMode(e.target.value as "fixed" | "open")}><option value="fixed">Nombre de cibles défini</option><option value="open">Open · nombre évolutif</option></Select>{courseTargetMode === "fixed" && <Input type="number" min="1" placeholder="Nombre de cibles prévu" value={courseTargetCount} onChange={(e) => setCourseTargetCount(e.target.value)} />}<Button disabled={saving} className="w-full bg-blue-700 text-white">Ajouter un parcours</Button></form>}
          <ol className="space-y-2">{data.courses.map((item, index) => <li key={item.id} className={`rounded-lg border p-3 ${item.id === selectedCourseId ? "border-blue-500 bg-blue-50" : ""}`}><button type="button" className="w-full text-left font-semibold" onClick={() => { setSelectedCourseId(item.id); setCourseRulesetId(item.rulesetId ?? ""); setCourseCategoryId(item.scoringCategoryId ?? ""); setCourseFormatId(item.shootingFormatId ?? ""); setShootingFormatId(item.shootingFormatId ?? ""); }}>{item.order}. {item.name}</button><p className="text-xs text-slate-600">{data.targets.filter((target) => target.courseId === item.id).length} cible(s) · {item.targetMode === "open" ? "Open" : "nombre défini"} · snapshot {item.configurationSnapshotId ? "capturé" : "manquant"}</p><div className="mt-2 flex flex-wrap gap-1"><Button type="button" disabled={index === 0 || saving} aria-label="Monter le parcours" onClick={() => void run(() => reorderActivityCourses(activityId, data.courses.map((row) => row.id).filter((id) => id !== item.id).slice(0, index).concat(item.id, data.courses.map((row) => row.id).filter((id) => id !== item.id).slice(index))), "Ordre mis à jour.")}>↑</Button><Button type="button" disabled={index === data.courses.length - 1 || saving} aria-label="Descendre le parcours" onClick={() => { const ids = data.courses.map((row) => row.id); [ids[index], ids[index + 1]] = [ids[index + 1], ids[index]]; void run(() => reorderActivityCourses(activityId, ids), "Ordre mis à jour."); }}>↓</Button><Button type="button" onClick={() => setCourseEdit(item)}>Modifier</Button><Button type="button" disabled={activity.type === "collective_training"} onClick={() => void run(() => duplicateCourse(item.id), "Parcours dupliqué.")}>Dupliquer</Button><Button type="button" className="text-red-700" onClick={() => removeCourse(item)}>Supprimer</Button></div></li>)}</ol>
        </aside>

        {!course ? <div className="rounded-xl border border-dashed p-8 text-slate-600">Créez ou sélectionnez un parcours pour configurer ses cibles.</div> : <div className="space-y-5">
          {courseEdit?.id === course.id && <form onSubmit={saveCourse} className="grid gap-2 rounded-xl border bg-white p-4 sm:grid-cols-3"><Input required aria-label="Nom du parcours" value={courseEdit.name} onChange={(e) => setCourseEdit({ ...courseEdit, name: e.target.value })} /><Input aria-label="Description du parcours" value={courseEdit.description ?? ""} onChange={(e) => setCourseEdit({ ...courseEdit, description: e.target.value || undefined })} /><Select aria-label="Mode du parcours" value={courseEdit.targetMode ?? "fixed"} onChange={(e) => setCourseEdit({ ...courseEdit, targetMode: e.target.value as "fixed" | "open", targetCount: e.target.value === "open" ? undefined : courseEdit.targetCount, validatedTargetCount: undefined, targetCountValidatedAt: undefined })}><option value="fixed">Nombre de cibles défini</option><option value="open">Open · nombre évolutif</option></Select>{(courseEdit.targetMode ?? "fixed") === "fixed" && <Input aria-label="Nombre indicatif de cibles" type="number" min="1" value={courseEdit.targetCount ?? ""} onChange={(e) => setCourseEdit({ ...courseEdit, targetCount: e.target.value ? Number(e.target.value) : undefined })} />}<Button type="submit" className="bg-blue-700 text-white">Enregistrer</Button><Button type="button" onClick={() => setCourseEdit(null)}>Annuler</Button></form>}
          <section className="space-y-3 rounded-xl border bg-white p-5"><h2 className="text-xl font-semibold">Règlement et format du parcours</h2><p className="text-sm text-slate-600">Pour un entraînement, un règlement personnalisé sans fédération peut être utilisé si aucun règlement fédéral ne s&apos;applique.</p><div className="grid gap-3 md:grid-cols-2"><label className="space-y-1 text-sm font-medium">Règlement<Select value={courseRulesetId} onChange={(e) => { const nextRulesetId = e.target.value; setCourseRulesetId(nextRulesetId); setCourseCategoryId(references.categories.find((item) => item.rulesetId === nextRulesetId && item.isActive)?.id ?? ""); setCourseFormatId(""); }}><option value="">Choisir un règlement</option>{references.rulesets.filter((item) => item.status === "active" || item.id === course.rulesetId).map((item) => <option key={item.id} value={item.id}>{item.name} — v{item.version}</option>)}</Select></label><label className="space-y-1 text-sm font-medium">Format de tir<Select value={courseFormatId} onChange={(e) => setCourseFormatId(e.target.value)}><option value="">Choisir un format de tir</option>{applicableFormats.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label></div>{applicableFormats.find((item) => item.id === courseFormatId)?.description && <p className="text-xs text-slate-600">{applicableFormats.find((item) => item.id === courseFormatId)?.description}</p>}<div className="flex flex-wrap items-center gap-3"><Button disabled={saving || !courseRulesetId || !courseFormatId || !courseCategoryId} className="bg-blue-700 text-white" onClick={() => void run(() => associateRulesetWithCourse(course.id, courseRulesetId, courseCategoryId || activeCategories[0]?.id, courseFormatId), "Règle de tir validée.")}>Valider règle de tir</Button></div>{course.rulesetId && !selectedRuleset && <p className="text-sm text-amber-800">Le règlement associé n’est pas disponible. L’instantané historique reste conservé.</p>}</section>

          <section className="space-y-4 rounded-xl border bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-xl font-semibold">Cibles · {course.name}</h2><p className="text-sm text-slate-600">Numéro unique par parcours. Une cible composée contient des composants indépendants.</p>{course.targetMode === "open" && <p className="mt-1 text-sm font-medium">{targets.length} cible(s) ajoutée(s) au parcours partagé. {course.targetCountValidatedAt ? `Nombre final validé : ${course.validatedTargetCount ?? targets.length}.` : "Nombre final non encore validé."}</p>}</div><div className="flex flex-wrap items-center gap-2">{course.targetMode === "open" && course.targetCountValidatedAt && <span className="text-sm font-medium text-emerald-700">Nombre final validé : {course.validatedTargetCount ?? targets.length}</span>}<Button type="button" disabled={saving} onClick={() => void run(() => deleteUnreferencedMediaAssets(componentImageAssetId ? [componentImageAssetId] : []), "Médias non référencés supprimés.")}>Nettoyer les photos orphelines</Button></div></div>
            <form onSubmit={submitTarget} className="grid gap-2 rounded-lg bg-slate-50 p-3 md:grid-cols-[minmax(0,1fr)_12rem_10rem_auto]"><Input required aria-label="Nom ou identifiant de la cible" placeholder="Nom ou identifiant (ex. Lynx grimpant)" value={targetName} onChange={(e) => setTargetName(e.target.value)} /><Select value={targetKind} onChange={(e) => setTargetKind(e.target.value as "simple" | "composite")}><option value="simple">Cible simple</option><option value="composite">Cible composée</option></Select>{targetKind === "composite" && <Input required type="number" min="1" max="20" aria-label="Nombre de composants" placeholder="Nombre de composants" value={compositeComponentCount} onChange={(e) => setCompositeComponentCount(e.target.value)} />}<Button disabled={saving} className="bg-blue-700 text-white">{targetEdit ? "Enregistrer la cible" : "Ajouter la cible"}</Button>{targetEdit && <Button type="button" onClick={() => { setTargetEdit(null); setTargetName(""); }}>Annuler</Button>}</form>
            <div className="space-y-4">{targets.map((target, targetIndex) => {
              const components = data.components.filter((item) => item.activityTargetId === target.id).sort((a, b) => a.order - b.order);
              const targetConfigs = data.shootingConfigurations.filter((item) => item.activityTargetId === target.id);
              return <article key={target.id} className="space-y-4 rounded-xl border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><h3 className="text-lg font-semibold">Cible {target.number} · {target.name || "Sans nom"}</h3><p className="text-sm text-slate-600">{target.kind === "simple" ? "Cible simple" : `Cible composée · ${components.length} composant(s)`}</p></div>
                  <div className="flex flex-wrap gap-1"><Button type="button" disabled={targetIndex === 0 || saving} onClick={() => moveTarget(target.id, -1)} aria-label="Monter la cible">↑</Button><Button type="button" disabled={targetIndex === targets.length - 1 || saving} onClick={() => moveTarget(target.id, 1)} aria-label="Descendre la cible">↓</Button><Button type="button" onClick={() => startTargetEdit(target)}>Modifier</Button><Button type="button" className="text-red-700" onClick={() => { if (window.confirm(`Supprimer la cible ${target.number} ?`)) void run(() => deleteActivityTarget(target.id), "Cible supprimée."); }}>Supprimer</Button></div>
                </div>
                {target.kind === "composite" && <div className="space-y-2 rounded-lg bg-slate-50 p-3"><h4 className="font-medium">Composants de la cible</h4><ol className="space-y-1">{components.map((component) => <li key={component.id} className="flex items-center gap-2 rounded border bg-white p-2 text-sm"><span className="font-medium">{component.order}.</span><span>{component.name || `Composant ${component.order}`}</span>{mediaUrls[component.imageAssetId ?? ""] && <img src={mediaUrls[component.imageAssetId!]} alt="" className="h-10 w-10 rounded object-cover" />}</li>)}</ol></div>}
                <div className="space-y-2 rounded-lg border p-3"><h4 className="font-medium">Formats et adaptation de tir</h4>{activity.type === "collective_training" && <p className="text-xs text-slate-600">Le format est commun à toutes les cibles du parcours collectif. Les adaptations ci-dessous ne changent que les paramètres propres à chaque cible.</p>}{activity.type === "collective_training" && !course.shootingFormatId && <p className="text-sm text-amber-800">Associez d&apos;abord un format unique au parcours collectif.</p>}<form onSubmit={(event) => addShootingConfiguration(event, target)} className="grid gap-2 md:grid-cols-2"><Select required value={shootingFormatId} onChange={(e) => setShootingFormatId(e.target.value)}><option value="">Format de tir</option>{references.shootingFormats.filter((format) => format.isActive && (!course.rulesetId || format.rulesetId === course.rulesetId) && (activity.type !== "collective_training" || format.id === course.shootingFormatId)).map((format) => <option key={format.id} value={format.id}>{format.name}</option>)}</Select>{references.shootingFormats.find((format) => format.id === shootingFormatId)?.description && <p className="text-xs text-slate-600 md:col-span-2">{references.shootingFormats.find((format) => format.id === shootingFormatId)?.description}</p>}<Input type="number" min="1" placeholder="Flèches par unité (adaptation)" value={shootingArrows} onChange={(e) => setShootingArrows(e.target.value)} />{activity.type !== "collective_training" && <><Select aria-label="Arrêt après un impact marquant" value={shootingStopAfterHit} onChange={(e) => setShootingStopAfterHit(e.target.value)}><option value="">Règle du format</option><option value="true">Arrêter</option><option value="false">Continuer</option></Select><Select aria-label="Agrégation des points" value={shootingAggregation} onChange={(e) => setShootingAggregation(e.target.value)}><option value="">Agrégation du format</option><option value="sum">Somme</option><option value="first_hit">Première flèche touchée</option></Select></>}<Button disabled={saving || !shootingFormatId || (activity.type === "collective_training" && !course.shootingFormatId)} className="bg-blue-700 text-white">{shootingEditId ? "Enregistrer adaptation" : "Ajouter adaptation"}</Button></form>{targetConfigs.map((configuration) => <div key={configuration.id} className="flex justify-between text-sm"><span>{references.shootingFormats.find((format) => format.id === configuration.shootingFormatId)?.name} · {configuration.arrowsAllowed ?? "règle du format"} flèche(s) {configuration.stopAfterScoringHit === undefined ? "· arrêt du format" : configuration.stopAfterScoringHit ? "· arrêt sur impact" : "· pas d’arrêt sur impact"}{configuration.scoreAggregation ? ` · ${configuration.scoreAggregation === "first_hit" ? "première flèche touchée" : "somme"}` : ""}</span><div className="flex gap-2"><Button type="button" onClick={() => { setShootingEditId(configuration.id); setShootingFormatId(configuration.shootingFormatId); setShootingArrows(configuration.arrowsAllowed?.toString() ?? ""); setShootingStopAfterHit(configuration.stopAfterScoringHit === undefined ? "" : String(configuration.stopAfterScoringHit)); setShootingAggregation(configuration.scoreAggregation ? (configuration.scoreAggregation === "first_hit" ? "first_hit" : "sum") : ""); }}>Modifier</Button><Button type="button" className="text-red-700" onClick={() => void run(() => deleteTargetShootingConfiguration(configuration.id), "Adaptation supprimée.")}>Supprimer</Button></div></div>)}</div>
            </article>; })}</div>
          </section>
        </div>}
      </section>
      <p className="text-xs text-slate-500">Les numéros de cible sont attribués automatiquement. Chaque composant d’une cible composée constitue une unité de comptabilisation distincte. Les versions historiques restent conservées pour les feuilles de marque déjà créées.</p>
    </main>
  );
}

export default function ActivityCoursesPage() {
  return <Suspense fallback={<main className="mx-auto max-w-6xl p-6">Chargement des paramètres de route…</main>}><ActivityCoursesContent /></Suspense>;
}
