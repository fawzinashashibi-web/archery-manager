
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { organizations as referenceOrganizations } from "@/lib/data/references";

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

const typeLabels: Record<string, string> = {
  club: "Club",
  compagnie_arc: "Compagnie d'arc",
  association: "Association",
  other: "Autre",
};

export default function OrganizationsPage() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const stored = JSON.parse(
        localStorage.getItem("organizations") || "[]"
      );

      const saved = Array.isArray(stored) ? stored : [];

      const merged = [
        ...referenceOrganizations,
        ...saved.filter(
          (item: Organization) =>
            !referenceOrganizations.some(
              (reference) => reference.id === item.id
            )
        ),
      ];

      setOrganizations(merged);
    } catch {
      setOrganizations(referenceOrganizations);
    } finally {
      setLoaded(true);
    }
  }, []);

  if (!loaded) {
    return (
      <main className="min-h-screen bg-slate-100 p-8">
        Chargement des organisations...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900 md:p-10">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/"
          className="text-sm text-amber-700 hover:underline"
        >
          ← Retour au tableau de bord
        </Link>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-amber-600">
              ARCHERY MANAGER
            </p>
            <h1 className="mt-2 text-3xl font-bold">
              Organisations
            </h1>
            <p className="mt-2 text-slate-500">
              Clubs, compagnies et autres structures.
            </p>
          </div>

          <Link
            href="/organisations/nouvelle"
            className="rounded-lg bg-amber-500 px-5 py-3 font-semibold text-slate-950"
          >
            + Ajouter une organisation
          </Link>
        </div>

        <div className="mt-8 rounded-xl bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">
            Nombre total d'organisations
          </p>
          <p className="mt-1 text-3xl font-bold">
            {organizations.length}
          </p>
        </div>

        <div className="mt-6 space-y-3">
          {organizations.map((organization) => (
            <article
              key={organization.id}
              className="rounded-xl bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <Link
  href={`/organisations/${organization.id}`}
  className="text-lg font-semibold text-slate-900 hover:text-amber-700 hover:underline"
>
  {organization.name}
</Link>
                  {organization.shortName && (
                    <p className="text-sm text-slate-500">
                      {organization.shortName}
                    </p>
                  )}
                </div>

                <span
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    organization.isActive
                      ? "bg-green-50 text-green-700"
                      : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {organization.isActive ? "Active" : "Inactive"}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
                <span>
                  {typeLabels[organization.organizationType] ||
                    organization.organizationType}
                </span>
                {organization.city && <span>{organization.city}</span>}
                <span>{organization.countryCode}</span>
                {organization.legalStatus && (
                  <span>{organization.legalStatus}</span>
                )}
              </div>
            </article>
          ))}
        </div>

        {organizations.length === 0 && (
          <p className="mt-6 rounded-xl bg-white p-8 text-center text-slate-500">
            Aucune organisation enregistrée.
          </p>
        )}
      </div>
    </main>
  );
}
