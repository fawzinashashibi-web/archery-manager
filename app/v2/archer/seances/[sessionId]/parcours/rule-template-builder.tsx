"use client";

import { useEffect, useMemo, useState } from "react";
import type { ActivityRulesetSnapshot } from "@/lib/models";
import { createTrainingPresetRulesetSnapshot, type TrainingCourseRulePreset } from "@/lib/v2/archer/training-course-draft";
import type { ArcherTrainingRuleTemplate } from "@/lib/v2/archer/rule-template-service";
import { saveArcherTrainingRuleTemplateAction } from "./rule-template-actions";

function createTemplateUuid() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

type SourceKind = "standard" | "existing" | "new";
const STANDARD_MODELS: Array<{ value: TrainingCourseRulePreset; label: string }> = [
  { value: "animal-round", label: "Animal Round" },
  { value: "two-shoot-fftl", label: "Two-shoot FFTL" },
  { value: "two-shoot-ffta", label: "Two-shoot FFTA" },
];

function createNewFormatBase(maximumArrows: number, scoreAggregation: "first_hit" | "sum", spotCountingEnabled: boolean): ActivityRulesetSnapshot {
  const snapshot = createTrainingPresetRulesetSnapshot("two-shoot-fftl", "personal-format-library");
  const format = snapshot.configuration.shootingFormats?.[0];
  if (!format) throw new Error("Le modèle de départ du nouveau format est indisponible.");
  const maxComponents = Math.min(maximumArrows, 20);
  snapshot.rulesetName = "Libre / Custom";
  snapshot.rulesetId = "personal-free-format";
  snapshot.federationId = undefined;
  snapshot.configuration.shootingFormats = [{
    ...format,
    id: "free-format-shooting-format",
    code: "FREE_FORMAT",
    name: "Nouveau format",
    description: "Format personnel créé librement.",
    arrowsPerShootingUnit: maximumArrows,
    arrowsMode: "up_to",
    stopAfterScoringHit: scoreAggregation === "first_hit",
    scoreAggregation,
    spotCounting: { enabled: spotCountingEnabled },
    arrowScoringOverrides: [],
    additionalRules: {
      maxComponents,
      maxShootingUnits: maxComponents,
      maxTotalArrows: maximumArrows,
      shootingUnitArrowDistribution: { singleUnit: maximumArrows, multipleUnits: 1 },
      componentArrowDistribution: { oneComponent: "up_to_format_maximum", multipleComponents: "one_arrow_per_component" },
    },
  }];
  return snapshot;
}

