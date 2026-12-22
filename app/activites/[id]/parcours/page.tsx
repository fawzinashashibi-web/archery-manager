"use client";

import { Suspense, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { Activity, ActivityCourse, ActivityTarget, ActivityTargetComponent, ActivityTargetComponentPosition, ActivityTargetPosition, ActivityTargetShootingConfiguration } from "@/lib/models";
import { getActivity } from "@/lib/data/activity-service";
import { associateRulesetWithCourse, createActivityCourse, deleteActivityCourse, deleteActivityTarget, deleteComponentPosition, deleteTargetComponent, deleteTargetPosition, deleteTargetShootingConfiguration, duplicateCourse, ensureCourseDataReady, getActivityCourseData, reorderActivityCourses, reorderActivityTargets, reorderTargetComponents, reorderTargetPositions, saveActivityTarget, saveTargetComponent, saveTargetPosition, saveComponentPosition, saveTargetShootingConfiguration, updateActivityCourse } from "@/lib/data/course-service";
import { getRulesetData } from "@/lib/data/ruleset-service";
import { createMediaObjectUrl, deleteUnreferencedMediaAssets, importImageFile } from "@/lib/data/media-service";
import type { ActivityCourseData } from "@/lib/data/course-service";
import type { RulesetData } from "@/lib/data/ruleset-service";

const emptyCourseData: ActivityCourseData = { courses: [], targets: [], components: [], positions: [], componentPositions: [], shootingConfigurations: [], snapshots: [], rulesetSnapshots: [] };
const emptyRules: RulesetData = { rulesets: [], categories: [], equipmentRules: [], scoringRules: [], shootingFormats: [], targetTypes: [], targetConfigurations: [], targetZones: [] };
const newId = () => crypto.randomUUID();
const stamp = () => new Date().toISOString();
type CompositeType = Exclude<ActivityTarget["compositeType"], undefined>;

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
  const [targetNumber, setTargetNumber] = useState("");
  const [targetTypeId, setTargetTypeId] = useState("");
  const [targetConfigurationId, setTargetConfigurationId] = useState("");
  const [compositeType, setCompositeType] = useState<CompositeType>("herd");
  const [componentName, setComponentName] = useState("");
  const [componentEditId, setComponentEditId] = useState("");
  const [componentOrder, setComponentOrder] = useState("");
  const [componentTypeId, setComponentTypeId] = useState("");
  const [componentConfigurationId, setComponentConfigurationId] = useState("");
  const [componentImageAssetId, setComponentImageAssetId] = useState("");
  const [positionCode, setPositionCode] = useState("");
  const [positionName, setPositionName] = useState("");
  const [positionEditId, setPositionEditId] = useState("");
  const [positionOrder, setPositionOrder] = useState("");
  const [associationComponentId, setAssociationComponentId] = useState("");
  const [associationPositionId, setAssociationPositionId] = useState("");
  const [associationArrows, setAssociationArrows] = useState("");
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
    setComponentTypeId(ruleData.targetTypes.find((item) => item.isActive)?.id ?? "");
  }
  useEffect(() => {
    let active = true;
    void ensureCourseDataReady().then(() => Promise.all([getActivity(activityId), getActivityCourseData(activityId), getRulesetData()])).then(([found, next, ruleData]) => {
      if (!active) return;
      setActivity(found ?? null); setData(next); setReferences(ruleData); setSelectedCourseId(next.courses[0]?.id ?? "");
      setCourseRulesetId(next.courses[0]?.rulesetId ?? ""); setCourseCategoryId(next.courses[0]?.scoringCategoryId ?? ""); setCourseFormatId(next.courses[0]?.shootingFormatId ?? ""); setShootingFormatId(next.courses[0]?.shootingFormatId ?? "");
      setTargetTypeId(ruleData.targetTypes.find((item) => item.isActive)?.id ?? ""); setComponentTypeId(ruleData.targetTypes.find((item) => item.isActive)?.id ?? "");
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
  const targetConfigurations = references.targetConfigurations.filter((item) => item.targetTypeId === targetTypeId && item.isActive);
  const componentConfigurations = references.targetConfigurations.filter((item) => item.targetTypeId === componentTypeId && item.isActive);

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
    event.preventDefault(); if (!course || !targetNumber.trim()) return;
    const common = { id: targetEdit?.id ?? newId(), activityId, courseId: course.id, number: targetNumber, targetConfigurationId: targetConfigurationId || undefined, createdAt: targetEdit?.createdAt ?? stamp(), updatedAt: stamp() };
    const value: ActivityTarget = targetKind === "simple" ? { ...common, kind: "simple", targetTypeId } : { ...common, kind: "composite", compositeType };
    void run(() => saveActivityTarget(value), targetEdit ? "Cible modifiée." : "Cible ajoutée.").then(() => { setTargetEdit(null); setTargetNumber(""); setTargetConfigurationId(""); });
  }
  function startTargetEdit(target: ActivityTarget) {
    setTargetEdit(target); setTargetNumber(target.number); setTargetKind(target.kind); setTargetTypeId(target.kind === "simple" ? target.targetTypeId : references.targetTypes[0]?.id ?? ""); setTargetConfigurationId(target.targetConfigurationId ?? ""); setCompositeType(target.kind === "composite" ? target.compositeType ?? "herd" : "herd");
  }
  async function uploadComponentImage(file?: File) {
    if (!file) return;
    try { const asset = await importImageFile(file); setComponentImageAssetId(asset.id); setNotice("Photo importée dans IndexedDB. Ajoutez ou enregistrez le composant pour la lier."); setError(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Import impossible."); }
  }
  function addComponent(event: FormEvent, target: ActivityTarget) {
    event.preventDefault();
    const components = data.components.filter((item) => item.activityTargetId === target.id);
    const previous = components.find((item) => item.id === componentEditId);
    const component: ActivityTargetComponent = { id: previous?.id ?? newId(), activityTargetId: target.id, order: componentOrder ? Number(componentOrder) : previous?.order ?? components.length + 1, targetTypeId: componentTypeId, targetConfigurationId: componentConfigurationId || undefined, name: componentName.trim() || undefined, imageAssetId: componentImageAssetId || undefined, createdAt: previous?.createdAt ?? stamp(), updatedAt: stamp() };
    void run(() => saveTargetComponent(component), previous ? "Composant modifié." : "Composant ajouté.").then(() => { setComponentName(""); setComponentConfigurationId(""); setComponentImageAssetId(""); setComponentOrder(""); setComponentEditId(""); });
  }
  function addPosition(event: FormEvent, target: ActivityTarget) {
    event.preventDefault();
    const positions = data.positions.filter((item) => item.activityTargetId === target.id);
    const previous = positions.find((item) => item.id === positionEditId);
    const position: ActivityTargetPosition = { id: previous?.id ?? newId(), activityTargetId: target.id, order: positionOrder ? Number(positionOrder) : previous?.order ?? positions.length + 1, code: positionCode.trim(), name: positionName.trim() || undefined, createdAt: previous?.createdAt ?? stamp(), updatedAt: stamp() };
    void run(() => saveTargetPosition(position), previous ? "Position modifiée." : "Position ajoutée.").then(() => { setPositionCode(""); setPositionName(""); setPositionOrder(""); setPositionEditId(""); });
  }
  function addAssociation(event: FormEvent) {
    event.preventDefault();
    const component = data.components.find((item) => item.id === associationComponentId);
    if (!component || !associationPositionId) return;
    const order = data.componentPositions.filter((item) => item.targetComponentId === component.id).length + 1;
    const value: ActivityTargetComponentPosition = { id: newId(), targetComponentId: component.id, targetPositionId: associationPositionId, order, arrowsAllowed: associationArrows ? Number(associationArrows) : undefined, createdAt: stamp() };
    void run(() => saveComponentPosition(value), "Association enregistrée.").then(() => { setAssociationPositionId(""); setAssociationArrows(""); });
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
          <section className="space-y-3 rounded-xl border bg-white p-5"><h2 className="text-xl font-semibold">Règlement et format du parcours</h2><p className="text-sm text-slate-600">Pour un entraînement, un règlement personnalisé sans fédération peut être utilisé si aucun règlement fédéral ne s&apos;applique.</p><div className="grid gap-3 md:grid-cols-3"><Select value={courseRulesetId} onChange={(e) => { setCourseRulesetId(e.target.value); setCourseCategoryId(""); setCourseFormatId(""); }}><option value="">Règlement actif</option>{references.rulesets.filter((item) => item.status === "active" || item.id === course.rulesetId).map((item) => <option key={item.id} value={item.id}>{item.name} — v{item.version}</option>)}</Select><Select value={courseCategoryId} onChange={(e) => setCourseCategoryId(e.target.value)}><option value="">Catégorie applicable</option>{activeCategories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select><Select value={courseFormatId} onChange={(e) => setCourseFormatId(e.target.value)}><option value="">{activity.type === "collective_training" ? "Format de tir unique" : "Format de tir par défaut"}</option>{applicableFormats.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></div>{applicableFormats.find((item) => item.id === courseFormatId)?.description && <p className="text-xs text-slate-600">{applicableFormats.find((item) => item.id === courseFormatId)?.description}</p>}<div className="flex flex-wrap items-center gap-3"><Button disabled={saving || !courseRulesetId || !courseCategoryId || !courseFormatId} className="bg-blue-700 text-white" onClick={() => void run(() => associateRulesetWithCourse(course.id, courseRulesetId, courseCategoryId, courseFormatId), "Instantané immuable du règlement capturé.")}>Capturer et associer un nouvel instantané</Button><span className="text-xs text-slate-600">Instantané de règlement : {course.rulesetSnapshotId ?? "aucun"} · configuration : {course.configurationSnapshotId ?? "aucune"}</span>{activity.type === "collective_training" && <span className="text-xs text-slate-500">Le changement de format conserve les adaptations propres à chaque cible.</span>}</div>{course.rulesetId && !selectedRuleset && <p className="text-sm text-amber-800">Le règlement associé n’est pas disponible. L’instantané historique reste conservé.</p>}</section>

          <section className="space-y-4 rounded-xl border bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-xl font-semibold">Cibles · {course.name}</h2><p className="text-sm text-slate-600">Numéro unique par parcours. Une cible composée contient des composants indépendants.</p>{course.targetMode === "open" && <p className="mt-1 text-sm font-medium">{targets.length} cible(s) ajoutée(s) au parcours partagé. {course.targetCountValidatedAt ? `Nombre final validé : ${course.validatedTargetCount ?? targets.length}.` : "Nombre final non encore validé."}</p>}</div><div className="flex flex-wrap items-center gap-2">{course.targetMode === "open" && course.targetCountValidatedAt && <span className="text-sm font-medium text-emerald-700">Nombre final validé : {course.validatedTargetCount ?? targets.length}</span>}<Button type="button" disabled={saving} onClick={() => void run(() => deleteUnreferencedMediaAssets(componentImageAssetId ? [componentImageAssetId] : []), "Médias non référencés supprimés.")}>Nettoyer les photos orphelines</Button></div></div>
            <form onSubmit={submitTarget} className="grid gap-2 rounded-lg bg-slate-50 p-3 md:grid-cols-5"><Input required aria-label="Numéro de cible" placeholder="Numéro" value={targetNumber} onChange={(e) => setTargetNumber(e.target.value)} /><Select value={targetKind} onChange={(e) => setTargetKind(e.target.value as "simple" | "composite")}><option value="simple">Cible simple</option><option value="composite">Cible composée</option></Select>{targetKind === "simple" ? <Select required value={targetTypeId} onChange={(e) => { setTargetTypeId(e.target.value); setTargetConfigurationId(""); }}><option value="">Type</option>{references.targetTypes.filter((item) => item.isActive).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select> : <Select value={compositeType} onChange={(e) => setCompositeType(e.target.value as CompositeType)}><option value="herd">Troupeau 3D</option><option value="field">Field</option><option value="hunter">Hunter</option><option value="other">Autre</option></Select>}{targetKind === "simple" && <Select value={targetConfigurationId} onChange={(e) => editTargetConfigSelection(e.target.value)}><option value="">Configuration (facultative)</option>{targetConfigurations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>}<Button disabled={saving} className="bg-blue-700 text-white">{targetEdit ? "Enregistrer la cible" : "Ajouter la cible"}</Button>{targetEdit && <Button type="button" onClick={() => { setTargetEdit(null); setTargetNumber(""); }}>Annuler la modification</Button>}</form>
            <div className="space-y-4">{targets.map((target, targetIndex) => {
              const components = data.components.filter((item) => item.activityTargetId === target.id).sort((a, b) => a.order - b.order);
              const positions = data.positions.filter((item) => item.activityTargetId === target.id).sort((a, b) => a.order - b.order);
              const targetConfigs = data.shootingConfigurations.filter((item) => item.activityTargetId === target.id);
              const targetConfiguration = target.targetConfigurationId ? references.targetConfigurations.find((item) => item.id === target.targetConfigurationId) : undefined;
              return <article key={target.id} className="space-y-4 rounded-xl border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex gap-3">{targetConfiguration?.imageAssetId && mediaUrls[targetConfiguration.imageAssetId] && <img src={mediaUrls[targetConfiguration.imageAssetId]} alt={`Configuration de la cible ${target.number}`} className="h-16 w-16 rounded object-cover" />}{targetConfiguration?.imageUrl && !targetConfiguration.imageAssetId && <img src={targetConfiguration.imageUrl} alt={`Configuration de la cible ${target.number}`} className="h-16 w-16 rounded object-cover" />}<div><h3 className="text-lg font-semibold">Cible {target.number} · {target.kind === "simple" ? references.targetTypes.find((item) => item.id === target.targetTypeId)?.name ?? "Type absent" : `Composée · ${target.compositeType ?? "autre"}`}</h3>{targetConfiguration && <p className="text-sm text-slate-600">Configuration : {targetConfiguration.name}</p>}</div></div>
                  <div className="flex flex-wrap gap-1"><Button type="button" disabled={targetIndex === 0 || saving} onClick={() => moveTarget(target.id, -1)} aria-label="Monter la cible">↑</Button><Button type="button" disabled={targetIndex === targets.length - 1 || saving} onClick={() => moveTarget(target.id, 1)} aria-label="Descendre la cible">↓</Button><Button type="button" onClick={() => startTargetEdit(target)}>Modifier</Button><Button type="button" className="text-red-700" onClick={() => { if (window.confirm(`Supprimer la cible ${target.number} ?`)) void run(() => deleteActivityTarget(target.id), "Cible supprimée."); }}>Supprimer</Button></div>
                </div>
                {target.kind === "composite" && <div className="space-y-2 rounded-lg bg-slate-50 p-3"><h4 className="font-medium">Composants physiques ({components.length})</h4><form onSubmit={(event) => addComponent(event, target)} className="grid gap-2 md:grid-cols-6"><Input placeholder="Nom (facultatif)" value={componentName} onChange={(e) => setComponentName(e.target.value)} /><Select required value={componentTypeId} onChange={(e) => { setComponentTypeId(e.target.value); setComponentConfigurationId(""); }}><option value="">Type de composant</option>{references.targetTypes.filter((item) => item.isActive).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select><Select value={componentConfigurationId} onChange={(e) => setComponentConfigurationId(e.target.value)}><option value="">Configuration</option>{componentConfigurations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select><Input type="number" min="1" placeholder="Ordre" aria-label="Ordre du composant" value={componentOrder} onChange={(e) => setComponentOrder(e.target.value)} /><Input type="file" aria-label="Photo du composant" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(e) => void uploadComponentImage(e.target.files?.[0])} />{componentImageAssetId && <Button type="button" className="text-red-700" onClick={() => setComponentImageAssetId("")}>Retirer la photo</Button>}<Button disabled={saving || !componentTypeId} className="bg-blue-700 text-white">{componentEditId ? "Enregistrer" : "Ajouter"}</Button></form>{components.map((component, componentIndex) => <div key={component.id} className="flex flex-wrap items-center justify-between gap-2 rounded border bg-white p-2 text-sm">{mediaUrls[component.imageAssetId ?? ""] && <img src={mediaUrls[component.imageAssetId!]} alt="Photo du composant" className="h-12 w-12 rounded object-cover" />}<span className="flex-1">{component.order}. {component.name || references.targetTypes.find((item) => item.id === component.targetTypeId)?.name || "Composant"} · {references.targetTypes.find((item) => item.id === component.targetTypeId)?.name}{component.targetConfigurationId ? ` · ${references.targetConfigurations.find((item) => item.id === component.targetConfigurationId)?.name ?? "configuration absente"}` : ""}</span><Button type="button" disabled={componentIndex === 0 || saving} onClick={() => { const ids = components.map((item) => item.id); [ids[componentIndex], ids[componentIndex - 1]] = [ids[componentIndex - 1], ids[componentIndex]]; void run(() => reorderTargetComponents(target.id, ids), "Ordre des composants modifié."); }} aria-label="Monter le composant">↑</Button><Button type="button" onClick={() => { setComponentEditId(component.id); setComponentName(component.name ?? ""); setComponentTypeId(component.targetTypeId); setComponentConfigurationId(component.targetConfigurationId ?? ""); setComponentOrder(String(component.order)); setComponentImageAssetId(component.imageAssetId ?? ""); }}>Modifier</Button><Button type="button" className="text-red-700" onClick={() => void run(() => deleteTargetComponent(component.id), "Composant supprimé.")}>Supprimer</Button></div>)}</div>}
                <div className="grid gap-4 lg:grid-cols-2"><div className="space-y-2 rounded-lg border p-3"><h4 className="font-medium">Positions de tir ({positions.length})</h4><form onSubmit={(event) => addPosition(event, target)} className="grid grid-cols-4 gap-2"><Input required placeholder="Code (A, B…)" value={positionCode} onChange={(e) => setPositionCode(e.target.value)} /><Input placeholder="Nom" value={positionName} onChange={(e) => setPositionName(e.target.value)} /><Input type="number" min="1" placeholder="Ordre" aria-label="Ordre de position" value={positionOrder} onChange={(e) => setPositionOrder(e.target.value)} /><Button disabled={saving} className="bg-blue-700 text-white">{positionEditId ? "Enregistrer" : "Ajouter"}</Button></form>{positions.map((position, positionIndex) => <div key={position.id} className="flex items-center justify-between text-sm"><span>{position.order}. {position.code}{position.name ? ` · ${position.name}` : ""}</span><div className="flex gap-1"><Button type="button" disabled={positionIndex === 0 || saving} onClick={() => { const ids = positions.map((item) => item.id); [ids[positionIndex], ids[positionIndex - 1]] = [ids[positionIndex - 1], ids[positionIndex]]; void run(() => reorderTargetPositions(target.id, ids), "Ordre des positions modifié."); }} aria-label="Monter la position">↑</Button><Button type="button" onClick={() => { setPositionEditId(position.id); setPositionCode(position.code); setPositionName(position.name ?? ""); setPositionOrder(String(position.order)); }}>Modifier</Button><Button type="button" className="text-red-700" onClick={() => void run(() => deleteTargetPosition(position.id), "Position supprimée.")}>Supprimer</Button></div></div>)}</div>
                  <div className="space-y-2 rounded-lg border p-3"><h4 className="font-medium">Association composants et positions</h4>{components.length && positions.length ? <form onSubmit={addAssociation} className="grid grid-cols-4 gap-2"><Select required value={associationComponentId} onChange={(e) => setAssociationComponentId(e.target.value)}><option value="">Composant</option>{components.map((item) => <option key={item.id} value={item.id}>{item.name || references.targetTypes.find((type) => type.id === item.targetTypeId)?.name} · {item.order}</option>)}</Select><Select required value={associationPositionId} onChange={(e) => setAssociationPositionId(e.target.value)}><option value="">Position</option>{positions.map((item) => <option key={item.id} value={item.id}>{item.code}</option>)}</Select><Input type="number" min="1" placeholder="Flèches (facultatif)" aria-label="Flèches autorisées" value={associationArrows} onChange={(e) => setAssociationArrows(e.target.value)} /><Button disabled={saving} className="bg-blue-700 text-white">Associer</Button></form> : <p className="text-sm text-slate-500">Ajoutez au moins un composant et une position.</p>}{data.componentPositions.filter((item) => components.some((component) => component.id === item.targetComponentId)).map((item) => <div key={item.id} className="flex justify-between text-sm"><span>{components.find((component) => component.id === item.targetComponentId)?.name || `Composant ${components.find((component) => component.id === item.targetComponentId)?.order}`} → {positions.find((position) => position.id === item.targetPositionId)?.code}{item.arrowsAllowed ? ` · ${item.arrowsAllowed} flèche(s)` : ""}</span><Button type="button" className="text-red-700" onClick={() => void run(() => deleteComponentPosition(item.id), "Association supprimée.")}>Retirer</Button></div>)}</div></div>
                <div className="space-y-2 rounded-lg border p-3"><h4 className="font-medium">Formats et adaptation de tir</h4>{activity.type === "collective_training" && <p className="text-xs text-slate-600">Le format est commun à toutes les cibles du parcours collectif. Les adaptations ci-dessous ne changent que les paramètres propres à chaque cible.</p>}{activity.type === "collective_training" && !course.shootingFormatId && <p className="text-sm text-amber-800">Associez d&apos;abord un format unique au parcours collectif.</p>}<form onSubmit={(event) => addShootingConfiguration(event, target)} className="grid gap-2 md:grid-cols-2"><Select required value={shootingFormatId} onChange={(e) => setShootingFormatId(e.target.value)}><option value="">Format de tir</option>{references.shootingFormats.filter((format) => format.isActive && (!course.rulesetId || format.rulesetId === course.rulesetId) && (activity.type !== "collective_training" || format.id === course.shootingFormatId)).map((format) => <option key={format.id} value={format.id}>{format.name}</option>)}</Select>{references.shootingFormats.find((format) => format.id === shootingFormatId)?.description && <p className="text-xs text-slate-600 md:col-span-2">{references.shootingFormats.find((format) => format.id === shootingFormatId)?.description}</p>}<Input type="number" min="1" placeholder="Flèches par unité (adaptation)" value={shootingArrows} onChange={(e) => setShootingArrows(e.target.value)} />{activity.type !== "collective_training" && <><Select aria-label="Arrêt après un impact marquant" value={shootingStopAfterHit} onChange={(e) => setShootingStopAfterHit(e.target.value)}><option value="">Règle du format</option><option value="true">Arrêter</option><option value="false">Continuer</option></Select><Select aria-label="Agrégation des points" value={shootingAggregation} onChange={(e) => setShootingAggregation(e.target.value)}><option value="">Agrégation du format</option><option value="sum">Somme</option><option value="first_hit">Première flèche touchée</option></Select></>}<Button disabled={saving || !shootingFormatId || (activity.type === "collective_training" && !course.shootingFormatId)} className="bg-blue-700 text-white">{shootingEditId ? "Enregistrer adaptation" : "Ajouter adaptation"}</Button></form>{targetConfigs.map((configuration) => <div key={configuration.id} className="flex justify-between text-sm"><span>{references.shootingFormats.find((format) => format.id === configuration.shootingFormatId)?.name} · {configuration.arrowsAllowed ?? "règle du format"} flèche(s) {configuration.stopAfterScoringHit === undefined ? "· arrêt du format" : configuration.stopAfterScoringHit ? "· arrêt sur impact" : "· pas d’arrêt sur impact"}{configuration.scoreAggregation ? ` · ${configuration.scoreAggregation === "first_hit" ? "première flèche touchée" : "somme"}` : ""}</span><div className="flex gap-2"><Button type="button" onClick={() => { setShootingEditId(configuration.id); setShootingFormatId(configuration.shootingFormatId); setShootingArrows(configuration.arrowsAllowed?.toString() ?? ""); setShootingStopAfterHit(configuration.stopAfterScoringHit === undefined ? "" : String(configuration.stopAfterScoringHit)); setShootingAggregation(configuration.scoreAggregation ? (configuration.scoreAggregation === "first_hit" ? "first_hit" : "sum") : ""); }}>Modifier</Button><Button type="button" className="text-red-700" onClick={() => void run(() => deleteTargetShootingConfiguration(configuration.id), "Adaptation supprimée.")}>Supprimer</Button></div></div>)}</div>
            </article>; })}</div>
          </section>
        </div>}
      </section>
      <p className="text-xs text-slate-500">Chaque modification de parcours ou de cible crée une nouvelle version immuable. Les versions historiques et les photos encore référencées sont conservées. Priorité effective des paramètres : association composant-position, adaptation de cible, format de tir, puis règles générales du règlement.</p>
    </main>
  );
}

export default function ActivityCoursesPage() {
  return <Suspense fallback={<main className="mx-auto max-w-6xl p-6">Chargement des paramètres de route…</main>}><ActivityCoursesContent /></Suspense>;
}
