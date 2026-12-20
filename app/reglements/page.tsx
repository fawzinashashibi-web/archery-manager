
"use client";

import { useEffect, useState } from "react";

type Ruleset = {
  id: string;
  name: string;
  description?: string;
  type: "official" | "custom" | "hybrid";
  status: "draft" | "active" | "archived";
  federationId?: string;
  organizationId?: string;
  basedOnRulesetId?: string;
  version: string;
  effectiveFrom?: string;
  effectiveTo?: string;
  sourceUrl?: string;
  sourceLanguage?: string;
  createdAt: string;
  updatedAt?: string;
};

type RulesetCategory = {
  id: string;
  rulesetId: string;
  code: string;
  name: string;
  description?: string;
  criteria?: Record<string, unknown>;
  effectiveFrom?: string;
  effectiveTo?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
};

type TargetType = {
  id: string;
  code?: string;
  name: string;
  description?: string;
  category: "3d" | "paper" | "other";
  federationId?: string;
  rulesetId?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
};

type TargetZone = {
  id: string;
  targetTypeId: string;
  code: string;
  name: string;
  description?: string;
  isSpot?: boolean;
  order: number;
  createdAt: string;
  updatedAt?: string;
};

type ScoringRule = {
  id: string;
  rulesetId: string;
  categoryId: string;
  targetTypeId: string;
  targetZoneId: string;
  points: number;
  effectiveFrom?: string;
  effectiveTo?: string;
  createdAt: string;
  updatedAt?: string;
};

type ShootingFormat = {
  id: string;
  rulesetId: string;
  name: string;
  description?: string;
  arrowsPerTarget: number;
  arrowsMode: "fixed" | "up_to";
  stopAfterScoringHit: boolean;
  spotCountingEnabled: boolean;
  scoreOverrides: Array<{
    shotNumber: number;
    targetZoneId: string;
    points: number;
  }>;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
};

const KEYS = {
  rulesets: "archery-manager-rulesets",
  categories: "archery-manager-ruleset-categories",
  targetTypes: "archery-manager-target-types",
  zones: "archery-manager-target-zones",
  scoring: "archery-manager-scoring-rules",
  formats: "archery-manager-shooting-formats",
};

type Tab =
  | "rulesets"
  | "categories"
  | "targets"
  | "zones"
  | "scoring"
  | "formats";

const tabs: Array<{ id: Tab; label: string }> = [
  { id: "rulesets", label: "Règlements" },
  { id: "categories", label: "Catégories" },
  { id: "targets", label: "Types de cibles" },
  { id: "zones", label: "Zones" },
  { id: "scoring", label: "Barèmes" },
  { id: "formats", label: "Formats de tir" },
];

function readStorage<T>(key: string): T[] {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]") as T[];
  } catch {
    return [];
  }
}

function newId() {
  return crypto.randomUUID();
}

