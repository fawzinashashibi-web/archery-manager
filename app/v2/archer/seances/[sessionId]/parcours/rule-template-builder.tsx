"use client";

import { useState } from "react";
import type { ActivityRulesetSnapshot } from "@/lib/models";
import type { ArcherTrainingRuleTemplate } from "@/lib/v2/archer/rule-template-service";
import { saveArcherTrainingRuleTemplateAction } from "./rule-template-actions";

type FormatDraft = {
  id: string; code: string; name: string; arrowsPerShootingUnit: number;
  arrowsMode: "fixed" | "up_to"; stopAfterScoringHit: boolean;
  scoreAggregation: "sum" | "first_hit"; spotCountingEnabled: boolean;
  overrides: Array<{ shotNumber: number; targetZoneId: string; points: number }>;
};
type CategoryDraft = { id: string; code: string; name: string };
type TargetTypeDraft = { id: string; code: string; name: string; category: "3d" | "paper" | "other" };
type ConfigurationDraft = { id: string; targetTypeId: string; code: string; name: string };
type ZoneDraft = { id: string; targetTypeId: string; code: string; name: string; isSpot: boolean };
type RuleDraft = { id: string; categoryId: string; targetTypeId: string; targetZoneId: string; result: "hit" | "miss"; points: number };

const INITIAL_FORMAT: FormatDraft = { id: "format-1", code: "FORMAT_1", name: "Format de tir", arrowsPerShootingUnit: 2, arrowsMode: "fixed", stopAfterScoringHit: false, scoreAggregation: "sum", spotCountingEnabled: false, overrides: [] };
const INITIAL_CATEGORY: CategoryDraft = { id: "category-1", code: "ALL", name: "Toutes catégories" };
const INITIAL_TYPE: TargetTypeDraft = { id: "type-1", code: "3D", name: "Cible 3D", category: "3d" };
const INITIAL_CONFIGURATION: ConfigurationDraft = { id: "configuration-1", targetTypeId: "type-1", code: "GENERIC", name: "Configuration générique" };
const INITIAL_ZONE: ZoneDraft = { id: "zone-1", targetTypeId: "type-1", code: "KILL", name: "Kill", isSpot: false };
const INITIAL_RULE: RuleDraft = { id: "rule-1", categoryId: "category-1", targetTypeId: "type-1", targetZoneId: "zone-1", result: "hit", points: 20 };

