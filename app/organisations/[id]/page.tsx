
"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { federations, organizations as referenceOrganizations } from "@/lib/data/references";

type Organization = {
  id: string;
  name: string;
  shortName?: string;
  city?: string;
  countryCode: string;
  organizationType: string;
  legalStatus?: string;
  description?: string;
  isActive: boolean;
  createdAt: string;
};

type Affiliation = {
  id: string;
  organizationId: string;
  federationId: string;
  startDate: string;
  endDate?: string;
  status: "active" | "inactive" | "ended";
  createdAt: string;
};

function OrganizationDetail() {
  const params = useParams();
  const router = useRouter();
  const id = String(params.id);

  const [organization, setOrganization] = useState<Organization | null>(null);
  const [affiliations, setAffiliations] = useState<Affiliation[]>([]);
  const [federationId, setFederationId] = useState("");
  const [startDate, setStartDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [message, setMessage] = useState("");

  useEffect(() => {
    const savedOrganizations = JSON.parse(
      localStorage.getItem("organizations") || "[]"
    );
    const allOrganizations = [
      ...referenceOrganizations,
      ...savedOrganizations.filter(
        (item: Organization) =>
          !referenceOrganizations.some((ref) => ref.id === item.id)
      ),
    ];

    setOrganization(
      allOrganizations.find((item) => item.id === id) || null
    );

    const savedAffiliations = JSON.parse(
      localStorage.getItem("organizationFederationAffiliations") || "[]"
    );

    setAffiliations(
      savedAffiliations.filter(
        (item: Affiliation) => item.organizationId === id
      )
    );
  }, [id]);

  function saveOrganization() {
    if (!organization) return;

    const saved = JSON.parse(localStorage.getItem("organizations") || "[]");
    const updated = saved.filter(
      (item: Organization) => item.id !== organization.id
    );

    updated.push(organization);
    localStorage.setItem("organizations", JSON.stringify(updated));
    setMessage("Informations de l'organisation enregistrées.");
  }

  function addAffiliation() {
    if (!federationId) {
      setMessage("Sélectionnez une fédération.");
      return;
    }

    if (affiliations.some(
      (item) => item.federationId === federationId && item.status === "active"
    )) {
      setMessage("Cette affiliation est déjà active.");
      return;
    }

    const affiliation: Affiliation = {
      id: crypto.randomUUID(),
      organizationId: id,
      federationId,
      startDate,
      status: "active",
      createdAt: new Date().toISOString(),
    };

    const all = JSON.parse(
      localStorage.getItem("organizationFederationAffiliations") || "[]"
    );

    localStorage.setItem(
      "organizationFederationAffiliations",
      JSON.stringify([...all, affiliation])
    );

    setAffiliations((previous) => [...previous, affiliation]);
    setFederationId("");
    setMessage("Affiliation ajoutée.");
  }

  function endAffiliation(affiliationId: string) {
    const updated = affiliations.map((item) =>
      item.id === affiliationId
        ? {
            ...item,
            status: "ended" as const,
            endDate: new Date().toISOString().slice(0, 10),
          }
        : item
    );

    const all = JSON.parse(
      localStorage.getItem("organizationFederationAffiliations") || "[]"
    );

    const updatedAll = all.map((item: Affiliation) =>
      item.id === affiliationId
        ? updated.find((entry) => entry.id === affiliationId)
        : item
    );

    localStorage.setItem(
      "organizationFederationAffiliations",
      JSON.stringify(updatedAll)
    );

    setAffiliations(updated);
    setMessage("Affiliation terminée. Son historique est conservé.");
  }

  if (!organization) {
    return (
      <main className="p-8">
        <h1 className="text-2xl font-bold">Organisation introuvable</h1>
        <Link href="/organisations" className="text-blue-700">
          Retour aux organisations
        </Link>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900 md:p-10">
      <div className="mx-auto max-w-4xl">
        <Link href="/organisations" className="text-sm text-amber-700">
          ← Retour aux organisations
        </Link>

        <h1 className="mt-5 text-3xl font-bold">{organization.name}</h1>

        <section className="mt-6 rounded-xl bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold">Informations générales</h2>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium">
              Nom
              <input className="mt-2 w-full rounded-lg border p-3"
                value={organization.name}
                onChange={(e) => setOrganization({...organization, name: e.target.value})} />
            </label>
            <label className="text-sm font-medium">
              Nom abrégé
              <input className="mt-2 w-full rounded-lg border p-3"
                value={organization.shortName || ""}
                onChange={(e) => setOrganization({...organization, shortName: e.target.value})} />
            </label>
            <label className="text-sm font-medium">
              Ville
              <input className="mt-2 w-full rounded-lg border p-3"
                value={organization.city || ""}
                onChange={(e) => setOrganization({...organization, city: e.target.value})} />
            </label>
            <label className="text-sm font-medium">
              Pays
              <input maxLength={2} className="mt-2 w-full rounded-lg border p-3"
                value={organization.countryCode}
                onChange={(e) => setOrganization({...organization, countryCode: e.target.value.toUpperCase()})} />
            </label>
          </div>

          <label className="mt-4 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={organization.isActive}
              onChange={(e) => setOrganization({...organization, isActive: e.target.checked})} />
            Organisation active
          </label>

          <button onClick={saveOrganization}
            className="mt-5 rounded-lg bg-amber-500 px-5 py-3 font-semibold">
            Enregistrer les modifications
          </button>
        </section>

        <section className="mt-6 rounded-xl bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold">Affiliations fédérales</h2>
          <p className="mt-1 text-sm text-slate-500">
            Une organisation peut être affiliée à plusieurs fédérations.
          </p>

          <div className="mt-4 flex flex-wrap gap-3">
            <select value={federationId} onChange={(e) => setFederationId(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border p-3">
              <option value="">Choisir une fédération</option>
              {federations.filter((item) => item.isActive).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.abbreviation || item.name}
                </option>
              ))}
            </select>
            <input type="date" value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-lg border p-3" />
            <button onClick={addAffiliation}
              className="rounded-lg bg-slate-900 px-4 py-3 text-white">
              Ajouter
            </button>
          </div>

          <div className="mt-5 space-y-3">
            {affiliations.map((item) => {
              const federation = federations.find(
                (fed) => fed.id === item.federationId
              );
              return (
                <div key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
                  <div>
                    <p className="font-semibold">
                      {federation?.abbreviation || federation?.name || "Fédération inconnue"}
                    </p>
                    <p className="text-sm text-slate-500">
                      Depuis le {item.startDate}
                      {item.endDate ? ` — jusqu'au ${item.endDate}` : ""}
                    </p>
                    <p className="text-xs text-slate-500">
                      {item.status === "active" ? "Affiliation active" : "Affiliation terminée"}
                    </p>
                  </div>
                  {item.status === "active" && (
                    <button onClick={() => endAffiliation(item.id)}
                      className="text-sm text-red-600 hover:underline">
                      Terminer l'affiliation
                    </button>
                  )}
                </div>
              );
            })}
            {affiliations.length === 0 && (
              <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">
                Aucune affiliation fédérale enregistrée.
              </p>
            )}
          </div>
        </section>

        {message && (
          <p className="mt-5 rounded-lg bg-white p-4 text-sm">{message}</p>
        )}
      </div>
    </main>
  );
}

export default function OrganizationPage() {
  return (
    <Suspense fallback={<p className="p-8">Chargement...</p>}>
      <OrganizationDetail />
    </Suspense>
  );
}
