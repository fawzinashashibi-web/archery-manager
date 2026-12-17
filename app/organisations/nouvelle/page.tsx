
"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

const organizationTypes = [
  { value: "club", label: "Club" },
  { value: "compagnie_arc", label: "Compagnie d'arc" },
  { value: "association", label: "Association" },
  { value: "other", label: "Autre" },
];

export default function NewOrganizationPage() {
  const router = useRouter();

  const [name, setName] = useState("");
  const [shortName, setShortName] = useState("");
  const [countryCode, setCountryCode] = useState("FR");
  const [city, setCity] = useState("");
  const [organizationType, setOrganizationType] = useState("club");
  const [legalStatus, setLegalStatus] = useState("");
  const [description, setDescription] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [message, setMessage] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!name.trim() || !countryCode.trim()) {
      setMessage("Le nom et le pays sont obligatoires.");
      return;
    }

    try {
      const existing = JSON.parse(
        localStorage.getItem("organizations") || "[]"
      );

      if (!Array.isArray(existing)) {
        throw new Error("Données invalides");
      }

      const organization = {
        id: crypto.randomUUID(),
        name: name.trim(),
        shortName: shortName.trim(),
        countryCode: countryCode.trim().toUpperCase(),
        city: city.trim(),
        organizationType,
        legalStatus: legalStatus.trim(),
        description: description.trim(),
        isActive,
        createdAt: new Date().toISOString(),
      };

      localStorage.setItem(
        "organizations",
        JSON.stringify([...existing, organization])
      );

      setMessage("Organisation enregistrée avec succès.");

      router.push("/organisations");
    } catch {
      setMessage("Erreur pendant l'enregistrement.");
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900 md:p-10">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/organisations"
          className="text-sm text-amber-700 hover:underline"
        >
          ← Retour aux organisations
        </Link>

        <div className="mt-5">
          <p className="text-sm font-medium text-amber-600">
            ARCHERY MANAGER
          </p>
          <h1 className="mt-2 text-3xl font-bold">
            Ajouter une organisation
          </h1>
          <p className="mt-2 text-slate-500">
            Les affiliations fédérales pourront être renseignées
            ultérieurement.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-8 space-y-6">
          <section className="rounded-xl bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold">
              Informations générales
            </h2>

            <div className="mt-5 space-y-5">
              <div>
                <label className="text-sm font-medium">
                  Nom de l'organisation *
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                />
              </div>

              <div>
                <label className="text-sm font-medium">
                  Nom abrégé
                </label>
                <input
                  value={shortName}
                  onChange={(e) => setShortName(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                />
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label className="text-sm font-medium">
                    Pays (code ISO) *
                  </label>
                  <input
                    required
                    maxLength={2}
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value.toUpperCase())}
                    placeholder="FR"
                    className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                  />
                </div>

                <div>
                  <label className="text-sm font-medium">
                    Ville
                  </label>
                  <input
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                  />
                </div>
              </div>

              <div>
                <label className="text-sm font-medium">
                  Type d'organisation
                </label>
                <select
                  value={organizationType}
                  onChange={(e) => setOrganizationType(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                >
                  {organizationTypes.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-sm font-medium">
                  Statut juridique
                </label>
                <input
                  value={legalStatus}
                  onChange={(e) => setLegalStatus(e.target.value)}
                  placeholder="Ex. association, société..."
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                />
              </div>

              <div>
                <label className="text-sm font-medium">
                  Description
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={4}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                />
              </div>

              <label className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4"
                />
                <span className="text-sm font-medium">
                  Organisation active
                </span>
              </label>
            </div>
          </section>

          <div className="flex flex-wrap gap-4">
            <button
              type="submit"
              className="rounded-lg bg-amber-500 px-6 py-3 font-semibold text-slate-950"
            >
              Enregistrer l'organisation
            </button>

            <Link
              href="/organisations"
              className="rounded-lg border border-slate-300 px-6 py-3 font-medium"
            >
              Annuler
            </Link>
          </div>

          {message && (
            <p className="rounded-lg bg-white p-4 text-sm">
              {message}
            </p>
          )}
        </form>
      </div>
    </main>
  );
}