export default function ArcherTrainingRuleTemplateBuilder({ sessionId, templates }: {
  sessionId: string;
  templates: ArcherTrainingRuleTemplate[];
}) {
  const [templateId, setTemplateId] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [regulation, setRegulation] = useState<"amical" | "fed-fftl" | "fed-ffta">("amical");
  const [formats, setFormats] = useState<FormatDraft[]>([INITIAL_FORMAT]);
  const [categories, setCategories] = useState<CategoryDraft[]>([INITIAL_CATEGORY]);
  const [targetTypes, setTargetTypes] = useState<TargetTypeDraft[]>([INITIAL_TYPE]);
  const [configurations, setConfigurations] = useState<ConfigurationDraft[]>([INITIAL_CONFIGURATION]);
  const [zones, setZones] = useState<ZoneDraft[]>([INITIAL_ZONE]);
  const [rules, setRules] = useState<RuleDraft[]>([INITIAL_RULE]);

  function allocate(prefix: string) {
    return prefix + "-" + crypto.randomUUID();
  }
  function loadTemplate(id: string) {
    setTemplateId(id);
    const template = templates.find((item) => item.id === id);
    if (!template) {
      setTemplateName("");
      setRegulation("amical");
      setFormats([INITIAL_FORMAT]);
      setCategories([INITIAL_CATEGORY]);
      setTargetTypes([INITIAL_TYPE]);
      setConfigurations([INITIAL_CONFIGURATION]);
      setZones([INITIAL_ZONE]);
      setRules([INITIAL_RULE]);
      return;
    }
    const snapshot = template.configuration_snapshot;
    setTemplateName(template.template_name);
    setRegulation(template.regulation);
    const loadedCategories = (snapshot.configuration.categories ?? []).map((item) => ({ id: item.id, code: item.code ?? item.id, name: item.name }));
    const loadedTypes = (snapshot.configuration.targetTypes ?? []).map((item) => ({ id: item.id, code: item.code, name: item.name, category: item.category }));
    const safeCategories = loadedCategories.length ? loadedCategories : [INITIAL_CATEGORY];
    const safeTypes = loadedTypes.length ? loadedTypes : [INITIAL_TYPE];
    const loadedZones = snapshot.configuration.targetZones
      .map((item) => ({ id: item.id ?? item.code, targetTypeId: item.targetTypeId, code: item.code, name: item.name, isSpot: Boolean(item.isSpot) }))
      .filter((item) => safeTypes.some((type) => type.id === item.targetTypeId));
    const safeZones = loadedZones.length ? loadedZones : [{ ...INITIAL_ZONE, targetTypeId: safeTypes[0].id }];
    const validZoneIds = new Set(safeZones.map((zone) => zone.id));
    const loadedConfigurations = (snapshot.configuration.targetConfigurations ?? [])
      .map((item) => ({ id: item.id, targetTypeId: item.targetTypeId, code: item.code, name: item.name }))
      .filter((item) => safeTypes.some((type) => type.id === item.targetTypeId));
    const safeConfigurations = loadedConfigurations.length ? loadedConfigurations : [{ ...INITIAL_CONFIGURATION, targetTypeId: safeTypes[0].id }];
    const loadedRules = snapshot.configuration.scoringRules
      .map((item, index) => {
        const zone = safeZones.find((candidate) => candidate.id === item.targetZoneId);
        return { id: item.id ?? "rule-loaded-" + index, categoryId: item.categoryId, targetTypeId: zone?.targetTypeId ?? item.targetTypeId, targetZoneId: item.targetZoneId ?? "", result: item.result, points: item.points };
      })
      .filter((item) => safeCategories.some((category) => category.id === item.categoryId) && validZoneIds.has(item.targetZoneId));
    const safeRules = loadedRules.length ? loadedRules : [{ ...INITIAL_RULE, categoryId: safeCategories[0].id, targetTypeId: safeZones[0].targetTypeId, targetZoneId: safeZones[0].id }];
    const loadedFormats = (snapshot.configuration.shootingFormats ?? []).map((item) => ({
      id: item.id, code: item.code ?? item.id, name: item.name,
      arrowsPerShootingUnit: item.arrowsPerShootingUnit, arrowsMode: item.arrowsMode ?? "fixed",
      stopAfterScoringHit: item.stopAfterScoringHit, scoreAggregation: item.scoreAggregation,
      spotCountingEnabled: item.spotCounting.enabled,
      overrides: (item.arrowScoringOverrides ?? []).filter((override) => validZoneIds.has(override.targetZoneId)).map((override) => ({ shotNumber: override.shotNumber, targetZoneId: override.targetZoneId, points: override.points })),
    }));
    setCategories(safeCategories);
    setTargetTypes(safeTypes);
    setConfigurations(safeConfigurations);
    setZones(safeZones);
    setRules(safeRules);
    setFormats(loadedFormats.length ? loadedFormats : [INITIAL_FORMAT]);
  }

  const normalizedTemplateName = templateName.trim();
  const duplicateTemplateName = templates.some((template) =>
    template.id !== templateId &&
    template.template_name.trim().toLocaleLowerCase() === normalizedTemplateName.toLocaleLowerCase()
  );
  const templateLimitReached = templates.length >= 50;
  const canSaveTemplate = normalizedTemplateName.length > 0 &&
    normalizedTemplateName.length <= 120 &&
    !duplicateTemplateName &&
    (Boolean(templateId) || !templateLimitReached);

  const snapshotDate = new Date().toISOString();
  const snapshot: ActivityRulesetSnapshot = {
    id: "personal-template-snapshot",
    courseId: "personal-template",
    rulesetId: templateId ? "personal-template-" + templateId : "personal-template-new",
    rulesetName: templateName.trim() || "Modèle personnel",
    rulesetVersion: "1",
    ...(regulation === "amical" ? {} : { federationId: regulation }),
    capturedAt: snapshotDate,
    createdAt: snapshotDate,
    configuration: {
      categories: categories.map(({ id, code, name }) => ({ id, code, name })),
      targetTypes: targetTypes.map(({ id, code, name, category }) => ({ id, code, name, category })),
      targetConfigurations: configurations.map(({ id, targetTypeId, code, name }) => ({ id, targetTypeId, code, name })),
      targetZones: zones.map((zone, index) => ({ id: zone.id, targetTypeId: zone.targetTypeId, code: zone.code, name: zone.name, order: index + 1, isSpot: zone.isSpot })),
      scoringRules: rules.map((rule) => ({ id: rule.id, categoryId: rule.categoryId, targetTypeId: rule.targetTypeId, targetZoneId: rule.targetZoneId, result: rule.result, points: rule.points })),
      shootingFormats: formats.map((format) => ({
        id: format.id, code: format.code, name: format.name,
        arrowsPerShootingUnit: format.arrowsPerShootingUnit, arrowsMode: format.arrowsMode,
        stopAfterScoringHit: format.stopAfterScoringHit, scoreAggregation: format.scoreAggregation,
        spotCounting: { enabled: format.spotCountingEnabled },
        ...(format.overrides.length ? { arrowScoringOverrides: format.overrides } : {}),
      })),
    },
  };

  function updateFormat(id: string, patch: Partial<FormatDraft>) { setFormats((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item)); }
  function updateCategory(id: string, patch: Partial<CategoryDraft>) { setCategories((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item)); }
  function updateType(id: string, patch: Partial<TargetTypeDraft>) { setTargetTypes((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item)); }
  function updateConfiguration(id: string, patch: Partial<ConfigurationDraft>) { setConfigurations((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item)); }
  function updateZone(id: string, patch: Partial<ZoneDraft>) {
    setZones((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item));
    if (patch.targetTypeId) {
      setRules((items) => items.map((rule) => rule.targetZoneId === id ? { ...rule, targetTypeId: patch.targetTypeId! } : rule));
    }
  }
  function updateRule(id: string, patch: Partial<RuleDraft>) { setRules((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item)); }

  function removeCategory(id: string) {
    if (categories.length <= 1) return;
    const remaining = categories.filter((item) => item.id !== id);
    setCategories(remaining);
    setRules((items) => {
      const kept = items.filter((item) => item.categoryId !== id);
      if (kept.length) return kept;
      const zone = zones[0];
      return zone ? [{ id: allocate("rule"), categoryId: remaining[0].id, targetTypeId: zone.targetTypeId, targetZoneId: zone.id, result: "hit", points: 0 }] : [];
    });
  }
  function removeTargetType(id: string) {
    if (targetTypes.length <= 1) return;
    const remainingTypes = targetTypes.filter((item) => item.id !== id);
    const removedZoneIds = new Set(zones.filter((item) => item.targetTypeId === id).map((item) => item.id));
    const remainingZones = zones.filter((item) => !removedZoneIds.has(item.id));
    const safeZones = remainingZones.length ? remainingZones : [{ ...INITIAL_ZONE, id: allocate("zone"), targetTypeId: remainingTypes[0].id }];
    setTargetTypes(remainingTypes);
    setConfigurations((items) => {
      const kept = items.filter((item) => item.targetTypeId !== id);
      return kept.length ? kept : [{ ...INITIAL_CONFIGURATION, id: allocate("configuration"), targetTypeId: remainingTypes[0].id }];
    });
    setZones(safeZones);
    setRules((items) => {
      const kept = items.filter((item) => item.targetTypeId !== id && !removedZoneIds.has(item.targetZoneId));
      if (kept.length) return kept;
      const zone = safeZones[0];
      return [{ id: allocate("rule"), categoryId: categories[0].id, targetTypeId: zone.targetTypeId, targetZoneId: zone.id, result: "hit", points: 0 }];
    });
    setFormats((items) => items.map((format) => ({ ...format, overrides: format.overrides.filter((item) => !removedZoneIds.has(item.targetZoneId)) })));
  }
  function removeConfiguration(id: string) {
    if (configurations.length <= 1) return;
    setConfigurations((items) => items.filter((item) => item.id !== id));
  }
  function removeZone(id: string) {
    if (zones.length <= 1) return;
    const remaining = zones.filter((item) => item.id !== id);
    setZones(remaining);
    setRules((items) => {
      const kept = items.filter((item) => item.targetZoneId !== id);
      if (kept.length) return kept;
      const zone = remaining[0];
      return [{ id: allocate("rule"), categoryId: categories[0].id, targetTypeId: zone.targetTypeId, targetZoneId: zone.id, result: "hit", points: 0 }];
    });
    setFormats((items) => items.map((format) => ({ ...format, overrides: format.overrides.filter((item) => item.targetZoneId !== id) })));
  }

  return (
    <form action={saveArcherTrainingRuleTemplateAction} className="space-y-4 rounded-lg border border-slate-200 p-3 sm:p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm font-medium">Modèle à modifier
          <select value={templateId} onChange={(event) => loadTemplate(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
            <option value="">Créer un nouveau modèle</option>
            {templates.map((template) => <option key={template.id} value={template.id}>{template.template_name}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm font-medium">Nom du modèle
          <input name="template_name" value={templateName} onChange={(event) => setTemplateName(event.target.value)} required maxLength={120} className="w-full rounded-lg border border-slate-300 px-3 py-2"/>
        </label>
      </div>
      <input type="hidden" name="session_id" value={sessionId}/>
      <input type="hidden" name="template_id" value={templateId}/>
      <input type="hidden" name="regulation" value={regulation}/>
      <input type="hidden" name="configuration_snapshot" value={JSON.stringify(snapshot)}/>
      <label className="block space-y-1 text-sm font-medium">Règlement
        <select value={regulation} onChange={(event) => setRegulation(event.target.value as "amical" | "fed-fftl" | "fed-ffta")} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
          <option value="amical">Amical</option><option value="fed-fftl">FFTL</option><option value="fed-ffta">FFTA</option>
        </select>
      </label>

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2"><h4 className="font-semibold">Formats de tir</h4><button type="button" onClick={() => setFormats((items) => [...items, { ...INITIAL_FORMAT, id: allocate("format"), code: "FORMAT_" + (items.length + 1), name: "Nouveau format" }])} className="text-sm text-blue-700 underline">Ajouter un format</button></div>
        {formats.map((format) => (
          <article key={format.id} className="grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-2">
            <label className="text-sm">Nom<input value={format.name} onChange={(event) => updateFormat(format.id, { name: event.target.value })} required className="mt-1 w-full rounded border px-2 py-1.5"/></label>
            <label className="text-sm">Code<input value={format.code} onChange={(event) => updateFormat(format.id, { code: event.target.value })} required className="mt-1 w-full rounded border px-2 py-1.5"/></label>
            <label className="text-sm">Flèches par unité<input type="number" min={1} max={12} value={format.arrowsPerShootingUnit} onChange={(event) => updateFormat(format.id, { arrowsPerShootingUnit: Number(event.target.value) })} className="mt-1 w-full rounded border px-2 py-1.5"/></label>
            <label className="text-sm">Mode de tir<select value={format.arrowsMode} onChange={(event) => updateFormat(format.id, { arrowsMode: event.target.value as "fixed" | "up_to" })} className="mt-1 w-full rounded border bg-white px-2 py-1.5"><option value="fixed">Nombre fixe</option><option value="up_to">Jusqu'à</option></select></label>
            <label className="text-sm">Addition des scores<select value={format.scoreAggregation} onChange={(event) => updateFormat(format.id, { scoreAggregation: event.target.value as "sum" | "first_hit" })} className="mt-1 w-full rounded border bg-white px-2 py-1.5"><option value="sum">Additionner</option><option value="first_hit">Première flèche marquante</option></select></label>
            <label className="text-sm">Arrêt après impact marquant<select value={format.stopAfterScoringHit ? "yes" : "no"} onChange={(event) => updateFormat(format.id, { stopAfterScoringHit: event.target.value === "yes" })} className="mt-1 w-full rounded border bg-white px-2 py-1.5"><option value="yes">Oui</option><option value="no">Non</option></select></label>
            <label className="text-sm">Comptage des spots<select value={format.spotCountingEnabled ? "yes" : "no"} onChange={(event) => updateFormat(format.id, { spotCountingEnabled: event.target.value === "yes" })} className="mt-1 w-full rounded border bg-white px-2 py-1.5"><option value="yes">Oui</option><option value="no">Non</option></select></label>
            {formats.length > 1 ? <button type="button" onClick={() => setFormats((items) => items.filter((item) => item.id !== format.id))} className="justify-self-start text-xs text-red-700 underline">Supprimer ce format</button> : null}
            <div className="space-y-2 sm:col-span-2">
              <div className="flex items-center justify-between gap-2"><strong className="text-sm">Valeurs selon le rang de flèche</strong><button type="button" onClick={() => updateFormat(format.id, { overrides: [...format.overrides, { shotNumber: 2, targetZoneId: zones[0]?.id ?? "", points: 0 }] })} className="text-xs text-blue-700 underline">Ajouter une valeur</button></div>
              {format.overrides.map((override, index) => (
                <div key={index} className="grid gap-2 sm:grid-cols-3">
                  <label className="text-xs">Rang<input type="number" min={1} max={12} value={override.shotNumber} onChange={(event) => updateFormat(format.id, { overrides: format.overrides.map((item, i) => i === index ? { ...item, shotNumber: Number(event.target.value) } : item) })} className="mt-1 w-full rounded border px-2 py-1.5"/></label>
                  <label className="text-xs">Zone<select value={override.targetZoneId} onChange={(event) => updateFormat(format.id, { overrides: format.overrides.map((item, i) => i === index ? { ...item, targetZoneId: event.target.value } : item) })} className="mt-1 w-full rounded border bg-white px-2 py-1.5">{zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}</select></label>
                  <label className="text-xs">Points<input type="number" min={0} value={override.points} onChange={(event) => updateFormat(format.id, { overrides: format.overrides.map((item, i) => i === index ? { ...item, points: Number(event.target.value) } : item) })} className="mt-1 w-full rounded border px-2 py-1.5"/></label><button type="button" onClick={() => updateFormat(format.id, { overrides: format.overrides.filter((_, i) => i !== index) })} className="self-end text-xs text-red-700 underline">Supprimer cette valeur</button>
                </div>
              ))}
            </div>
          </article>
        ))}
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2"><h4 className="font-semibold">Catégories</h4><button type="button" onClick={() => setCategories((items) => [...items, { id: allocate("category"), code: "CAT_" + (items.length + 1), name: "Nouvelle catégorie" }])} className="text-sm text-blue-700 underline">Ajouter</button></div>
        {categories.map((category) => <div key={category.id} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><input aria-label="Code catégorie" value={category.code} onChange={(event) => updateCategory(category.id, { code: event.target.value })} className="rounded border px-2 py-1.5"/><input aria-label="Nom catégorie" value={category.name} onChange={(event) => updateCategory(category.id, { name: event.target.value })} className="rounded border px-2 py-1.5"/>{categories.length > 1 ? <button type="button" onClick={() => removeCategory(category.id)} className="text-xs text-red-700 underline">Supprimer</button> : null}</div>)}
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2"><h4 className="font-semibold">Types de cibles</h4><button type="button" onClick={() => setTargetTypes((items) => [...items, { id: allocate("type"), code: "TYPE_" + (items.length + 1), name: "Nouveau type", category: "3d" }])} className="text-sm text-blue-700 underline">Ajouter</button></div>
        {targetTypes.map((type) => <div key={type.id} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]"><input aria-label="Code du type" value={type.code} onChange={(event) => updateType(type.id, { code: event.target.value })} className="rounded border px-2 py-1.5"/><input aria-label="Nom du type" value={type.name} onChange={(event) => updateType(type.id, { name: event.target.value })} className="rounded border px-2 py-1.5"/><select aria-label="Famille du type" value={type.category} onChange={(event) => updateType(type.id, { category: event.target.value as "3d" | "paper" | "other" })} className="rounded border bg-white px-2 py-1.5"><option value="3d">3D</option><option value="paper">Papier</option><option value="other">Autre</option></select>{targetTypes.length > 1 ? <button type="button" onClick={() => removeTargetType(type.id)} className="text-xs text-red-700 underline">Supprimer</button> : null}</div>)}
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2"><h4 className="font-semibold">Configurations de cibles</h4><button type="button" onClick={() => setConfigurations((items) => [...items, { id: allocate("configuration"), targetTypeId: targetTypes[0]?.id ?? "", code: "CONFIG_" + (items.length + 1), name: "Nouvelle configuration" }])} className="text-sm text-blue-700 underline">Ajouter</button></div>
        {configurations.map((configuration) => <div key={configuration.id} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]"><select aria-label="Type associé à la configuration" value={configuration.targetTypeId} onChange={(event) => updateConfiguration(configuration.id, { targetTypeId: event.target.value })} className="rounded border bg-white px-2 py-1.5">{targetTypes.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</select><input aria-label="Code de configuration" value={configuration.code} onChange={(event) => updateConfiguration(configuration.id, { code: event.target.value })} className="rounded border px-2 py-1.5"/><input aria-label="Nom de configuration" value={configuration.name} onChange={(event) => updateConfiguration(configuration.id, { name: event.target.value })} className="rounded border px-2 py-1.5"/>{configurations.length > 1 ? <button type="button" onClick={() => removeConfiguration(configuration.id)} className="text-xs text-red-700 underline">Supprimer</button> : null}</div>)}
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2"><h4 className="font-semibold">Zones de score</h4><button type="button" onClick={() => setZones((items) => [...items, { id: allocate("zone"), targetTypeId: targetTypes[0]?.id ?? "", code: "ZONE_" + (items.length + 1), name: "Nouvelle zone", isSpot: false }])} className="text-sm text-blue-700 underline">Ajouter</button></div>
        {zones.map((zone) => <div key={zone.id} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto_auto]"><select aria-label="Type de cible de la zone" value={zone.targetTypeId} onChange={(event) => updateZone(zone.id, { targetTypeId: event.target.value })} className="rounded border bg-white px-2 py-1.5">{targetTypes.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</select><input aria-label="Code de zone" value={zone.code} onChange={(event) => updateZone(zone.id, { code: event.target.value })} className="rounded border px-2 py-1.5"/><input aria-label="Nom de zone" value={zone.name} onChange={(event) => updateZone(zone.id, { name: event.target.value })} className="rounded border px-2 py-1.5"/><label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={zone.isSpot} onChange={(event) => updateZone(zone.id, { isSpot: event.target.checked })}/>Spot</label>{zones.length > 1 ? <button type="button" onClick={() => removeZone(zone.id)} className="text-xs text-red-700 underline">Supprimer</button> : null}</div>)}
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2"><h4 className="font-semibold">Barèmes par catégorie et type de cible</h4><button type="button" onClick={() => { const zone = zones[0]; setRules((items) => [...items, { id: allocate("rule"), categoryId: categories[0]?.id ?? "", targetTypeId: zone?.targetTypeId ?? targetTypes[0]?.id ?? "", targetZoneId: zone?.id ?? "", result: "hit", points: 0 }]); }} className="text-sm text-blue-700 underline">Ajouter une règle</button></div>
        {rules.map((rule) => <div key={rule.id} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <select aria-label="Catégorie de score" value={rule.categoryId} onChange={(event) => updateRule(rule.id, { categoryId: event.target.value })} className="rounded border bg-white px-2 py-1.5">{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>
          <select aria-label="Zone de score" value={rule.targetZoneId} onChange={(event) => { const zone = zones.find((item) => item.id === event.target.value); updateRule(rule.id, { targetZoneId: event.target.value, targetTypeId: zone?.targetTypeId ?? rule.targetTypeId }); }} className="rounded border bg-white px-2 py-1.5">{zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}</select>
          <select aria-label="Résultat" value={rule.result} onChange={(event) => updateRule(rule.id, { result: event.target.value as "hit" | "miss" })} className="rounded border bg-white px-2 py-1.5"><option value="hit">Touché</option><option value="miss">Manqué</option></select>
          <input aria-label="Points" type="number" min={0} value={rule.points} onChange={(event) => updateRule(rule.id, { points: Number(event.target.value) })} className="rounded border px-2 py-1.5"/>
          {rules.length > 1 ? <button type="button" onClick={() => setRules((items) => items.filter((item) => item.id !== rule.id))} className="text-xs text-red-700 underline">Supprimer</button> : <span/>}
        </div>)}
      </section>
      <div className="flex flex-col gap-3 border-t border-slate-200 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">Le modèle reste privé à votre compte. Les parcours existants conservent leurs propres règles figées.</p>
          <p className="text-xs font-medium text-slate-600">{templates.length} / 50 modèles enregistrés</p>
        </div>
        {duplicateTemplateName ? <p role="alert" className="text-sm text-red-700">Un modèle porte déjà ce nom dans votre bibliothèque.</p> : null}
        {templateLimitReached && !templateId ? <p role="alert" className="text-sm text-amber-800">La bibliothèque contient déjà 50 modèles. Supprimez-en un pour en créer un nouveau ; vous pouvez toujours modifier un modèle existant.</p> : null}
        <div className="flex justify-end">
          <button type="submit" disabled={!canSaveTemplate} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">Enregistrer le modèle</button>
        </div>
      </div>
    </form>
  );
}