export default function ArcherTrainingRuleTemplateBuilder({ sessionId, templates }: {
  sessionId: string;
  templates: ArcherTrainingRuleTemplate[];
}) {
  const [sourceKind, setSourceKind] = useState<SourceKind>("standard");
  const [sourceId, setSourceId] = useState<TrainingCourseRulePreset | string>("animal-round");
  const [formatName, setFormatName] = useState("");
  const [maximumArrows, setMaximumArrows] = useState(3);
  const [scoreAggregation, setScoreAggregation] = useState<"first_hit" | "sum">("sum");
  const [spotCountingEnabled, setSpotCountingEnabled] = useState(false);
  const [points, setPoints] = useState<Record<string, Record<number, number>>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const baseSnapshot = useMemo((): ActivityRulesetSnapshot | null => {
    if (sourceKind === "standard") {
      const preset = STANDARD_MODELS.find((item) => item.value === sourceId)?.value;
      return preset ? createTrainingPresetRulesetSnapshot(preset, "personal-format-library") : null;
    }
    if (sourceKind === "existing") {
      const template = templates.find((item) => item.id === sourceId);
      return template ? structuredClone(template.configuration_snapshot) : null;
    }
    return createNewFormatBase(maximumArrows, scoreAggregation, false);
  }, [sourceKind, sourceId, templates, maximumArrows, scoreAggregation, spotCountingEnabled]);

  const sourceFormat = baseSnapshot?.configuration.shootingFormats?.[0];
  const scoringZones = (baseSnapshot?.configuration.targetZones ?? []).filter((zone) =>
    !zone.isSpot && zone.code.trim().toUpperCase() !== "MISS" && typeof zone.id === "string"
  );
  const arrowsForPoints = sourceKind === "new" ? maximumArrows : Math.max(1, sourceFormat?.arrowsPerShootingUnit ?? 1);
  const regulation = "amical";

  useEffect(() => {
    if (!baseSnapshot || !sourceFormat) {
      setPoints({});
      return;
    }
    const categoryId = baseSnapshot.configuration.categories?.[0]?.id;
    const targetTypeId = baseSnapshot.configuration.targetTypes?.[0]?.id;
    const next: Record<string, Record<number, number>> = {};
    for (const zone of scoringZones) {
      if (!zone.id) continue;
      const base = baseSnapshot.configuration.scoringRules.find((rule) =>
        rule.categoryId === categoryId && rule.targetTypeId === targetTypeId && rule.targetZoneId === zone.id
      )?.points ?? 0;
      const ranks: Record<number, number> = { 1: base };
      for (let rank = 2; rank <= arrowsForPoints; rank += 1) {
        ranks[rank] = sourceFormat.arrowScoringOverrides?.find((item) =>
          item.targetZoneId === zone.id && item.shotNumber === rank
        )?.points ?? base;
      }
      next[zone.id] = ranks;
    }
    setPoints(next);
    if (!formatName.trim()) setFormatName(sourceFormat.name);
    setError("");
  // scoringZones and sourceFormat are derived from the memoized snapshot.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseSnapshot, formatName]);

  const normalizedName = formatName.trim();
  const duplicateName = templates.some((template) => template.template_name.trim().toLocaleLowerCase("fr") === normalizedName.toLocaleLowerCase("fr"));
  const limitReached = templates.length >= 50;
  const canSave = Boolean(baseSnapshot && sourceFormat && normalizedName.length > 0 && normalizedName.length <= 120 && !duplicateName && !limitReached);

  function changeSourceKind(next: SourceKind) {
    setSourceKind(next);
    if (next === "standard") setSourceId("animal-round");
    else if (next === "existing") setSourceId(templates[0]?.id ?? "");
    else setSourceId("new-format");
    setFormatName("");
  }

  function buildSnapshot(): ActivityRulesetSnapshot {
    if (!baseSnapshot || !sourceFormat) throw new Error("Choisissez un modèle de départ.");
    const createdAt = new Date().toISOString();
    const categoryId = baseSnapshot.configuration.categories?.[0]?.id;
    const targetTypeId = baseSnapshot.configuration.targetTypes?.[0]?.id;
    const nextRules = baseSnapshot.configuration.scoringRules.map((rule) => {
      const zone = scoringZones.find((item) => item.id === rule.targetZoneId);
      if (!zone || rule.categoryId !== categoryId || rule.targetTypeId !== targetTypeId) return rule;
      return { ...rule, points: points[zone.id!]?.[1] ?? rule.points };
    });
    const nextOverrides = scoringZones.flatMap((zone) =>
      Array.from({ length: Math.max(0, arrowsForPoints - 1) }, (_, index) => ({
        shotNumber: index + 2,
        targetZoneId: zone.id!,
        points: points[zone.id!]?.[index + 2] ?? points[zone.id!]?.[1] ?? 0,
      }))
    );
    const format = {
      ...sourceFormat,
      name: normalizedName,
      description: sourceKind === "new" ? "Format personnel défini librement." : "Format personnel dérivé d'un modèle existant.",
      arrowScoringOverrides: nextOverrides,
      ...(sourceKind === "new" ? { spotCounting: { enabled: spotCountingEnabled } } : {}),
    };
    return {
      ...structuredClone(baseSnapshot),
      id: createTemplateUuid(),
      courseId: "personal-format-library",
      rulesetId: "personal-format-" + createTemplateUuid(),
      rulesetName: "Libre / Custom",
      rulesetVersion: "1",
      federationId: undefined,
      capturedAt: createdAt,
      createdAt,
      configuration: {
        ...structuredClone(baseSnapshot.configuration),
        scoringRules: nextRules,
        shootingFormats: [format],
      },
    };
  }

  return (
    <form action={async (formData) => {
      setSaving(true);
      setError("");
      try {
        const snapshot = buildSnapshot();
        formData.set("session_id", sessionId);
        formData.set("template_name", normalizedName);
        formData.set("template_id", "");
        formData.set("regulation", regulation);
        formData.set("configuration_snapshot", JSON.stringify(snapshot));
        await saveArcherTrainingRuleTemplateAction(formData);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Impossible d'enregistrer ce format.");
        setSaving(false);
      }
    }} className="min-w-0 w-full max-w-full space-y-4 overflow-x-hidden rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <div>
        <h2 className="text-lg font-semibold">Créer un format de parcours</h2>
        <p className="mt-1 text-sm text-slate-600">Choisissez une base. Les règles de comptabilisation d’un modèle hérité sont conservées ; vous pouvez adapter son barème par zone et par rang de flèche.</p>
      </div>
      <label className="block min-w-0 space-y-1 text-sm font-medium">Reprendre un modèle existant
        <select value={sourceKind} onChange={(event) => changeSourceKind(event.target.value as SourceKind)} className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2">
          <option value="standard">Modèle standard</option>
          <option value="existing">Format existant</option>
          <option value="new">Nouveau Format</option>
        </select>
      </label>
      <label className="block min-w-0 space-y-1 text-sm font-medium">Nom du format
        <span className="block text-xs font-normal text-slate-500">Choisissez le modèle source à reprendre.</span>
        <select size={sourceKind === "existing" ? 4 : 1} value={String(sourceId)} onChange={(event) => { setSourceId(event.target.value); setFormatName(""); }} className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2">
          {sourceKind === "standard" ? STANDARD_MODELS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>) : null}
          {sourceKind === "existing" ? templates.map((item) => <option key={item.id} value={item.id}>{item.template_name}</option>) : null}
          {sourceKind === "new" ? <option value="new-format">Nouveau format</option> : null}
        </select>
        {sourceKind === "existing" && templates.length === 0 ? <span className="text-xs font-normal text-slate-500">La bibliothèque ne contient encore aucun format.</span> : null}
      </label>
      <label className="block min-w-0 space-y-1 text-sm font-medium">Nom du format
        <input required maxLength={120} value={formatName} onChange={(event) => setFormatName(event.target.value)} className="w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2" placeholder="Ex. Mon format personnel"/>
      </label>
      {sourceKind === "new" ? (
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <label className="block min-w-0 space-y-1 text-sm font-medium">Nombre maximal de flèches tirées
            <input type="number" min={1} max={12} required value={maximumArrows} onChange={(event) => setMaximumArrows(Math.max(1, Math.min(12, Number(event.target.value) || 1)))} className="w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2"/>
          </label>
          <label className="block min-w-0 space-y-1 text-sm font-medium">Mode de marquage des points
            <select value={scoreAggregation} onChange={(event) => setScoreAggregation(event.target.value as typeof scoreAggregation)} className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="first_hit">Première flèche marquante</option>
              <option value="sum">Addition des flèches</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={spotCountingEnabled} onChange={(event) => setSpotCountingEnabled(event.target.checked)}/> Activer le comptage des Spots</label>
        </div>
      ) : sourceFormat ? (
        <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
          Règle héritée : {sourceFormat.scoreAggregation === "first_hit" ? "première flèche marquante" : "addition des flèches"} · {sourceFormat.arrowsPerShootingUnit} flèche(s) maximum par unité. Ces paramètres sont conservés.
        </p>
      ) : null}
      <section className="min-w-0 space-y-3 rounded-lg border border-slate-200 p-3">
        <div><h3 className="font-semibold">Barème par zone et rang de flèche</h3><p className="text-xs text-slate-500">Les règles de comptabilisation héritées ne changent pas. Ajustez uniquement les points attribués à chaque zone et à chaque flèche.</p></div>
        {!baseSnapshot || scoringZones.length === 0 ? <p className="text-sm text-slate-500">Sélectionnez un modèle disponible pour afficher son barème.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-sm">
              <thead><tr><th className="p-2 text-left">Rang de flèche</th>{scoringZones.map((zone) => <th key={zone.id} className="p-2 text-left">{zone.name}</th>)}</tr></thead>
              <tbody>{Array.from({ length: arrowsForPoints }, (_, index) => index + 1).map((rank) => <tr key={rank} className="border-t border-slate-100"><th className="p-2 text-left">{rank}{rank === 1 ? "re" : "e"}</th>{scoringZones.map((zone) => <td key={zone.id} className="p-2"><input aria-label={`Points ${zone.name} flèche ${rank}`} type="number" min={0} max={1000} value={points[zone.id!]?.[rank] ?? 0} onChange={(event) => setPoints((current) => ({ ...current, [zone.id!]: { ...(current[zone.id!] ?? {}), [rank]: Math.max(0, Number(event.target.value) || 0) } }))} className="w-20 rounded border border-slate-300 px-2 py-1"/></td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
      </section>
      {duplicateName ? <p role="alert" className="text-sm text-red-700">Un format porte déjà ce nom dans votre bibliothèque.</p> : null}
      {limitReached ? <p role="alert" className="text-sm text-amber-800">La bibliothèque contient déjà 50 formats. Supprimez-en un pour en créer un nouveau.</p> : null}
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
        <p className="text-xs text-slate-500">Le format enregistré est personnel, privé et indépendant de sa base. Les parcours existants conservent leurs propres règles figées.</p>
        <button type="submit" disabled={!canSave || saving || (sourceKind === "existing" && !templates.some((item) => item.id === sourceId))} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">{saving ? "Enregistrement…" : "Enregistrer le format"}</button>
      </div>
    </form>
  );
}