export default function RulesPage() {
  const [tab, setTab] = useState<Tab>("rulesets");
  const [rulesets, setRulesets] = useState<Ruleset[]>([]);
  const [categories, setCategories] = useState<RulesetCategory[]>([]);
  const [targetTypes, setTargetTypes] = useState<TargetType[]>([]);
  const [zones, setZones] = useState<TargetZone[]>([]);
  const [scoring, setScoring] = useState<ScoringRule[]>([]);
  const [formats, setFormats] = useState<ShootingFormat[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [rulesetId, setRulesetId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [targetTypeId, setTargetTypeId] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [points, setPoints] = useState("0");

  const [rulesetType, setRulesetType] =
    useState<Ruleset["type"]>("custom");
  const [rulesetStatus, setRulesetStatus] =
    useState<Ruleset["status"]>("draft");
  const [rulesetVersion, setRulesetVersion] = useState("1.0");

  const [formatArrows, setFormatArrows] = useState("3");
  const [formatArrowsMode, setFormatArrowsMode] =
    useState<"fixed" | "up_to">("up_to");
  const [formatStop, setFormatStop] = useState(false);
  const [formatSpots, setFormatSpots] = useState(false);
  const [formatOverrides, setFormatOverrides] = useState<
    ShootingFormat["scoreOverrides"]
  >([]);

  const [overrideShot, setOverrideShot] = useState("1");
  const [overrideZone, setOverrideZone] = useState("");
  const [overridePoints, setOverridePoints] = useState("0");

  useEffect(() => {
    setRulesets(readStorage<Ruleset>(KEYS.rulesets));
    setCategories(readStorage<RulesetCategory>(KEYS.categories));
    setTargetTypes(readStorage<TargetType>(KEYS.targetTypes));
    setZones(readStorage<TargetZone>(KEYS.zones));
    setScoring(readStorage<ScoringRule>(KEYS.scoring));

    // Compatibilité : une installation ancienne peut ne pas avoir cette clé.
    setFormats(readStorage<ShootingFormat>(KEYS.formats));
    setLoaded(true);
  }, []);

  function persist<T>(key: string, value: T[]) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function saveRulesets(value: Ruleset[]) {
    setRulesets(value);
    persist(KEYS.rulesets, value);
  }

  function saveCategories(value: RulesetCategory[]) {
    setCategories(value);
    persist(KEYS.categories, value);
  }

  function saveTargetTypes(value: TargetType[]) {
    setTargetTypes(value);
    persist(KEYS.targetTypes, value);
  }

  function saveZones(value: TargetZone[]) {
    setZones(value);
    persist(KEYS.zones, value);
  }

  function saveScoring(value: ScoringRule[]) {
    setScoring(value);
    persist(KEYS.scoring, value);
  }

  function saveFormats(value: ShootingFormat[]) {
    setFormats(value);
    persist(KEYS.formats, value);
  }

  function addRuleset() {
    if (!name.trim() || !rulesetVersion.trim()) return;

    const now = new Date().toISOString();
    const item: Ruleset = {
      id: newId(),
      name: name.trim(),
      description: description.trim() || undefined,
      type: rulesetType,
      status: rulesetStatus,
      version: rulesetVersion.trim(),
      createdAt: now,
    };

    saveRulesets([...rulesets, item]);
    setRulesetId(item.id);
    setName("");
    setDescription("");
    setRulesetVersion("1.0");
  }

  function addCategory() {
    if (!rulesetId || !name.trim()) return;

    const now = new Date().toISOString();
    const item: RulesetCategory = {
      id: newId(),
      rulesetId,
      code: name.trim().toUpperCase().replace(/\s+/g, "_"),
      name: name.trim(),
      isActive: true,
      createdAt: now,
    };

    saveCategories([...categories, item]);
    setCategoryId(item.id);
    setName("");
  }

  function addTargetType() {
    if (!name.trim()) return;

    const now = new Date().toISOString();
    const item: TargetType = {
      id: newId(),
      code: name.trim().toUpperCase().replace(/\s+/g, "_"),
      name: name.trim(),
      category: "3d",
      isActive: true,
      createdAt: now,
    };

    saveTargetTypes([...targetTypes, item]);
    setTargetTypeId(item.id);
    setName("");
  }

  function addZone() {
    if (!targetTypeId || !name.trim()) return;

    const now = new Date().toISOString();
    const item: TargetZone = {
      id: newId(),
      targetTypeId,
      code: name.trim().toUpperCase().replace(/\s+/g, "_"),
      name: name.trim(),
      order:
        zones.filter((zone) => zone.targetTypeId === targetTypeId).length +
        1,
      createdAt: now,
    };

    saveZones([...zones, item]);
    setZoneId(item.id);
    setName("");
  }

  function addScoringRule() {
    if (!rulesetId || !categoryId || !targetTypeId || !zoneId) return;

    const value = Number(points);
    if (!Number.isFinite(value)) return;

    const item: ScoringRule = {
      id: newId(),
      rulesetId,
      categoryId,
      targetTypeId,
      targetZoneId: zoneId,
      points: value,
      createdAt: new Date().toISOString(),
    };

    saveScoring([...scoring, item]);
    setPoints("0");
  }

  function addOverride() {
    if (!overrideZone) return;

    const shot = Number(overrideShot);
    const value = Number(overridePoints);

    if (
      !Number.isInteger(shot) ||
      shot < 1 ||
      !Number.isFinite(value)
    ) {
      return;
    }

    setFormatOverrides((previous) => [
      ...previous.filter(
        (item) =>
          !(
            item.shotNumber === shot &&
            item.targetZoneId === overrideZone
          )
      ),
      {
        shotNumber: shot,
        targetZoneId: overrideZone,
        points: value,
      },
    ]);
  }

  function addFormat() {
    if (!rulesetId || !name.trim()) return;

    const arrows = Number(formatArrows);
    if (!Number.isInteger(arrows) || arrows < 1 || arrows > 20) return;

    const now = new Date().toISOString();

    const item: ShootingFormat = {
      id: newId(),
      rulesetId,
      name: name.trim(),
      description: description.trim() || undefined,
      arrowsPerTarget: arrows,
      arrowsMode: formatArrowsMode,
      stopAfterScoringHit: formatStop,
      spotCountingEnabled: formatSpots,
      scoreOverrides: formatOverrides,
      isActive: true,
      createdAt: now,
    };

    saveFormats([...formats, item]);
    setName("");
    setDescription("");
    setFormatOverrides([]);
    setFormatArrows("3");
    setFormatStop(false);
    setFormatSpots(false);
  }

  function removeItem<T extends { id: string }>(
    items: T[],
    save: (value: T[]) => void,
    id: string
  ) {
    if (!window.confirm("Supprimer cet élément ?")) return;
    save(items.filter((item) => item.id !== id));
  }

  const selectedRuleset = rulesets.find((item) => item.id === rulesetId);
  const selectedZones = zones.filter(
    (item) => item.targetTypeId === targetTypeId
  );

  if (!loaded) {
    return <main className="p-6">Chargement...</main>;
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">
          Règlements sportifs
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          Gestion des règlements, catégories, cibles, barèmes et formats de tir.
        </p>
      </div>

      <nav className="flex flex-wrap gap-2 border-b pb-3">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-lg px-3 py-2 text-sm ${
              tab === item.id
                ? "bg-blue-700 text-white"
                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <section className="rounded-xl border bg-white p-5 shadow-sm">
        {tab === "rulesets" && (
          <>
            <h2 className="text-lg font-semibold">Créer un règlement</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Nom du règlement"
                className="rounded-lg border p-2"
              />
              <input
                value={rulesetVersion}
                onChange={(event) => setRulesetVersion(event.target.value)}
                placeholder="Version"
                className="rounded-lg border p-2"
              />
              <select
                value={rulesetType}
                onChange={(event) =>
                  setRulesetType(event.target.value as Ruleset["type"])
                }
                className="rounded-lg border p-2"
              >
                <option value="official">Officiel</option>
                <option value="custom">Personnalisé</option>
                <option value="hybrid">Hybride</option>
              </select>
              <select
                value={rulesetStatus}
                onChange={(event) =>
                  setRulesetStatus(event.target.value as Ruleset["status"])
                }
                className="rounded-lg border p-2"
              >
                <option value="draft">Brouillon</option>
                <option value="active">Actif</option>
                <option value="archived">Archivé</option>
              </select>
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Description"
                className="rounded-lg border p-2 sm:col-span-2"
              />
            </div>
            <button
              onClick={addRuleset}
              className="mt-3 rounded-lg bg-blue-700 px-4 py-2 text-white"
            >
              Ajouter le règlement
            </button>
            <div className="mt-5 space-y-2">
              {rulesets.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                >
                  <div>
                    <p className="font-medium">{item.name}</p>
                    <p className="text-xs text-gray-500">
                      {item.type} · {item.status} · version {item.version}
                    </p>
                  </div>
                  <button
                    onClick={() =>
                      removeItem(rulesets, saveRulesets, item.id)
                    }
                    className="text-sm text-red-700"
                  >
                    Supprimer
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === "categories" && (
          <>
            <h2 className="text-lg font-semibold">Catégories</h2>
            <select
              value={rulesetId}
              onChange={(event) => setRulesetId(event.target.value)}
              className="mt-3 w-full rounded-lg border p-2"
            >
              <option value="">Choisir un règlement</option>
              {rulesets.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Nom de la catégorie"
              className="mt-3 w-full rounded-lg border p-2"
            />
            <button
              onClick={addCategory}
              className="mt-3 rounded-lg bg-blue-700 px-4 py-2 text-white"
            >
              Ajouter la catégorie
            </button>
            <div className="mt-5 space-y-2">
              {categories.map((item) => (
                <div
                  key={item.id}
                  className="flex justify-between rounded-lg border p-3"
                >
                  <span>{item.name}</span>
                  <button
                    onClick={() =>
                      removeItem(categories, saveCategories, item.id)
                    }
                    className="text-sm text-red-700"
                  >
                    Supprimer
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === "targets" && (
          <>
            <h2 className="text-lg font-semibold">Types de cibles</h2>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Nom du type de cible"
              className="mt-3 w-full rounded-lg border p-2"
            />
            <button
              onClick={addTargetType}
              className="mt-3 rounded-lg bg-blue-700 px-4 py-2 text-white"
            >
              Ajouter le type
            </button>
            <div className="mt-5 space-y-2">
              {targetTypes.map((item) => (
                <div
                  key={item.id}
                  className="flex justify-between rounded-lg border p-3"
                >
                  <span>{item.name}</span>
                  <button
                    onClick={() =>
                      removeItem(targetTypes, saveTargetTypes, item.id)
                    }
                    className="text-sm text-red-700"
                  >
                    Supprimer
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === "zones" && (
          <>
            <h2 className="text-lg font-semibold">Zones de cible</h2>
            <select
              value={targetTypeId}
              onChange={(event) => setTargetTypeId(event.target.value)}
              className="mt-3 w-full rounded-lg border p-2"
            >
              <option value="">Choisir un type de cible</option>
              {targetTypes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Nom de la zone"
              className="mt-3 w-full rounded-lg border p-2"
            />
            <button
              onClick={addZone}
              className="mt-3 rounded-lg bg-blue-700 px-4 py-2 text-white"
            >
              Ajouter la zone
            </button>
            <div className="mt-5 space-y-2">
              {zones.map((item) => (
                <div
                  key={item.id}
                  className="flex justify-between rounded-lg border p-3"
                >
                  <span>
                    {item.name} ({item.code})
                  </span>
                  <button
                    onClick={() => removeItem(zones, saveZones, item.id)}
                    className="text-sm text-red-700"
                  >
                    Supprimer
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === "scoring" && (
          <>
            <h2 className="text-lg font-semibold">Barèmes de points</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <select
                value={rulesetId}
                onChange={(event) => setRulesetId(event.target.value)}
                className="rounded-lg border p-2"
              >
                <option value="">Règlement</option>
                {rulesets.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              <select
                value={categoryId}
                onChange={(event) => setCategoryId(event.target.value)}
                className="rounded-lg border p-2"
              >
                <option value="">Catégorie</option>
                {categories
                  .filter((item) => item.rulesetId === rulesetId)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
              <select
                value={targetTypeId}
                onChange={(event) => setTargetTypeId(event.target.value)}
                className="rounded-lg border p-2"
              >
                <option value="">Type de cible</option>
                {targetTypes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              <select
                value={zoneId}
                onChange={(event) => setZoneId(event.target.value)}
                className="rounded-lg border p-2"
              >
                <option value="">Zone</option>
                {zones
                  .filter((item) => item.targetTypeId === targetTypeId)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
              <input
                type="number"
                value={points}
                onChange={(event) => setPoints(event.target.value)}
                placeholder="Points"
                className="rounded-lg border p-2"
              />
            </div>
            <button
              onClick={addScoringRule}
              className="mt-3 rounded-lg bg-blue-700 px-4 py-2 text-white"
            >
              Ajouter le barème
            </button>
            <div className="mt-5 space-y-2">
              {scoring.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap justify-between gap-2 rounded-lg border p-3"
                >
                  <span>
                    {item.points} points ·{" "}
                    {zones.find((zone) => zone.id === item.targetZoneId)
                      ?.name || item.targetZoneId}
                  </span>
                  <button
                    onClick={() =>
                      removeItem(scoring, saveScoring, item.id)
                    }
                    className="text-sm text-red-700"
                  >
                    Supprimer
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === "formats" && (
          <>
            <h2 className="text-lg font-semibold">Formats de tir</h2>
            <p className="mt-1 text-sm text-gray-600">
              Un règlement peut proposer plusieurs formats. Les paramètres
              seront copiés dans l’instantané du parcours.
            </p>

            <div className="mt-4 space-y-3">
              <select
                value={rulesetId}
                onChange={(event) => setRulesetId(event.target.value)}
                className="w-full rounded-lg border p-2"
              >
                <option value="">Choisir le règlement concerné</option>
                {rulesets.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} — {item.version}
                  </option>
                ))}
              </select>

              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Nom du format"
                className="w-full rounded-lg border p-2"
              />

              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Description facultative"
                className="w-full rounded-lg border p-2"
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">
                  Nombre maximal de flèches
                  <input
                    type="number"
                    min="1"
                    max="20"
                    value={formatArrows}
                    onChange={(event) => setFormatArrows(event.target.value)}
                    className="mt-1 w-full rounded-lg border p-2"
                  />
                </label>

                <label className="text-sm">
                  Mode de comptage
                  <select
                    value={formatArrowsMode}
                    onChange={(event) =>
                      setFormatArrowsMode(
                        event.target.value as "fixed" | "up_to"
                      )
                    }
                    className="mt-1 w-full rounded-lg border p-2"
                  >
                    <option value="fixed">Nombre fixe de flèches</option>
                    <option value="up_to">Jusqu’au nombre maximal</option>
                  </select>
                </label>
              </div>

              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={formatStop}
                  onChange={(event) => setFormatStop(event.target.checked)}
                />
                Arrêter le tir après le premier impact comptabilisé
              </label>

              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={formatSpots}
                  onChange={(event) => setFormatSpots(event.target.checked)}
                />
                Comptabiliser les spots comme départage
              </label>

              <div className="rounded-lg border p-3">
                <h3 className="font-medium">Barème spécifique au numéro de flèche</h3>
                <p className="mt-1 text-xs text-gray-500">
                  Facultatif. Une valeur définie ici remplace le barème général
                  pour la flèche et la zone concernées.
                </p>

                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  <input
                    type="number"
                    min="1"
                    value={overrideShot}
                    onChange={(event) => setOverrideShot(event.target.value)}
                    placeholder="N° flèche"
                    className="rounded-lg border p-2"
                  />
                  <select
                    value={overrideZone}
                    onChange={(event) => setOverrideZone(event.target.value)}
                    className="rounded-lg border p-2"
                  >
                    <option value="">Zone</option>
                    {zones.map((item) => (
                      <option key={item.id} value={item.code}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    value={overridePoints}
                    onChange={(event) => setOverridePoints(event.target.value)}
                    placeholder="Points"
                    className="rounded-lg border p-2"
                  />
                </div>

                <button
                  type="button"
                  onClick={addOverride}
                  className="mt-2 rounded-lg border px-3 py-2 text-sm"
                >
                  Ajouter cette valeur
                </button>

                {formatOverrides.length > 0 && (
                  <ul className="mt-3 space-y-1 text-sm">
                    {formatOverrides.map((item, index) => (
                      <li
                        key={`${item.shotNumber}-${item.targetZoneId}-${index}`}
                        className="flex justify-between"
                      >
                        Flèche {item.shotNumber} · {item.targetZoneId} :{" "}
                        {item.points} points
                        <button
                          type="button"
                          onClick={() =>
                            setFormatOverrides((previous) =>
                              previous.filter((_, i) => i !== index)
                            )
                          }
                          className="text-red-700"
                        >
                          Retirer
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <button
                type="button"
                onClick={addFormat}
                className="rounded-lg bg-blue-700 px-4 py-2 text-white"
              >
                Enregistrer le format
              </button>
            </div>

            <div className="mt-6 space-y-2">
              {formats.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border p-3"
                >
                  <div className="flex flex-wrap justify-between gap-2">
                    <div>
                      <p className="font-semibold">{item.name}</p>
                      <p className="text-xs text-gray-500">
                        {rulesets.find((r) => r.id === item.rulesetId)?.name ||
                          "Règlement inconnu"}{" "}
                        · {item.arrowsPerTarget} flèche(s) ·{" "}
                        {item.arrowsMode === "fixed" ? "fixe" : "maximum"}
                      </p>
                      {item.description && (
                        <p className="mt-1 text-sm text-gray-600">
                          {item.description}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-gray-500">
                        Arrêt après impact : {item.stopAfterScoringHit ? "oui" : "non"}
                        {" · "}
                        Spots : {item.spotCountingEnabled ? "oui" : "non"}
                      </p>
                    </div>
                    <button
                      onClick={() =>
                        removeItem(formats, saveFormats, item.id)
                      }
                      className="text-sm text-red-700"
                    >
                      Supprimer
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </main>
  );
}
