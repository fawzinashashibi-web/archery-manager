"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import type { Organization, OrganizationFederationAffiliation } from "@/lib/models";
import { federations } from "@/lib/data/references";
import {
  addOrganizationAffiliation,
  endOrganizationAffiliation,
  updateOrganizationAffiliationStartDate,
  getOrganization,
  listOrganizationAffiliations,
  updateOrganization,
} from "@/lib/data/organization-service";
import { createMediaObjectUrl, deleteMediaAssetIfUnreferenced, importImageFile } from "@/lib/data/media-service";

function localDateValue(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function OrganizationDetail() {
  const params = useParams();
  const id = String(params.id);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [affiliations, setAffiliations] = useState<OrganizationFederationAffiliation[]>([]);
  const [federationId, setFederationId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [editingAffiliationId, setEditingAffiliationId] = useState<string | null>(null);
  const [editingStartDate, setEditingStartDate] = useState("");
  const [message, setMessage] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([getOrganization(id), listOrganizationAffiliations(id)]).then(([found, rows]) => {
      if (!active) return;
      setOrganization(found ?? null);
      setAffiliations(rows);
      setStartDate(localDateValue());
    }).catch((error: unknown) => {
      if (active) setMessage(error instanceof Error ? error.message : "Chargement de l'organisation impossible.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    let active = true;
    let revoke: (() => void) | undefined;
    if (!organization?.logoMediaAssetId) return () => { active = false; };
    void createMediaObjectUrl(organization.logoMediaAssetId).then((resource) => {
      if (!resource) return;
      if (!active) {
        resource.revoke();
        return;
      }
      revoke = resource.revoke;
      setLogoUrl(resource.url);
    }).catch(() => {
      if (active) setLogoUrl("");
    });
    return () => {
      active = false;
      revoke?.();
    };
  }, [organization?.logoMediaAssetId]);

  async function handleLogoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const asset = await importImageFile(file);
      setOrganization((current) => current ? { ...current, logoMediaAssetId: asset.id } : current);
      setMessage("Logo chargé. Enregistrez les modifications pour l'associer à l'organisation.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Impossible de charger le logo.");
    }
  }

  async function saveOrganization() {
    if (!organization || saving) return;
    setSaving(true);
    try {
      const previous = await getOrganization(organization.id);
      const saved = await updateOrganization(organization);
      setOrganization(saved);
      if (previous?.logoMediaAssetId && previous.logoMediaAssetId !== saved.logoMediaAssetId) {
        try {
          await deleteMediaAssetIfUnreferenced(previous.logoMediaAssetId);
          setMessage("Informations de l'organisation et logo enregistrés.");
        } catch {
          setMessage("Organisation enregistrée. L'ancien fichier image n'a pas pu être nettoyé automatiquement.");
        }
      } else {
        setMessage("Informations de l'organisation et logo enregistrés.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Impossible d'enregistrer l'organisation.");
    } finally {
      setSaving(false);
    }
  }

  async function addAffiliation() {
    if (!federationId) {
      setMessage("Sélectionnez une fédération.");
      return;
    }
    try {
      const affiliation = await addOrganizationAffiliation(id, federationId, startDate);
      setAffiliations((previous) => [...previous, affiliation].sort((a, b) => (a.startDate ?? "").localeCompare(b.startDate ?? "")));
      setFederationId("");
      setMessage("Affiliation ajoutée.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Impossible d'ajouter l'affiliation.");
    }
  }

  function beginEditAffiliation(item: OrganizationFederationAffiliation) {
    setEditingAffiliationId(item.id);
    setEditingStartDate(item.startDate ?? "");
    setMessage("");
  }

  async function saveAffiliationDate(affiliationId: string) {
    try {
      const updated = await updateOrganizationAffiliationStartDate(affiliationId, editingStartDate);
      setAffiliations((previous) => previous.map((item) => item.id === affiliationId ? updated : item)
        .sort((a, b) => (a.startDate ?? "").localeCompare(b.startDate ?? "")));
      setEditingAffiliationId(null);
      setEditingStartDate("");
      setMessage("Date de début de l'affiliation modifiée.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Impossible de modifier la date de l'affiliation.");
    }
  }

  async function finishAffiliation(affiliationId: string) {
    try {
      const updated = await endOrganizationAffiliation(affiliationId);
      setAffiliations((previous) => previous.map((item) => item.id === affiliationId ? updated : item));
      setMessage("Affiliation terminée. Son historique est conservé.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Impossible de terminer l'affiliation.");
    }
  }

  if (loading) return <main className="p-8">Chargement de l&apos;organisation...</main>;
  if (!organization) {
    return <main className="p-8"><h1 className="text-2xl font-bold">Organisation introuvable</h1><Link href="/organisations" className="text-blue-700">Retour aux organisations</Link>{message && <p role="alert" className="mt-4">{message}</p>}</main>;
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900 md:p-10">
      <div className="mx-auto max-w-4xl">
        <Link href="/organisations" className="text-sm text-amber-700">← Retour aux organisations</Link>
        <h1 className="mt-5 text-3xl font-bold">{organization.name}</h1>
        <section className="mt-6 rounded-xl bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold">Informations générales</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium">Nom<input className="mt-2 w-full rounded-lg border p-3" value={organization.name} onChange={(e) => setOrganization({ ...organization, name: e.target.value })} /></label>
            <label className="text-sm font-medium">Nom abrégé<input className="mt-2 w-full rounded-lg border p-3" value={organization.shortName || ""} onChange={(e) => setOrganization({ ...organization, shortName: e.target.value })} /></label>
            <label className="text-sm font-medium">Ville<input className="mt-2 w-full rounded-lg border p-3" value={organization.city || ""} onChange={(e) => setOrganization({ ...organization, city: e.target.value })} /></label>
            <label className="text-sm font-medium">Pays<input maxLength={2} className="mt-2 w-full rounded-lg border p-3" value={organization.countryCode} onChange={(e) => setOrganization({ ...organization, countryCode: e.target.value.toUpperCase() })} /></label>
            <label className="text-sm font-medium">Type d&apos;organisation<select className="mt-2 w-full rounded-lg border p-3" value={organization.organizationType} onChange={(e) => setOrganization({ ...organization, organizationType: e.target.value })}><option value="club">Club</option><option value="compagnie_arc">Compagnie d&apos;arc</option><option value="association">Association</option><option value="other">Autre</option></select></label>
            <label className="text-sm font-medium">Statut juridique<input className="mt-2 w-full rounded-lg border p-3" value={organization.legalStatus || ""} onChange={(e) => setOrganization({ ...organization, legalStatus: e.target.value })} /></label>
          </div>
          <label className="mt-4 block text-sm font-medium">Description<textarea rows={3} className="mt-2 w-full rounded-lg border p-3" value={organization.description || ""} onChange={(e) => setOrganization({ ...organization, description: e.target.value })} /></label>
          <div className="mt-5 rounded-lg border border-slate-200 p-4">
            <label htmlFor="organization-logo" className="block text-sm font-medium">Logo de l&apos;organisation</label>
            <p className="mt-1 text-xs text-slate-500">Image JPEG, PNG, WebP ou GIF — 10 Mo maximum. Elle apparaîtra en haut à gauche des feuilles de marque.</p>
            <label htmlFor="organization-logo" className="mt-3 inline-flex cursor-pointer items-center rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-sm hover:bg-amber-400 focus-within:outline-none focus-within:ring-2 focus-within:ring-amber-600 focus-within:ring-offset-2">Parcourir</label>
            <input id="organization-logo" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(event) => void handleLogoChange(event)} className="sr-only" />
            {logoUrl && <img src={logoUrl} alt={organization.name} className="mt-4 h-20 w-20 rounded border object-contain p-1" />}
            {organization.logoMediaAssetId && <button type="button" onClick={() => { setLogoUrl(""); setOrganization((current) => current ? { ...current, logoMediaAssetId: undefined } : current); }} className="mt-3 text-sm text-red-700 underline">Retirer le logo</button>}
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={organization.isActive} onChange={(e) => setOrganization({ ...organization, isActive: e.target.checked })} />Organisation active</label>
          <button disabled={saving} onClick={() => void saveOrganization()} className="mt-5 rounded-lg bg-amber-500 px-5 py-3 font-semibold disabled:opacity-50">{saving ? "Enregistrement..." : "Enregistrer les modifications"}</button>
        </section>

        <section className="mt-6 rounded-xl bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold">Affiliations fédérales</h2>
          <p className="mt-1 text-sm text-slate-500">Une organisation peut être affiliée à plusieurs fédérations.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <select value={federationId} onChange={(e) => setFederationId(e.target.value)} className="min-w-0 flex-1 rounded-lg border p-3">
              <option value="">Choisir une fédération</option>
              {federations.filter((item) => item.isActive).map((item) => <option key={item.id} value={item.id}>{item.abbreviation || item.name}</option>)}
            </select>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="rounded-lg border p-3" />
            <button onClick={() => void addAffiliation()} className="rounded-lg border border-green-600 px-4 py-3 font-semibold text-green-700 hover:bg-green-50">Ajouter</button>
          </div>
          <div className="mt-5 space-y-3">
            {affiliations.map((item) => {
              const federation = federations.find((fed) => fed.id === item.federationId);
              return <div key={item.id} className="rounded-lg border p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold">{federation?.abbreviation || federation?.name || "Fédération inconnue"}</p>
                    <p className="text-sm text-slate-500">Depuis le {item.startDate || "date non renseignée"}{item.endDate ? " — jusqu'au " + item.endDate : ""}</p>
                    <p className="text-xs text-slate-500">{item.status === "active" ? "Affiliation active" : "Affiliation terminée"}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    <button type="button" onClick={() => beginEditAffiliation(item)} className="text-sm font-semibold text-yellow-700 hover:underline">Modifier</button>
                    {item.status === "active" && <button type="button" onClick={() => void finishAffiliation(item.id)} className="text-sm font-semibold text-red-600 hover:underline">Terminer l&apos;affiliation</button>}
                  </div>
                </div>
                {editingAffiliationId === item.id && (
                  <div className="mt-4 flex flex-wrap items-end gap-3 rounded-lg bg-slate-50 p-3">
                    <label className="text-sm font-medium">Date de début de l&apos;affiliation
                      <input type="date" value={editingStartDate} onChange={(event) => setEditingStartDate(event.target.value)} className="mt-1 block rounded-lg border p-2" />
                    </label>
                    <button type="button" onClick={() => void saveAffiliationDate(item.id)} disabled={!editingStartDate} className="rounded-lg bg-yellow-500 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50">Enregistrer</button>
                    <button type="button" onClick={() => { setEditingAffiliationId(null); setEditingStartDate(""); }} className="rounded-lg border px-4 py-2 text-sm">Annuler</button>
                  </div>
                )}
              </div>;
            })}
            {affiliations.length === 0 && <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">Aucune affiliation fédérale enregistrée.</p>}
          </div>
        </section>
        {message && <p role="status" className="mt-5 rounded-lg bg-white p-4 text-sm">{message}</p>}
      </div>
    </main>
  );
}

export default function OrganizationPage() {
  return <Suspense fallback={<p className="p-8">Chargement...</p>}><OrganizationDetail /></Suspense>;
}
