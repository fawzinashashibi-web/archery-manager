
"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import {
  federations,
  organizations as referenceOrganizations,
} from "@/lib/data/references";

type License = {
  id: string;
  federationId: string;
  number: string;
};

type Membership = {
  id: string;
  organizationId: string;
  licenses: License[];
};

type Organization = {
  id: string;
  name: string;
  shortName?: string;
  city?: string;
  countryCode: string;
  organizationType: string;
  isActive: boolean;
};

export default function NewArcherPage() {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [sex, setSex] = useState("Non renseigné");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [photo, setPhoto] = useState("");
  const [message, setMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const submissionInProgress = useRef(false);
const [organizations, setOrganizations] = useState<Organization[]>(
  referenceOrganizations
);

useEffect(() => {
  try {
    const stored = JSON.parse(
      localStorage.getItem("organizations") || "[]"
    );

    if (Array.isArray(stored)) {
      const merged = [
        ...referenceOrganizations,
        ...stored.filter(
          (item: Organization) =>
            !referenceOrganizations.some(
              (reference) => reference.id === item.id
            )
        ),
      ];

      setOrganizations(merged);
    }
  } catch {
    setOrganizations(referenceOrganizations);
  }
}, []);


  function addMembership() {
    setMemberships((previous) => [
      ...previous,
      {
        id: crypto.randomUUID(),
        organizationId: "",
        licenses: [],
      },
    ]);
  }

  function removeMembership(index: number) {
    setMemberships((previous) =>
      previous.filter((_, i) => i !== index)
    );
  }

  function updateMembership(index: number, value: string) {
    setMemberships((previous) =>
      previous.map((item, i) =>
        i === index ? { ...item, organizationId: value } : item
      )
    );
  }

  function addLicense(membershipIndex: number) {
    const defaultFederation = federations.find(
      (item) => item.isActive
    );

    if (!defaultFederation) {
      setMessage("Aucune fédération active n'est enregistrée.");
      return;
    }

    setMemberships((previous) =>
      previous.map((item, i) =>
        i === membershipIndex
          ? {
              ...item,
              licenses: [
                ...item.licenses,
                {
                  id: crypto.randomUUID(),
                  federationId: defaultFederation.id,
                  number: "",
                },
              ],
            }
          : item
      )
    );
  }

  function removeLicense(
    membershipIndex: number,
    licenseIndex: number
  ) {
    setMemberships((previous) =>
      previous.map((item, i) =>
        i === membershipIndex
          ? {
              ...item,
              licenses: item.licenses.filter(
                (_, j) => j !== licenseIndex
              ),
            }
          : item
      )
    );
  }

  function updateLicense(
    membershipIndex: number,
    licenseIndex: number,
    field: "federationId" | "number",
    value: string
  ) {
    setMemberships((previous) =>
      previous.map((item, i) =>
        i === membershipIndex
          ? {
              ...item,
              licenses: item.licenses.map((license, j) =>
                j === licenseIndex
                  ? { ...license, [field]: value }
                  : license
              ),
            }
          : item
      )
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submissionInProgress.current) return;

    if (!firstName.trim() || !lastName.trim()) {
      setMessage("Veuillez renseigner le prénom et le nom.");
      return;
    }

    for (const membership of memberships) {
      const organization = organizations.find(
        (item) =>
          item.id === membership.organizationId && item.isActive
      );

      if (!organization) {
        setMessage("Veuillez sélectionner une organisation valide pour chaque adhésion.");
        return;
      }

      for (const license of membership.licenses) {
        const federation = federations.find(
          (item) =>
            item.id === license.federationId && item.isActive
        );

        if (!federation || !license.number.trim()) {
          setMessage("Chaque licence doit avoir une fédération valide et un numéro.");
          return;
        }
      }
    }

    submissionInProgress.current = true;
    setIsSaving(true);
    setMessage("");

    try {
      const archerId = crypto.randomUUID();

      const savedMemberships = memberships.map((membership) => {
        const organization = organizations.find(
          (item) => item.id === membership.organizationId
        )!;

        return {
          id: membership.id,
          organizationId: membership.organizationId,
          club: organization.name,
          licenses: membership.licenses.map((license) => {
            const federation = federations.find(
              (item) => item.id === license.federationId
            )!;

            return {
              id: license.id,
              federationId: license.federationId,
              federation: federation.abbreviation || federation.name,
              number: license.number.trim(),
            };
          }),
        };
      });

      const flattenedLicenses = savedMemberships.flatMap(
        (membership) =>
          membership.licenses.map((license) => ({
            federation: license.federation,
            federationId: license.federationId,
            number: license.number,
            club: membership.club,
          }))
      );

      const archer = {
        id: archerId,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        birthDate,
        sex,
        email: email.trim(),
        phone: phone.trim(),
        memberships: savedMemberships,
        licenses: flattenedLicenses,
        photo,
        createdAt: new Date().toISOString(),
      };

      const existing = JSON.parse(
        localStorage.getItem("archers") || "[]"
      );

      if (!Array.isArray(existing)) {
        throw new Error("Données d'archers invalides.");
      }

      localStorage.setItem(
        "archers",
        JSON.stringify([...existing, archer])
      );

      setMessage(
        `Le profil de ${firstName} ${lastName} a été enregistré sur cet appareil.`
      );
    } catch {
      setMessage(
        "Une erreur est survenue pendant l'enregistrement."
      );
    } finally {
      submissionInProgress.current = false;
      setIsSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900 md:p-10">
      <div className="mx-auto max-w-4xl">
        <Link href="/archers" className="text-sm text-amber-700 hover:underline">
          ← Retour à la liste des archers
        </Link>

        <div className="mt-5">
          <p className="text-sm font-medium text-amber-600">ARCHERY MANAGER</p>
          <h1 className="mt-2 text-3xl font-bold">Ajouter un archer</h1>
          <p className="mt-2 text-slate-500">
            Créez une fiche personnelle, puis renseignez ses affiliations et licences.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-8 space-y-6">
          <section className="rounded-xl bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold">Identité de l'archer</h2>

            <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label className="text-sm font-medium">Prénom *</label>
                <input required value={firstName} onChange={(e) => setFirstName(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3" />
              </div>

              <div>
                <label className="text-sm font-medium">Nom *</label>
                <input required value={lastName} onChange={(e) => setLastName(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3" />
              </div>

              <div>
                <label className="text-sm font-medium">Date de naissance</label>
                <input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3" />
              </div>

              <div>
                <label className="text-sm font-medium">Sexe</label>
                <select value={sex} onChange={(e) => setSex(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3">
                  <option>Non renseigné</option>
                  <option>Homme</option>
                  <option>Femme</option>
                  <option>Autre</option>
                </select>
              </div>

              <div>
                <label className="text-sm font-medium">Adresse électronique</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3" />
              </div>

              <div>
                <label className="text-sm font-medium">Téléphone</label>
                <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3" />
              </div>
            </div>

            <div className="mt-6">
              <label className="text-sm font-medium">Photo de l'archer (facultative)</label>
              <input type="file" accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 2 * 1024 * 1024) {
                    setMessage("La photo ne doit pas dépasser 2 Mo.");
                    e.target.value = "";
                    return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => {
                    setPhoto(String(reader.result));
                    setMessage("");
                  };
                  reader.readAsDataURL(file);
                }}
                className="mt-2 block w-full text-sm" />
              {photo && <img src={photo} alt="Photo de l'archer"
                className="mt-4 h-24 w-24 rounded-full object-cover" />}
            </div>
          </section>

          <section className="rounded-xl bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Adhésions aux organisations</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Un archer peut appartenir à plusieurs organisations.
                </p>
              </div>
              <button type="button" onClick={addMembership}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white">
                + Ajouter une adhésion
              </button>
            </div>

            {memberships.length === 0 && (
              <div className="mt-5 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 text-center">
                <p className="font-medium">Archer indépendant</p>
                <p className="mt-1 text-sm text-slate-500">
                  Aucune adhésion ni licence renseignée.
                </p>
              </div>
            )}

            <div className="mt-5 space-y-5">
              {memberships.map((membership, membershipIndex) => (
                <div key={membership.id} className="rounded-lg border border-slate-200 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-semibold">Adhésion {membershipIndex + 1}</h3>
                    <button type="button" onClick={() => removeMembership(membershipIndex)}
                      className="text-sm text-red-600 hover:underline">
                      Supprimer cette adhésion
                    </button>
                  </div>

                  <div className="mt-4">
                    <label className="text-sm font-medium">Organisation *</label>
                    <select value={membership.organizationId}
                      onChange={(e) => updateMembership(membershipIndex, e.target.value)}
                      className="mt-2 w-full rounded-lg border border-slate-300 p-3">
                      <option value="">Sélectionner une organisation</option>
                      {organizations.filter((item) => item.isActive).map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} {item.city ? `— ${item.city}` : ""}
                        </option>
                      ))}
                    </select>
                    <Link href="/organisations/nouvelle"
                      className="mt-2 inline-block text-sm text-blue-700 hover:underline">
                      + Ajouter une nouvelle organisation
                    </Link>
                  </div>

                  <div className="mt-5 border-t border-slate-200 pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h4 className="font-medium">Licences fédérales</h4>
                        <p className="mt-1 text-sm text-slate-500">
                          Une adhésion peut comporter plusieurs licences.
                        </p>
                      </div>
                      <button type="button" onClick={() => addLicense(membershipIndex)}
                        className="rounded-lg border border-blue-700 px-3 py-2 text-sm text-blue-700">
                        + Ajouter une licence
                      </button>
                    </div>

                    {membership.licenses.length === 0 && (
                      <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-500">
                        Aucune licence : adhésion de loisir.
                      </p>
                    )}

                    <div className="mt-4 space-y-3">
                      {membership.licenses.map((license, licenseIndex) => (
                        <div key={license.id} className="rounded-lg bg-slate-50 p-4">
                          <div className="flex items-center justify-between">
                            <h5 className="text-sm font-semibold">Licence {licenseIndex + 1}</h5>
                            <button type="button"
                              onClick={() => removeLicense(membershipIndex, licenseIndex)}
                              className="text-sm text-red-600 hover:underline">
                              Supprimer
                            </button>
                          </div>

                          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                              <label className="text-sm font-medium">Fédération</label>
                              <select value={license.federationId}
                                onChange={(e) => updateLicense(membershipIndex, licenseIndex, "federationId", e.target.value)}
                                className="mt-2 w-full rounded-lg border border-slate-300 p-3">
                                {federations.filter((item) => item.isActive).map((item) => (
                                  <option key={item.id} value={item.id}>
                                    {item.abbreviation || item.name}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="text-sm font-medium">Numéro de licence</label>
                              <input value={license.number}
                                onChange={(e) => updateLicense(membershipIndex, licenseIndex, "number", e.target.value)}
                                className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                                placeholder="Numéro de licence" />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" disabled={isSaving}
              className="rounded-lg bg-amber-500 px-6 py-3 font-semibold text-slate-950 disabled:opacity-50">
              {isSaving ? "Enregistrement..." : "Enregistrer l'archer"}
            </button>
            <Link href="/archers"
              className="rounded-lg border border-slate-300 px-6 py-3 font-medium">
              Annuler
            </Link>
          </div>

          {message && (
            <p className="rounded-lg bg-white p-4 text-sm font-medium text-slate-700">
              {message}
            </p>
          )}
        </form>
      </div>
    </main>
  );
}
