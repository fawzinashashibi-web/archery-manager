"use client";

import { useMemo, useState } from "react";
import type { ActivityRulesetSnapshot } from "@/lib/models";
import type { ArcherTrainingRuleTemplate } from "@/lib/v2/archer/rule-template-service";
import { saveArcherTrainingRuleTemplateAction } from "./rule-template-actions";

type ZoneCode = "KILL" | "VITAL_KILL" | "WOUND";
type ZoneValues = Record<ZoneCode, boolean>;
type PointsByRank = Record<number, Record<ZoneCode, number>>;

const ZONE_LABELS: Record<ZoneCode, string> = {
  KILL: "Kill",
  VITAL_KILL: "Vital Kill",
  WOUND: "Wound",
};
const DEFAULT_ZONES: ZoneValues = { KILL: true, VITAL_KILL: true, WOUND: true };
const DEFAULT_POINTS: PointsByRank = {
  1: { KILL: 20, VITAL_KILL: 25, WOUND: 15 },
  2: { KILL: 15, VITAL_KILL: 20, WOUND: 10 },
  3: { KILL: 10, VITAL_KILL: 15, WOUND: 5 },
};

export default function ArcherTrainingRuleTemplateBuilder({ sessionId, templates }: {
  sessionId: string;
  templates: ArcherTrainingRuleTemplate[];
}) {
  const [templateId, setTemplateId] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [regulation, setRegulation] = useState<"amical" | "fed-fftl" | "fed-ffta">("amical");
  const [formatName, setFormatName] = useState("Free Format");
  const [maximumArrows, setMaximumArrows] = useState(3);
  const [maximumComponents, setMaximumComponents] = useState(3);
  const [scoreAggregation, setScoreAggregation] = useState<"first_hit" | "sum">("sum");
  const [spotCountingEnabled, setSpotCountingEnabled] = useState(false);
  const [zones, setZones] = useState<ZoneValues>(DEFAULT_ZONES);
  const [points, setPoints] = useState<PointsByRank>(DEFAULT_POINTS);
  const selectedZones = useMemo(() => (Object.keys(ZONE_LABELS) as ZoneCode[]).filter((code) => zones[code]), [zones]);

  function loadTemplate(id: string) {
    setTemplateId(id);
    const template = templates.find((item) => item.id === id);
    if (!template) {
      setTemplateName("");
      setRegulation("amical");
      setFormatName("Free Format");
      setMaximumArrows(3);
      setMaximumComponents(3);
      setScoreAggregation("sum");
      setSpotCountingEnabled(false);
      setZones(DEFAULT_ZONES);
      setPoints(DEFAULT_POINTS);
      return;
    }
    const snapshot = template.configuration_snapshot;
    const format = snapshot.configuration.shootingFormats?.[0];
    const category = snapshot.configuration.categories?.[0];
    const targetType = snapshot.configuration.targetTypes?.[0];
    const loadedZones = snapshot.configuration.targetZones.filter((zone) => !zone.isSpot && zone.code !== "MISS");
    const nextZones: ZoneValues = {
      KILL: loadedZones.some((zone) => zone.code === "KILL" || zone.code === "TWO_KILL"),
      VITAL_KILL: loadedZones.some((zone) => zone.code === "VITAL_KILL"),
      WOUND: loadedZones.some((zone) => zone.code === "WOUND" || zone.code === "WOUNDED"),
    };
    const nextPoints: PointsByRank = structuredClone(DEFAULT_POINTS);
    for (const zone of loadedZones) {
      const code = zone.code === "TWO_KILL" ? "KILL" : zone.code === "WOUNDED" ? "WOUND" : zone.code as ZoneCode;
      if (!(code in ZONE_LABELS)) continue;
      const rule = snapshot.configuration.scoringRules.find((item) => item.categoryId === category?.id && item.targetTypeId === targetType?.id && item.targetZoneId === zone.id);
      if (rule) nextPoints[1][code] = rule.points;
      for (const override of format?.arrowScoringOverrides ?? []) {
        if (override.targetZoneId === zone.id && override.shotNumber >= 1 && override.shotNumber <= 12) {
          nextPoints[override.shotNumber] ??= { ...DEFAULT_POINTS[3] };
          nextPoints[override.shotNumber][code] = override.points;
        }
      }
    }
    setTemplateName(template.template_name);
    setRegulation(template.regulation);
    setFormatName(format?.name ?? "Free Format");
    setMaximumArrows(format?.arrowsPerShootingUnit ?? 3);
    const maxComponents = format?.additionalRules?.maxComponents;
    setMaximumComponents(typeof maxComponents === "number" ? maxComponents : 3);
    setScoreAggregation(format?.scoreAggregation ?? "sum");
    setSpotCountingEnabled(format?.spotCounting.enabled ?? false);
    setZones(nextZones);
    setPoints(nextPoints);
  }

  const normalizedName = templateName.trim();
  const duplicateName = templates.some((template) => template.id !== templateId && template.template_name.trim() === normalizedName);
  const limitReached = templates.length >= 50;
  const canSave = normalizedName.length > 0 && normalizedName.length <= 120 && !duplicateName && (Boolean(templateId) || !limitReached) && selectedZones.length > 0;

  const snapshotDate = new Date().toISOString();
  const categoryId = "free-format-category";
  const targetTypeId = "free-format-target";
  const zonesSnapshot = [
    ...selectedZones.map((code, index) => ({ id: "free-zone-" + code.toLowerCase(), targetTypeId, code, name: ZONE_LABELS[code], order: index + 1, isSpot: false })),
    { id: "free-zone-miss", targetTypeId, code: "MISS", name: "Miss", order: selectedZones.length + 1, isSpot: false },
    ...(spotCountingEnabled ? [{ id: "free-zone-spot", targetTypeId, code: "SPOT", name: "Spot", order: selectedZones.length + 2, isSpot: true }] : []),
  ];
  const formatId = "free-format-shooting-format";
  const format = {
    id: formatId,
    code: "FREE_FORMAT",
    name: formatName.trim() || "Free Format",
    description: "Format personnel défini par l'Archer.",
    arrowsPerShootingUnit: maximumArrows,
    arrowsMode: "up_to" as const,
    stopAfterScoringHit: scoreAggregation === "first_hit",
    scoreAggregation,
    spotCounting: { enabled: spotCountingEnabled },
    arrowScoringOverrides: selectedZones.flatMap((code) => Array.from({ length: Math.max(0, maximumArrows - 1) }, (_, index) => ({
      shotNumber: index + 2,
      targetZoneId: "free-zone-" + code.toLowerCase(),
      points: points[index + 2]?.[code] ?? 0,
    }))),
    additionalRules: {
      maxComponents: maximumComponents,
      maxShootingUnits: maximumComponents,
      maxTotalArrows: maximumArrows,
      shootingUnitArrowDistribution: { singleUnit: maximumArrows, multipleUnits: 1 },
      componentArrowDistribution: { oneComponent: "up_to_format_maximum", multipleComponents: "one_arrow_per_component" },
    },
  };
  const snapshot: ActivityRulesetSnapshot = {
    id: "free-format-template-snapshot",
    courseId: "personal-template",
    rulesetId: templateId ? "personal-template-" + templateId : "personal-free-format",
    rulesetName: normalizedName || "Modèle Free Format",
    rulesetVersion: "1",
    ...(regulation === "amical" ? {} : { federationId: regulation }),
    capturedAt: snapshotDate,
    createdAt: snapshotDate,
    configuration: {
      categories: [{ id: categoryId, code: "ALL", name: "Toutes catégories" }],
      targetTypes: [{ id: targetTypeId, code: "TARGET", name: "Cible", category: "3d" }],
      targetConfigurations: [{ id: "free-target-configuration", targetTypeId, code: "STANDARD", name: "Cible standard" }],
      targetZones: zonesSnapshot,
      scoringRules: [
        ...selectedZones.map((code) => ({ id: "free-rule-" + code.toLowerCase(), categoryId, targetTypeId, targetZoneId: "free-zone-" + code.toLowerCase(), result: "hit" as const, points: points[1]?.[code] ?? 0 })),
        { id: "free-rule-miss", categoryId, targetTypeId, targetZoneId: "free-zone-miss", result: "miss" as const, points: 0 },
      ],
      shootingFormats: [format],
    },
  };

  return (
    <form action={async (formData) => {
      formData.set("session_id", sessionId);
      formData.set("template_name", normalizedName);
      formData.set("template_id", templateId);
      formData.set("regulation", regulation);
      formData.set("configuration_snapshot", JSON.stringify(snapshot));
      await saveArcherTrainingRuleTemplateAction(formData);
    }} className="min-w-0 w-full max-w-full space-y-4 overflow-x-hidden rounded-xl border border-slate-200 bg-white p-3 sm:p-5">
      <div>
        <h2 className="text-lg font-semibold">Mes formats de tir personnels</h2>
        <p className="mt-1 text-sm text-slate-600">Définissez simplement un format Free Format. Les catégories techniques et les types de cibles sont gérés automatiquement.</p>
      </div>
      <label className="block min-w-0 space-y-1 text-sm font-medium">Reprendre un modèle existant
        <select value={templateId} onChange={(event) => loadTemplate(event.target.value)} className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2">
          <option value="">Créer un nouveau format</option>
          {templates.map((template) => <option key={template.id} value={template.id}>{template.template_name}</option>)}
        </select>
      </label>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <label className="block min-w-0 space-y-1 text-sm font-medium">Nom du modèle
          <input required maxLength={120} value={templateName} onChange={(event) => setTemplateName(event.target.value)} className="w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2" placeholder="Ex. Mon format personnel"/>
        </label>
        <label className="block min-w-0 space-y-1 text-sm font-medium">Règlement associé
          <select value={regulation} onChange={(event) => setRegulation(event.target.value as typeof regulation)} className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2">
            <option value="amical">Amical</option><option value="fed-fftl">FFTL</option><option value="fed-ffta">FFTA</option>
          </select>
        </label>
        <label className="block min-w-0 space-y-1 text-sm font-medium">Nom du format
          <input required maxLength={80} value={formatName} onChange={(event) => setFormatName(event.target.value)} className="w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2"/>
        </label>
        <label className="block min-w-0 space-y-1 text-sm font-medium">Nombre maximal de flèches
          <input type="number" min={1} max={12} required value={maximumArrows} onChange={(event) => setMaximumArrows(Math.max(1, Math.min(12, Number(event.target.value) || 1)))} className="w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2"/>
        </label>
        <label className="block min-w-0 space-y-1 text-sm font-medium">Nombre maximal de composants par cible
          <input type="number" min={1} max={12} required value={maximumComponents} onChange={(event) => setMaximumComponents(Math.max(1, Math.min(12, Number(event.target.value) || 1)))} className="w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2"/>
        </label>
        <label className="block min-w-0 space-y-1 text-sm font-medium">Modalités de scoring
          <select value={scoreAggregation} onChange={(event) => setScoreAggregation(event.target.value as typeof scoreAggregation)} className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2">
            <option value="first_hit">Première flèche marquante</option><option value="sum">Addition des flèches</option>
          </select>
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={spotCountingEnabled} onChange={(event) => setSpotCountingEnabled(event.target.checked)}/> Activer le comptage de Spots</label>
      <section className="min-w-0 space-y-3 rounded-lg border border-slate-200 p-3">
        <div><h3 className="font-semibold">Zones marquantes</h3><p className="text-xs text-slate-500">Sélectionnez jusqu'à trois zones. Miss est toujours disponible et vaut zéro.</p></div>
        <div className="flex flex-wrap gap-4">
          {(Object.keys(ZONE_LABELS) as ZoneCode[]).map((code) => <label key={code} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={zones[code]} onChange={(event) => setZones((current) => ({ ...current, [code]: event.target.checked }))}/>{ZONE_LABELS[code]}</label>)}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <thead><tr><th className="p-2 text-left">Rang de flèche</th>{selectedZones.map((code) => <th key={code} className="p-2 text-left">{ZONE_LABELS[code]}</th>)}</tr></thead>
            <tbody>{Array.from({ length: maximumArrows }, (_, index) => index + 1).map((rank) => <tr key={rank} className="border-t border-slate-100"><th className="p-2 text-left">{rank}{rank === 1 ? "re" : "e"}</th>{selectedZones.map((code) => <td key={code} className="p-2"><input aria-label={`Points ${ZONE_LABELS[code]} flèche ${rank}`} type="number" min={0} max={1000} value={points[rank]?.[code] ?? 0} onChange={(event) => setPoints((current) => ({ ...current, [rank]: { ...(current[rank] ?? DEFAULT_POINTS[3]), [code]: Math.max(0, Number(event.target.value) || 0) } }))} className="w-20 rounded border border-slate-300 px-2 py-1"/></td>)}</tr>)}</tbody>
          </table>
        </div>
      </section>
      {selectedZones.length === 0 ? <p role="alert" className="text-sm text-red-700">Sélectionnez au moins une zone marquante.</p> : null}
      {duplicateName ? <p role="alert" className="text-sm text-red-700">Un modèle porte déjà ce nom dans votre bibliothèque.</p> : null}
      {limitReached && !templateId ? <p role="alert" className="text-sm text-amber-800">La bibliothèque contient déjà 50 modèles. Supprimez-en un pour en créer un nouveau.</p> : null}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
        <p className="text-xs text-slate-500">Le modèle reste privé à votre compte. Les parcours existants conservent leurs propres règles figées.</p>
        <button type="submit" disabled={!canSave} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">Enregistrer le format</button>
      </div>
    </form>
  );
}
