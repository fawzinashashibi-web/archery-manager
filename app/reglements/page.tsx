"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { Ruleset, RulesetCategory, ScoringRule, ShootingFormat, ShootingScoreOverride, TargetConfiguration, TargetType, TargetZone } from "@/lib/models";
import { getRulesetData, saveRuleset, deleteRuleset, saveRulesetCategory, deleteRulesetCategory, saveScoringRule, deleteScoringRule, saveTargetType, deleteTargetType, saveTargetConfiguration, deleteTargetConfiguration, saveTargetZone, deleteTargetZone, saveShootingFormat, deleteShootingFormat } from "@/lib/data/ruleset-service";
import { createMediaObjectUrl, deleteUnreferencedMediaAssets, importImageFile } from "@/lib/data/media-service";
import type { RulesetData } from "@/lib/data/ruleset-service";

/**
 * Génère un UUID compatible avec les navigateurs mobiles en HTTP local.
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


type Tab = "rulesets" | "categories" | "targets" | "zones" | "formats";
const tabs: Array<{ id: Tab; label: string }> = [
  { id: "rulesets", label: "Règlements" },
  { id: "categories", label: "Catégories" },
  { id: "targets", label: "Types et configurations de cibles" },
  { id: "zones", label: "Zones et barèmes" },
  { id: "formats", label: "Formats de tir" },
];
const emptyData: RulesetData = { rulesets: [], categories: [], equipmentRules: [], scoringRules: [], shootingFormats: [], targetTypes: [], targetConfigurations: [], targetZones: [] };
const now = () => new Date().toISOString();
const id = () => createCompatibleId();
const initialRuleset = (): Ruleset => ({ id: "", name: "", type: "custom", status: "draft", version: "1.0", createdAt: "" });
const initialCategory = (): RulesetCategory => ({ id: "", rulesetId: "", code: "", name: "", isActive: true, createdAt: "" });
const initialType = (): TargetType => ({ id: "", code: "", name: "", category: "3d", isActive: true, createdAt: "" });
const initialConfig = (): TargetConfiguration => ({ id: "", targetTypeId: "", code: "", name: "", isActive: true, createdAt: "" });
const initialZone = (): TargetZone => ({ id: "", targetTypeId: "", code: "", name: "", order: 1, createdAt: "" });
const initialRule = (): ScoringRule => ({ id: "", rulesetId: "", categoryId: "", targetTypeId: "", targetZoneId: "", points: 0, createdAt: "" });
const initialFormat = (): ShootingFormat => ({ id: "", rulesetId: "", code: "", name: "", arrowsPerShootingUnit: 1, arrowsMode: "fixed", stopAfterScoringHit: false, scoreAggregation: "sum", spotCounting: { enabled: false }, isActive: true, createdAt: "" });

function Button({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} className={`rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50 ${props.className ?? "border border-slate-300 bg-white hover:bg-slate-50"}`}>{children}</button>;
}
function Input(props: React.InputHTMLAttributes<HTMLInputElement>) { return <input {...props} className={`w-full rounded-lg border border-slate-300 px-3 py-2 ${props.className ?? ""}`} />; }
function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) { return <select {...props} className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2 ${props.className ?? ""}`} />; }

export default function RulesetsPage() {
  const [data, setData] = useState<RulesetData>(emptyData);
  const [tab, setTab] = useState<Tab>("rulesets");
  const [selectedRulesetId, setSelectedRulesetId] = useState("");
  const [rulesetForm, setRulesetForm] = useState<Ruleset>(initialRuleset());
  const [categoryForm, setCategoryForm] = useState<RulesetCategory>(initialCategory());
  const [typeForm, setTypeForm] = useState<TargetType>(initialType());
  const [configForm, setConfigForm] = useState<TargetConfiguration>(initialConfig());
  const [zoneForm, setZoneForm] = useState<TargetZone>(initialZone());
  const [ruleForm, setRuleForm] = useState<ScoringRule>(initialRule());
  const [formatForm, setFormatForm] = useState<ShootingFormat>(initialFormat());
  const [overrideForm, setOverrideForm] = useState<ShootingScoreOverride>({ shotNumber: 1, targetZoneId: "", points: 0 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});

  async function reload() {
    const next = await getRulesetData();
    setData(next);
    if (!selectedRulesetId && next.rulesets[0]) setSelectedRulesetId(next.rulesets[0].id);
  }
  useEffect(() => {
    let active = true;
    void getRulesetData().then((next) => {
      if (!active) return;
      setData(next);
      setSelectedRulesetId(next.rulesets[0]?.id ?? "");
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Chargement impossible."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    const revokers: Array<() => void> = [];
    void Promise.all(data.targetConfigurations.filter((item) => item.imageAssetId).map(async (item) => {
      const result = await createMediaObjectUrl(item.imageAssetId!);
      if (!result) return [item.id, ""] as const;
      if (active) revokers.push(result.revoke);
      else result.revoke();
      return [item.id, result.url] as const;
    })).then((entries) => {
      if (active) setMediaUrls(Object.fromEntries(entries.filter(([, url]) => Boolean(url))));
    });
    return () => {
      active = false;
      revokers.forEach((revoke) => revoke());
    };
  }, [data.targetConfigurations]);

  const categories = useMemo(() => data.categories.filter((item) => item.rulesetId === selectedRulesetId), [data.categories, selectedRulesetId]);
  const rules = useMemo(() => data.scoringRules.filter((item) => item.rulesetId === selectedRulesetId), [data.scoringRules, selectedRulesetId]);
  const formats = useMemo(() => data.shootingFormats.filter((item) => item.rulesetId === selectedRulesetId), [data.shootingFormats, selectedRulesetId]);

  async function run(action: () => Promise<void>, success: string) {
    setSaving(true); setError(""); setMessage("");
    try { await action(); await reload(); setMessage(success); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "L'opération a échoué."); }
    finally { setSaving(false); }
  }
  function submit<T>(event: FormEvent, item: T, save: (value: T) => Promise<void>, reset: () => void, label: string) {
    event.preventDefault();
    const payload = { ...(item as object), id: (item as { id: string }).id || id(), createdAt: (item as { createdAt?: string }).createdAt || now() } as T;
    void run(async () => { await save(payload); reset(); }, label);
  }
  function editRuleset(item: Ruleset) { setRulesetForm(item); setSelectedRulesetId(item.id); }
  function editCategory(item: RulesetCategory) { setCategoryForm(item); setSelectedRulesetId(item.rulesetId); }
  function editType(item: TargetType) { setTypeForm(item); }
  function editConfig(item: TargetConfiguration) { setConfigForm(item); }
  function editZone(item: TargetZone) { setZoneForm(item); }
  function editRule(item: ScoringRule) { setRuleForm(item); }
  function editFormat(item: ShootingFormat) { setFormatForm(item); setSelectedRulesetId(item.rulesetId); }
  async function uploadConfigurationImage(file?: File) {
    if (!file) return;
    setError("");
    try {
      const asset = await importImageFile(file);
      setConfigForm((current) => ({ ...current, imageAssetId: asset.id, imageUrl: undefined }));
      setMessage("Image importée dans IndexedDB. Enregistrez la configuration pour l'associer.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Import d'image impossible."); }
  }

  if (loading) return <main className="mx-auto max-w-6xl p-6"><p>Chargement des règlements et configurations…</p></main>;
  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6 text-slate-900">
      <header><h1 className="text-3xl font-bold">Règlements et configurations de tir</h1><p className="mt-2 text-sm text-slate-600">Les références sont stockées hors connexion dans IndexedDB. Les instantanés déjà utilisés par les parcours restent inchangés.</p></header>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{message}</p>}
      <nav className="flex flex-wrap gap-2" aria-label="Configuration des règlements">
        {tabs.map((item) => <Button key={item.id} type="button" aria-pressed={tab === item.id} onClick={() => setTab(item.id)} className={tab === item.id ? "bg-slate-900 text-white" : undefined}>{item.label}</Button>)}
      </nav>

      {tab === "rulesets" && <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.8fr)]">
        <form className="space-y-3 rounded-xl border bg-white p-5" onSubmit={(event) => submit(event, rulesetForm, saveRuleset, () => setRulesetForm(initialRuleset()), "Règlement enregistré.")}>
          <h2 className="text-xl font-semibold">{rulesetForm.id ? "Modifier le règlement" : "Créer un règlement"}</h2>
          <Input required placeholder="Nom" value={rulesetForm.name} onChange={(e) => setRulesetForm({ ...rulesetForm, name: e.target.value })} />
          <div className="grid gap-3 sm:grid-cols-2"><Select value={rulesetForm.type} onChange={(e) => setRulesetForm({ ...rulesetForm, type: e.target.value as Ruleset["type"] })}><option value="official">Officiel</option><option value="custom">Personnalisé</option><option value="hybrid">Hybride</option></Select><Select value={rulesetForm.status} onChange={(e) => setRulesetForm({ ...rulesetForm, status: e.target.value as Ruleset["status"] })}><option value="draft">Brouillon</option><option value="active">Actif</option><option value="archived">Archivé</option></Select></div>
          <Input required placeholder="Version" value={rulesetForm.version} onChange={(e) => setRulesetForm({ ...rulesetForm, version: e.target.value })} />
          <Input placeholder="Identifiant de fédération (facultatif)" value={rulesetForm.federationId ?? ""} onChange={(e) => setRulesetForm({ ...rulesetForm, federationId: e.target.value || undefined })} />
          <textarea placeholder="Description" value={rulesetForm.description ?? ""} onChange={(e) => setRulesetForm({ ...rulesetForm, description: e.target.value || undefined })} className="w-full rounded-lg border border-slate-300 p-3" />
          <div className="grid gap-3 sm:grid-cols-2"><Input type="date" aria-label="Valide à partir du" value={rulesetForm.effectiveFrom ?? ""} onChange={(e) => setRulesetForm({ ...rulesetForm, effectiveFrom: e.target.value || undefined })} /><Input type="date" aria-label="Valide jusqu'au" value={rulesetForm.effectiveTo ?? ""} onChange={(e) => setRulesetForm({ ...rulesetForm, effectiveTo: e.target.value || undefined })} /></div>
          <Input type="url" placeholder="URL de la source officielle" value={rulesetForm.sourceUrl ?? ""} onChange={(e) => setRulesetForm({ ...rulesetForm, sourceUrl: e.target.value || undefined })} />
          <div className="flex gap-2"><Button disabled={saving} type="submit" className="bg-blue-700 text-white">Enregistrer</Button><Button type="button" onClick={() => setRulesetForm(initialRuleset())}>Effacer le formulaire</Button></div>
        </form>
        <div className="space-y-3">{data.rulesets.map((item) => <article key={item.id} className="rounded-xl border bg-white p-4"><div className="flex justify-between gap-3"><div><h3 className="font-semibold">{item.name} — v{item.version}</h3><p className="text-sm text-slate-600">{item.type} · {item.status}</p></div><div className="flex gap-2"><Button type="button" onClick={() => editRuleset(item)}>Modifier</Button><Button type="button" onClick={() => void run(() => deleteRuleset(item.id), "Règlement supprimé.")}>Supprimer</Button></div></div></article>)}{data.rulesets.length === 0 && <p className="rounded-xl border border-dashed p-5 text-sm text-slate-600">Aucun règlement. Les règles sportives doivent être saisies depuis une source vérifiée.</p>}</div>
      </section>}

      {tab === "categories" && <section className="space-y-5">
        <Select aria-label="Règlement sélectionné" value={selectedRulesetId} onChange={(e) => { setSelectedRulesetId(e.target.value); setCategoryForm({ ...initialCategory(), rulesetId: e.target.value }); }}><option value="">Sélectionner un règlement</option>{data.rulesets.map((item) => <option key={item.id} value={item.id}>{item.name} — v{item.version}</option>)}</Select>
        <form className="grid gap-3 rounded-xl border bg-white p-5 sm:grid-cols-2" onSubmit={(event) => submit(event, { ...categoryForm, rulesetId: selectedRulesetId }, saveRulesetCategory, () => setCategoryForm({ ...initialCategory(), rulesetId: selectedRulesetId }), "Catégorie enregistrée.")}>
          <h2 className="text-xl font-semibold sm:col-span-2">{categoryForm.id ? "Modifier la catégorie" : "Ajouter une catégorie"}</h2><Input required placeholder="Code stable" value={categoryForm.code} onChange={(e) => setCategoryForm({ ...categoryForm, code: e.target.value })} /><Input required placeholder="Nom" value={categoryForm.name} onChange={(e) => setCategoryForm({ ...categoryForm, name: e.target.value })} /><Input placeholder="Description" value={categoryForm.description ?? ""} onChange={(e) => setCategoryForm({ ...categoryForm, description: e.target.value || undefined })} /><div className="grid gap-3 sm:grid-cols-2"><Input type="date" aria-label="Catégorie valide à partir du" value={categoryForm.effectiveFrom ?? ""} onChange={(e) => setCategoryForm({ ...categoryForm, effectiveFrom: e.target.value || undefined })} /><Input type="date" aria-label="Catégorie valide jusqu'au" value={categoryForm.effectiveTo ?? ""} onChange={(e) => setCategoryForm({ ...categoryForm, effectiveTo: e.target.value || undefined })} /></div><label className="flex items-center gap-2"><input type="checkbox" checked={categoryForm.isActive} onChange={(e) => setCategoryForm({ ...categoryForm, isActive: e.target.checked })} />Catégorie active</label><Button disabled={!selectedRulesetId || saving} type="submit" className="bg-blue-700 text-white sm:col-span-2">Enregistrer</Button>
        </form>
        <div className="grid gap-3 md:grid-cols-2">{categories.map((item) => <article key={item.id} className="rounded-xl border bg-white p-4"><div className="flex justify-between gap-3"><div><h3 className="font-semibold">{item.name} <span className="text-xs text-slate-500">({item.code})</span></h3><p className="text-sm text-slate-600">{item.isActive ? "Active" : "Inactive"} {item.description ? `· ${item.description}` : ""}</p><p className="text-xs text-slate-500">Validité : {item.effectiveFrom ?? "sans début"} → {item.effectiveTo ?? "sans fin"}</p></div><div className="flex gap-2"><Button type="button" onClick={() => editCategory(item)}>Modifier</Button><Button type="button" onClick={() => void run(() => deleteRulesetCategory(item.id), "Catégorie supprimée.")}>Supprimer</Button></div></div></article>)}</div>
      </section>}

      {tab === "targets" && <section className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4"><p className="text-sm text-slate-600">Les photos locales sont conservées dans IndexedDB et intégrées aux instantanés des parcours.</p><Button type="button" disabled={saving} onClick={() => void run(async () => { await deleteUnreferencedMediaAssets(configForm.imageAssetId ? [configForm.imageAssetId] : []); }, "Photos non référencées nettoyées.")}>Nettoyer les photos orphelines</Button></div>
        <div className="grid gap-5 lg:grid-cols-2">
          <form className="space-y-3 rounded-xl border bg-white p-5" onSubmit={(event) => submit(event, typeForm, saveTargetType, () => setTypeForm(initialType()), "Type de cible enregistré.")}><h2 className="text-xl font-semibold">{typeForm.id ? "Modifier le type" : "Créer un type de cible"}</h2><Input required placeholder="Code" value={typeForm.code} onChange={(e) => setTypeForm({ ...typeForm, code: e.target.value })} /><Input required placeholder="Nom" value={typeForm.name} onChange={(e) => setTypeForm({ ...typeForm, name: e.target.value })} /><Select value={typeForm.category} onChange={(e) => setTypeForm({ ...typeForm, category: e.target.value as TargetType["category"] })}><option value="3d">3D</option><option value="paper">Papier</option><option value="other">Autre</option></Select><Input placeholder="Description" value={typeForm.description ?? ""} onChange={(e) => setTypeForm({ ...typeForm, description: e.target.value || undefined })} /><label className="flex items-center gap-2"><input type="checkbox" checked={typeForm.isActive} onChange={(e) => setTypeForm({ ...typeForm, isActive: e.target.checked })} />Actif</label><Button type="submit" disabled={saving} className="bg-blue-700 text-white">Enregistrer le type</Button></form>
          <div className="space-y-2">{data.targetTypes.map((item) => <article key={item.id} className="flex items-center justify-between gap-3 rounded-xl border bg-white p-3"><div><b>{item.name}</b><p className="text-xs text-slate-500">{item.code} · {item.category}</p></div><div className="flex gap-2"><Button type="button" onClick={() => editType(item)}>Modifier</Button><Button type="button" onClick={() => void run(() => deleteTargetType(item.id), "Type supprimé.")}>Supprimer</Button></div></article>)}</div>
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          <form className="space-y-3 rounded-xl border bg-white p-5" onSubmit={(event) => submit(event, configForm, saveTargetConfiguration, () => setConfigForm(initialConfig()), "Configuration enregistrée.")}><h2 className="text-xl font-semibold">{configForm.id ? "Modifier la configuration" : "Créer une configuration de cible"}</h2><Select required value={configForm.targetTypeId} onChange={(e) => setConfigForm({ ...configForm, targetTypeId: e.target.value })}><option value="">Type de cible</option>{data.targetTypes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select><Input required placeholder="Code" value={configForm.code} onChange={(e) => setConfigForm({ ...configForm, code: e.target.value })} /><Input required placeholder="Nom" value={configForm.name} onChange={(e) => setConfigForm({ ...configForm, name: e.target.value })} /><Input placeholder="Description" value={configForm.description ?? ""} onChange={(e) => setConfigForm({ ...configForm, description: e.target.value || undefined })} /><div className="grid grid-cols-3 gap-2"><Input type="number" min="0" step="any" aria-label="Largeur" placeholder="Largeur" value={configForm.width ?? ""} onChange={(e) => setConfigForm({ ...configForm, width: e.target.value ? Number(e.target.value) : undefined })} /><Input type="number" min="0" step="any" aria-label="Hauteur" placeholder="Hauteur" value={configForm.height ?? ""} onChange={(e) => setConfigForm({ ...configForm, height: e.target.value ? Number(e.target.value) : undefined })} /><Select aria-label="Unité" value={configForm.dimensionUnit ?? "cm"} onChange={(e) => setConfigForm({ ...configForm, dimensionUnit: e.target.value as TargetConfiguration["dimensionUnit"] })}><option value="mm">mm</option><option value="cm">cm</option><option value="m">m</option><option value="inch">inch</option></Select></div><div className="space-y-2"><p className="text-sm font-medium">Photo facultative</p><label className="inline-flex cursor-pointer items-center rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-sm hover:bg-amber-400 focus-within:outline-none focus-within:ring-2 focus-within:ring-amber-600 focus-within:ring-offset-2">Parcourir<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(e) => void uploadConfigurationImage(e.target.files?.[0])} /></label></div>{configForm.imageAssetId && <p className="text-xs text-slate-600">Image locale associée · <button type="button" className="underline" onClick={() => setConfigForm({ ...configForm, imageAssetId: undefined })}>retirer</button></p>}<label className="flex items-center gap-2"><input type="checkbox" checked={configForm.isActive} onChange={(e) => setConfigForm({ ...configForm, isActive: e.target.checked })} />Active</label><Button type="submit" disabled={saving} className="bg-blue-700 text-white">Enregistrer la configuration</Button></form>
          <div className="space-y-2">{data.targetConfigurations.map((item) => <article key={item.id} className="flex gap-3 rounded-xl border bg-white p-3">{mediaUrls[item.id] && <img src={mediaUrls[item.id]} alt="" className="h-16 w-16 rounded object-cover" />}{item.imageUrl && !mediaUrls[item.id] && <img src={item.imageUrl} alt="Illustration externe de la cible" className="h-16 w-16 rounded object-cover" />}<div className="min-w-0 flex-1"><b>{item.name}</b><p className="text-xs text-slate-500">{data.targetTypes.find((type) => type.id === item.targetTypeId)?.name} · {item.code}</p><div className="mt-2 flex gap-2"><Button type="button" onClick={() => editConfig(item)}>Modifier</Button><Button type="button" onClick={() => void run(() => deleteTargetConfiguration(item.id), "Configuration supprimée.")}>Supprimer</Button></div></div></article>)}</div>
        </div>
      </section>}

      {tab === "zones" && <section className="space-y-5">
        <div className="grid gap-5 lg:grid-cols-2">
          <form className="space-y-3 rounded-xl border bg-white p-5" onSubmit={(event) => submit(event, zoneForm, saveTargetZone, () => setZoneForm(initialZone()), "Zone enregistrée.")}><h2 className="text-xl font-semibold">{zoneForm.id ? "Modifier la zone" : "Ajouter une zone"}</h2><Select required value={zoneForm.targetTypeId} onChange={(e) => setZoneForm({ ...zoneForm, targetTypeId: e.target.value })}><option value="">Type de cible</option>{data.targetTypes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select><Input required placeholder="Code de zone" value={zoneForm.code} onChange={(e) => setZoneForm({ ...zoneForm, code: e.target.value })} /><Input required placeholder="Nom de zone" value={zoneForm.name} onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })} /><Input type="number" min="1" required aria-label="Ordre" value={zoneForm.order} onChange={(e) => setZoneForm({ ...zoneForm, order: Number(e.target.value) })} /><label className="flex items-center gap-2"><input type="checkbox" checked={zoneForm.isSpot ?? false} onChange={(e) => setZoneForm({ ...zoneForm, isSpot: e.target.checked })} />Zone spot</label><Button type="submit" disabled={saving} className="bg-blue-700 text-white">Enregistrer la zone</Button></form>
          <div className="space-y-2">{data.targetZones.map((item) => <article key={item.id} className="flex justify-between gap-3 rounded-xl border bg-white p-3"><div><b>{item.order}. {item.name}</b><p className="text-xs text-slate-500">{item.code} · {data.targetTypes.find((type) => type.id === item.targetTypeId)?.name}{item.isSpot ? " · spot" : ""}</p></div><div className="flex gap-2"><Button type="button" onClick={() => editZone(item)}>Modifier</Button><Button type="button" onClick={() => void run(() => deleteTargetZone(item.id), "Zone supprimée.")}>Supprimer</Button></div></article>)}</div>
        </div>
        <Select aria-label="Règlement du barème" value={selectedRulesetId} onChange={(e) => { setSelectedRulesetId(e.target.value); setRuleForm({ ...initialRule(), rulesetId: e.target.value }); }}><option value="">Sélectionner le règlement du barème</option>{data.rulesets.map((item) => <option key={item.id} value={item.id}>{item.name} — v{item.version}</option>)}</Select>
        <form className="grid gap-3 rounded-xl border bg-white p-5 sm:grid-cols-2" onSubmit={(event) => submit(event, { ...ruleForm, rulesetId: selectedRulesetId }, saveScoringRule, () => setRuleForm({ ...initialRule(), rulesetId: selectedRulesetId }), "Barème enregistré.")}><h2 className="text-xl font-semibold sm:col-span-2">{ruleForm.id ? "Modifier le barème" : "Ajouter une règle de score"}</h2><Select required value={ruleForm.categoryId} onChange={(e) => setRuleForm({ ...ruleForm, categoryId: e.target.value })}><option value="">Catégorie</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select><Select required value={ruleForm.targetTypeId} onChange={(e) => setRuleForm({ ...ruleForm, targetTypeId: e.target.value, targetZoneId: "" })}><option value="">Type de cible</option>{data.targetTypes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select><Select required value={ruleForm.targetZoneId} onChange={(e) => setRuleForm({ ...ruleForm, targetZoneId: e.target.value })}><option value="">Zone</option>{data.targetZones.filter((item) => item.targetTypeId === ruleForm.targetTypeId).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select><Input required type="number" step="any" aria-label="Points" value={ruleForm.points} onChange={(e) => setRuleForm({ ...ruleForm, points: Number(e.target.value) })} /><div className="grid gap-3 sm:grid-cols-2"><Input type="date" aria-label="Barème valide à partir du" value={ruleForm.effectiveFrom ?? ""} onChange={(e) => setRuleForm({ ...ruleForm, effectiveFrom: e.target.value || undefined })} /><Input type="date" aria-label="Barème valide jusqu'au" value={ruleForm.effectiveTo ?? ""} onChange={(e) => setRuleForm({ ...ruleForm, effectiveTo: e.target.value || undefined })} /></div><Button type="submit" disabled={!selectedRulesetId || saving} className="bg-blue-700 text-white sm:col-span-2">Enregistrer le barème</Button></form>
        <div className="grid gap-2 md:grid-cols-2">{rules.map((item) => <article key={item.id} className="flex justify-between rounded-xl border bg-white p-3"><div><p className="text-sm">{categories.find((c) => c.id === item.categoryId)?.name} · {data.targetTypes.find((t) => t.id === item.targetTypeId)?.name} · {data.targetZones.find((z) => z.id === item.targetZoneId)?.name}: <b>{item.points} pts</b></p><p className="mt-1 text-xs text-slate-500">Validité : {item.effectiveFrom ?? "sans début"} → {item.effectiveTo ?? "sans fin"}</p></div><div className="flex gap-2"><Button type="button" onClick={() => editRule(item)}>Modifier</Button><Button type="button" onClick={() => void run(() => deleteScoringRule(item.id), "Règle supprimée.")}>Supprimer</Button></div></article>)}</div>
      </section>}

      {tab === "formats" && <section className="space-y-5">
        <Select aria-label="Règlement du format" value={selectedRulesetId} onChange={(e) => { setSelectedRulesetId(e.target.value); setFormatForm({ ...initialFormat(), rulesetId: e.target.value }); }}><option value="">Sélectionner le règlement</option>{data.rulesets.map((item) => <option key={item.id} value={item.id}>{item.name} — v{item.version}</option>)}</Select>
        <form className="space-y-3 rounded-xl border bg-white p-5" onSubmit={(event) => submit(event, { ...formatForm, rulesetId: selectedRulesetId }, saveShootingFormat, () => setFormatForm({ ...initialFormat(), rulesetId: selectedRulesetId }), "Format enregistré.")}>
          <h2 className="text-xl font-semibold">{formatForm.id ? "Modifier le format" : "Créer un format de tir"}</h2><div className="grid gap-3 sm:grid-cols-2"><Input required placeholder="Code stable" value={formatForm.code} onChange={(e) => setFormatForm({ ...formatForm, code: e.target.value })} /><Input required placeholder="Nom" value={formatForm.name} onChange={(e) => setFormatForm({ ...formatForm, name: e.target.value })} /></div><Input placeholder="Description" value={formatForm.description ?? ""} onChange={(e) => setFormatForm({ ...formatForm, description: e.target.value || undefined })} /><div className="grid gap-3 sm:grid-cols-3"><label className="text-sm">Flèches par unité<Input className="mt-1" type="number" min="1" required value={formatForm.arrowsPerShootingUnit} onChange={(e) => setFormatForm({ ...formatForm, arrowsPerShootingUnit: Number(e.target.value) })} /></label><Select aria-label="Mode du nombre de flèches" value={formatForm.arrowsMode ?? "fixed"} onChange={(e) => setFormatForm({ ...formatForm, arrowsMode: e.target.value as ShootingFormat["arrowsMode"] })}><option value="fixed">Nombre fixe</option><option value="up_to">Jusqu?à ce nombre</option></Select><Select aria-label="Agrégation du score" value={formatForm.scoreAggregation} onChange={(e) => setFormatForm({ ...formatForm, scoreAggregation: e.target.value as ShootingFormat["scoreAggregation"] })}><option value="sum">Somme</option><option value="first_hit">Première flèche touchante (Animal Round)</option></Select></div><label className="flex items-center gap-2"><input type="checkbox" checked={formatForm.stopAfterScoringHit} onChange={(e) => setFormatForm({ ...formatForm, stopAfterScoringHit: e.target.checked })} />Arrêter après un impact marquant</label><div className="space-y-1"><label className="flex items-center gap-2"><input type="checkbox" checked={formatForm.spotCounting.enabled} onChange={(e) => setFormatForm({ ...formatForm, spotCounting: { ...formatForm.spotCounting, enabled: e.target.checked } })} />Utiliser les spots pour départager les égalités</label><p className="text-xs text-slate-500">Le nombre de spots reste toujours comptabilisé sur les feuilles de marque. Cette option concerne uniquement leur utilisation réglementaire pour le départage.</p></div><fieldset className="space-y-2 rounded-lg border p-3"><legend className="px-1 text-sm font-medium">Adaptations de points par flèche (facultatif)</legend>{(formatForm.arrowScoringOverrides ?? []).map((item, index) => <div key={`${item.shotNumber}-${item.targetZoneId}-${index}`} className="grid grid-cols-[1fr_2fr_1fr_auto] gap-2"><Input type="number" min="1" aria-label="Numéro de flèche" value={item.shotNumber} onChange={(e) => setFormatForm({ ...formatForm, arrowScoringOverrides: formatForm.arrowScoringOverrides?.map((row, i) => i === index ? { ...row, shotNumber: Number(e.target.value) } : row) })} /><Select aria-label="Zone de score" value={item.targetZoneId} onChange={(e) => setFormatForm({ ...formatForm, arrowScoringOverrides: formatForm.arrowScoringOverrides?.map((row, i) => i === index ? { ...row, targetZoneId: e.target.value } : row) })}><option value="">Zone</option>{data.targetZones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}</Select><Input type="number" step="any" aria-label="Points" value={item.points} onChange={(e) => setFormatForm({ ...formatForm, arrowScoringOverrides: formatForm.arrowScoringOverrides?.map((row, i) => i === index ? { ...row, points: Number(e.target.value) } : row) })} /><Button type="button" onClick={() => setFormatForm({ ...formatForm, arrowScoringOverrides: formatForm.arrowScoringOverrides?.filter((_, i) => i !== index) })}>×</Button></div>)}<div className="grid grid-cols-[1fr_2fr_1fr_auto] gap-2"><Input type="number" min="1" aria-label="Nouvelle flèche" value={overrideForm.shotNumber} onChange={(e) => setOverrideForm({ ...overrideForm, shotNumber: Number(e.target.value) })} /><Select aria-label="Nouvelle zone" value={overrideForm.targetZoneId} onChange={(e) => setOverrideForm({ ...overrideForm, targetZoneId: e.target.value })}><option value="">Zone</option>{data.targetZones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}</Select><Input type="number" step="any" aria-label="Nouveaux points" value={overrideForm.points} onChange={(e) => setOverrideForm({ ...overrideForm, points: Number(e.target.value) })} /><Button type="button" onClick={() => { if (overrideForm.targetZoneId) setFormatForm({ ...formatForm, arrowScoringOverrides: [...(formatForm.arrowScoringOverrides ?? []), overrideForm] }); }}>Ajouter</Button></div></fieldset><label className="flex items-center gap-2"><input type="checkbox" checked={formatForm.isActive} onChange={(e) => setFormatForm({ ...formatForm, isActive: e.target.checked })} />Format actif</label><Button disabled={!selectedRulesetId || saving} type="submit" className="bg-blue-700 text-white">Enregistrer le format</Button>
        </form>
        <div className="grid gap-3 md:grid-cols-2">{formats.map((item) => <article key={item.id} className="rounded-xl border bg-white p-4"><div className="flex justify-between gap-3"><div><h3 className="font-semibold">{item.name} <span className="text-xs text-slate-500">({item.code})</span></h3><p className="text-sm text-slate-600">{item.arrowsPerShootingUnit} flèche(s) · {item.scoreAggregation} · {item.isActive ? "actif" : "inactif"}</p></div><div className="flex gap-2"><Button type="button" onClick={() => editFormat(item)}>Modifier</Button><Button type="button" onClick={() => void run(() => deleteShootingFormat(item.id), "Format supprimé.")}>Supprimer</Button></div></div></article>)}</div>
      </section>}
    </main>
  );
}
