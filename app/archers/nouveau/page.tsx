
"use client";

import { useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";

type License = {
  id: string;
  federation: string;
  number: string;
};

type Membership = {
  id: string;
  club: string;
  licenses: License[];
};

export default function NewArcherPage() {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [sex, setSex] = useState("Non renseigné");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  // Un archer peut n'avoir aucune adhésion : il est alors indépendant.
  const [memberships, setMemberships] = useState<Membership[]>([]);

  const [photo, setPhoto] = useState("");
  const [message, setMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  // Empêche deux soumissions successives du même formulaire.
  const submissionInProgress = useRef(false);

  function addMembership() {
    setMemberships((previous) => [
      ...previous,
      {
        id: crypto.randomUUID(),
        club: "",
        licenses: [],
      },
    ]);
  }

  function removeMembership(index: number) {
    setMemberships((previous) =>
      previous.filter((_, i) => i !== index)
    );
  }

  function updateMembership(
    index: number,
    value: string
  ) {
    setMemberships((previous) =>
      previous.map((membership, i) =>
        i === index
          ? { ...membership, club: value }
          : membership
      )
    );
  }

  function addLicense(membershipIndex: number) {
    setMemberships((previous) =>
      previous.map((membership, i) =>
        i === membershipIndex
          ? {
              ...membership,
              licenses: [
                ...membership.licenses,
                {
                  id: crypto.randomUUID(),
                  federation: "FFTA",
                  number: "",
                },
              ],
            }
          : membership
      )
    );
  }

  function removeLicense(
    membershipIndex: number,
    licenseIndex: number
  ) {
    setMemberships((previous) =>
      previous.map((membership, i) =>
        i === membershipIndex
          ? {
              ...membership,
              licenses: membership.licenses.filter(
                (_, j) => j !== licenseIndex
              ),
            }
          : membership
      )
    );
  }

  function updateLicense(
    membershipIndex: number,
    licenseIndex: number,
    field: "federation" | "number",
    value: string
  ) {
    setMemberships((previous) =>
      previous.map((membership, i) =>
        i === membershipIndex
          ? {
              ...membership,
              licenses: membership.licenses.map(
                (license, j) =>
                  j === licenseIndex
                    ? { ...license, [field]: value }
                    : license
              ),
            }
          : membership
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

    // Une licence ne peut pas exister sans adhésion à un club.
    const invalidMembership = memberships.some(
      (membership) =>
        !membership.club.trim() &&
        membership.licenses.length > 0
    );

    if (invalidMembership) {
      setMessage(
        "Veuillez renseigner le nom du club pour chaque adhésion comportant une licence."
      );
      return;
    }

    // Une adhésion doit obligatoirement désigner un club.
    const emptyMembership = memberships.some(
      (membership) => !membership.club.trim()
    );

    if (emptyMembership) {
      setMessage(
        "Veuillez renseigner le nom de chaque club ou supprimer l'adhésion incomplète."
      );
      return;
    }

    submissionInProgress.current = true;
    setIsSaving(true);
    setMessage("");

    try {
      // On conserve uniquement les adhésions renseignées.
      const savedMemberships = memberships.map((membership) => ({
        id: membership.id,
        club: membership.club.trim(),
        licenses: membership.licenses.map((license) => ({
          id: license.id,
          federation: license.federation,
          number: license.number.trim(),
        })),
      }));

      // Compatibilité temporaire avec l'ancienne liste des archers.
      const flattenedLicenses = savedMemberships.flatMap(
        (membership) =>
          membership.licenses.map((license) => ({
            federation: license.federation,
            number: license.number,
            club: membership.club,
          }))
      );

      const archer = {
        id: crypto.randomUUID(),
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

      localStorage.setItem(
        "archers",
        JSON.stringify([...existing, archer])
      );

      setMessage(
        `Le profil de ${firstName} ${lastName} a été enregistré sur cet appareil.`
      );
    } catch {
      setMessage(
        "Une erreur est survenue pendant l'enregistrement. Vérifiez l'espace disponible dans le navigateur."
      );
    } finally {
      submissionInProgress.current = false;
      setIsSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900 md:p-10">
      <div className="mx-auto max-w-4xl">
        <Link
          href="/archers"
          className="text-sm text-amber-700 hover:underline"
        >
          ← Retour à la liste des archers
        </Link>

        <div className="mt-5">
          <p className="text-sm font-medium text-amber-600">
            ARCHERY MANAGER
          </p>

          <h1 className="mt-2 text-3xl font-bold">
            Ajouter un archer
          </h1>

          <p className="mt-2 text-slate-500">
            Créez une fiche personnelle, puis renseignez ses
            éventuelles adhésions et licences.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-8 space-y-6">
          {/* IDENTITÉ */}

          <section className="rounded-xl bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold">
              Identité de l'archer
            </h2>

            <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label className="text-sm font-medium">
                  Prénom *
                </label>
                <input
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                  placeholder="Prénom"
                />
              </div>

              <div>
                <label className="text-sm font-medium">
                  Nom *
                </label>
                <input
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                  placeholder="Nom"
                />
              </div>

              <div>
                <label className="text-sm font-medium">
                  Date de naissance
                </label>
                <input
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                />
              </div>

              <div>
                <label className="text-sm font-medium">
                  Sexe
                </label>
                <select
                  value={sex}
                  onChange={(e) => setSex(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                >
                  <option>Non renseigné</option>
                  <option>Homme</option>
                  <option>Femme</option>
                  <option>Autre</option>
                </select>
              </div>

              <div>
                <label className="text-sm font-medium">
                  Adresse électronique
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                  placeholder="nom@exemple.fr"
                />
              </div>

              <div>
                <label className="text-sm font-medium">
                  Téléphone
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                  placeholder="06 00 00 00 00"
                />
              </div>
            </div>

            <div className="mt-6">
              <label className="text-sm font-medium">
                Photo de l'archer (facultative)
              </label>

              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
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
                className="mt-2 block w-full text-sm"
              />

              {photo && (
                <img
                  src={photo}
                  alt="Aperçu de la photo de l'archer"
                  className="mt-4 h-24 w-24 rounded-full object-cover"
                />
              )}
            </div>
          </section>

          {/* ADHÉSIONS */}

          <section className="rounded-xl bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">
                  Adhésions aux clubs et compagnies
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  Un archer peut adhérer à plusieurs structures.
                  Chaque adhésion peut comporter plusieurs licences.
                </p>
              </div>

              <button
                type="button"
                onClick={addMembership}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
              >
                + Ajouter une adhésion
              </button>
            </div>

            {memberships.length === 0 && (
              <div className="mt-5 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 text-center">
                <p className="font-medium text-slate-700">
                  Archer indépendant
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Aucune adhésion ni licence n'est actuellement
                  renseignée pour cet archer.
                </p>
              </div>
            )}

            <div className="mt-5 space-y-5">
              {memberships.map((membership, membershipIndex) => (
                <div
                  key={membership.id}
                  className="rounded-lg border border-slate-200 p-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-semibold">
                      Adhésion {membershipIndex + 1}
                    </h3>

                    <button
                      type="button"
                      onClick={() => removeMembership(membershipIndex)}
                      className="text-sm text-red-600 hover:underline"
                    >
                      Supprimer cette adhésion
                    </button>
                  </div>

                  <div className="mt-4">
                    <label className="text-sm font-medium">
                      Nom du club ou de la compagnie *
                    </label>

                    <input
                      value={membership.club}
                      onChange={(e) =>
                        updateMembership(membershipIndex, e.target.value)
                      }
                      className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                      placeholder="Nom du club"
                    />
                  </div>

                  <div className="mt-5 border-t border-slate-200 pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h4 className="font-medium">
                          Licences fédérales
                        </h4>
                        <p className="mt-1 text-sm text-slate-500">
                          Une adhésion peut avoir zéro, une ou plusieurs licences.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => addLicense(membershipIndex)}
                        className="rounded-lg border border-blue-700 px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50"
                      >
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
                        <div
                          key={license.id}
                          className="rounded-lg bg-slate-50 p-4"
                        >
                          <div className="flex items-center justify-between">
                            <h5 className="text-sm font-semibold">
                              Licence {licenseIndex + 1}
                            </h5>

                            <button
                              type="button"
                              onClick={() =>
                                removeLicense(membershipIndex, licenseIndex)
                              }
                              className="text-sm text-red-600 hover:underline"
                            >
                              Supprimer
                            </button>
                          </div>

                          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                              <label className="text-sm font-medium">
                                Fédération
                              </label>

                              <select
                                value={license.federation}
                                onChange={(e) =>
                                  updateLicense(
                                    membershipIndex,
                                    licenseIndex,
                                    "federation",
                                    e.target.value
                                  )
                                }
                                className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                              >
                                <option>FFTA</option>
                                <option>FFTL</option>
                                <option>Autre</option>
                              </select>
                            </div>

                            <div>
                              <label className="text-sm font-medium">
                                Numéro de licence
                              </label>

                              <input
                                value={license.number}
                                onChange={(e) =>
                                  updateLicense(
                                    membershipIndex,
                                    licenseIndex,
                                    "number",
                                    e.target.value
                                  )
                                }
                                className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                                placeholder="Numéro de licence"
                              />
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

          {/* BOUTONS */}

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-lg bg-amber-500 px-6 py-3 font-semibold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSaving ? "Enregistrement..." : "Enregistrer l'archer"}
            </button>

            <Link
              href="/archers"
              className="rounded-lg border border-slate-300 px-6 py-3 font-medium hover:bg-white"
            >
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
