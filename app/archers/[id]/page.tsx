"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  federations,
  organizations as referenceOrganizations,
} from "@/lib/data/references";

type License = {
  id?: string;
  federation: string;
  federationId?: string;
  number: string;
};

type Membership = {
  id?: string;
  club: string;
  organizationId?: string;
  licenses: License[];
};

type Archer = {
  id: string;
  firstName: string;
  lastName: string;
  birthDate?: string;
  sex?: string;
  email?: string;
  phone?: string;
  photo?: string;
  memberships?: Membership[];
  licenses?: (License & { club?: string })[];
  createdAt?: string;
};

type Organization = (typeof referenceOrganizations)[number];

const demoArchers: Archer[] = [
  {
    id: "1",
    firstName: "Jean",
    lastName: "Dupont",
    sex: "Homme",
    email: "jean.dupont@example.fr",
    memberships: [
      {
        club: "Les Archers de Paris",
        licenses: [
          { federation: "FFTA", number: "123456A" },
          { federation: "FFTL", number: "987654B" },
        ],
      },
    ],
  },
  {
    id: "2",
    firstName: "Marie",
    lastName: "Martin",
    sex: "Femme",
    email: "marie.martin@example.fr",
    memberships: [
      {
        club: "Les Archers de Paris",
        licenses: [{ federation: "FFTA", number: "234567B" }],
      },
    ],
  },
  {
    id: "3",
    firstName: "Paul",
    lastName: "Bernard",
    sex: "Homme",
    email: "paul.bernard@example.fr",
    memberships: [
      {
        club: "Club des Archers du Sud",
        licenses: [{ federation: "FFTL", number: "345678C" }],
      },
    ],
  },
];

function getMemberships(archer: Archer): Membership[] {
  if (archer.memberships) {
    return archer.memberships;
  }

  const grouped = new Map<string, License[]>();

  for (const license of archer.licenses || []) {
    const club = license.club?.trim() || "Club non renseigné";

    if (!grouped.has(club)) {
      grouped.set(club, []);
    }

    grouped.get(club)!.push({
      federation: license.federation,
      federationId: license.federationId,
      number: license.number,
    });
  }

  return Array.from(grouped.entries()).map(([club, licenses]) => ({
    club,
    licenses,
  }));
}

function findOrganizationId(
  membership: Membership,
  organizations: Organization[]
): string {
  if (
    membership.organizationId &&
    organizations.some((organization) => organization.id === membership.organizationId)
  ) {
    return membership.organizationId;
  }

  const clubName = membership.club.trim().toLocaleLowerCase("fr");
  const match = organizations.find(
    (organization) =>
      organization.name.trim().toLocaleLowerCase("fr") === clubName ||
      (organization.shortName &&
        organization.shortName.trim().toLocaleLowerCase("fr") === clubName)
  );

  return match?.id || "";
}

function findFederationId(license: License): string {
  if (
    license.federationId &&
    federations.some((federation) => federation.id === license.federationId)
  ) {
    return license.federationId;
  }

  const label = license.federation.trim().toLocaleLowerCase("fr");
  const match = federations.find(
    (federation) =>
      federation.name.trim().toLocaleLowerCase("fr") === label ||
      federation.abbreviation?.trim().toLocaleLowerCase("fr") === label
  );

  return match?.id || "";
}

function ArcherProfileContent() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [archer, setArcher] = useState<Archer | null>(null);
  const [draft, setDraft] = useState<Archer | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSaved, setIsSaved] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    try {
      const storedOrganizations = localStorage.getItem("organizations");
      const savedOrganizations: Organization[] = storedOrganizations
        ? JSON.parse(storedOrganizations)
        : [];

      const mergedOrganizations = [...referenceOrganizations];

      for (const organization of savedOrganizations) {
        if (!mergedOrganizations.some((item) => item.id === organization.id)) {
          mergedOrganizations.push(organization);
        }
      }

      setOrganizations(mergedOrganizations);

      const stored = localStorage.getItem("archers");
      const savedArchers: Archer[] = stored ? JSON.parse(stored) : [];

      const savedArcher = savedArchers.find((item) => item.id === id);
      const demoArcher = demoArchers.find((item) => item.id === id);
      const selectedArcher = savedArcher || demoArcher || null;

      setArcher(selectedArcher);
      setDraft(selectedArcher);
      setIsSaved(Boolean(savedArcher));
    } catch (error) {
      console.error("Erreur de chargement :", error);
      setArcher(null);
      setDraft(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  function prepareMemberships(source: Archer): Membership[] {
    return getMemberships(source)
      .map((membership) => {
        // Ne conserver que les licences réellement renseignées.
        // Une licence doit avoir une fédération et un numéro.
        const licenses = (membership.licenses || [])
          .map((license) => ({
            ...license,
            id: license.id || crypto.randomUUID(),
            federationId: findFederationId(license),
          }))
          .filter(
            (license) =>
              Boolean(license.federationId || license.federation.trim()) &&
              Boolean(license.number.trim())
          );

        return {
          ...membership,
          id: membership.id || crypto.randomUUID(),
          organizationId: findOrganizationId(membership, organizations),
          licenses,
        };
      })
      // Une affiliation sans organisation et sans licence n'est qu'une
      // ligne vide : elle ne doit pas apparaître à l'ouverture du formulaire.
      .filter(
        (membership) =>
          Boolean(membership.organizationId || membership.club.trim()) ||
          membership.licenses.length > 0
      );
  }

  function startEditing() {
    if (!archer) return;

    setDraft({ ...archer, memberships: prepareMemberships(archer) });
    setMessage("");
    setIsEditing(true);
  }

  function cancelEditing() {
    setDraft(
      archer
        ? { ...archer, memberships: prepareMemberships(archer) }
        : null
    );
    setIsEditing(false);
    setMessage("");
  }

  function updateField(
    field: "firstName" | "lastName" | "birthDate" | "sex" | "email" | "phone",
    value: string
  ) {
    setDraft((current) =>
      current ? { ...current, [field]: value } : current
    );
  }

  function updateMembership(index: number, organizationId: string) {
    setDraft((current) => {
      if (!current) return current;

      const memberships = [...getMemberships(current)];
      const organization = organizations.find(
        (item) => item.id === organizationId
      );

      memberships[index] = {
        ...memberships[index],
        organizationId,
        club: organization?.name || "",
      };

      return { ...current, memberships };
    });
  }

  function addMembership() {
    setDraft((current) => {
      if (!current) return current;

      return {
        ...current,
        memberships: [
          ...getMemberships(current),
          {
            id: crypto.randomUUID(),
            organizationId: "",
            club: "",
            licenses: [],
          },
        ],
      };
    });
  }

  function removeMembership(index: number) {
    setDraft((current) => {
      if (!current) return current;

      return {
        ...current,
        memberships: getMemberships(current).filter((_, i) => i !== index),
      };
    });
  }

  function addLicense(membershipIndex: number) {
    if (!draft) return;

    // Une fédération ne peut délivrer qu'une seule licence à cet archer,
    // quel que soit le nombre d'organisations auxquelles il adhère.
    const usedFederationIds = new Set(
      getMemberships(draft).flatMap((membership) =>
        membership.licenses
          .map((license) => license.federationId || findFederationId(license))
          .filter(Boolean)
      )
    );

    const availableFederation = federations.find(
      (federation) =>
        federation.isActive && !usedFederationIds.has(federation.id)
    );

    if (!availableFederation) {
      setMessage(
        "Toutes les fédérations actives disposent déjà d'une licence pour cet archer."
      );
      return;
    }

    setDraft((current) => {
      if (!current) return current;

      const memberships = [...getMemberships(current)];
      memberships[membershipIndex] = {
        ...memberships[membershipIndex],
        licenses: [
          ...memberships[membershipIndex].licenses,
          {
            id: crypto.randomUUID(),
            federation:
              availableFederation.abbreviation || availableFederation.name,
            federationId: availableFederation.id,
            number: "",
          },
        ],
      };

      return { ...current, memberships };
    });
    setMessage("");
  }

  function updateLicense(
    membershipIndex: number,
    licenseIndex: number,
    field: "federationId" | "number",
    value: string
  ) {
    setDraft((current) => {
      if (!current) return current;

      const memberships = [...getMemberships(current)];
      const membership = memberships[membershipIndex];
      const licenses = [...membership.licenses];

      if (field === "federationId") {
        const federation = federations.find((item) => item.id === value);
        licenses[licenseIndex] = {
          ...licenses[licenseIndex],
          federationId: value,
          federation: federation?.abbreviation || federation?.name || "",
        };
      } else {
        licenses[licenseIndex] = {
          ...licenses[licenseIndex],
          number: value,
        };
      }

      memberships[membershipIndex] = { ...membership, licenses };
      return { ...current, memberships };
    });
  }

  function removeLicense(membershipIndex: number, licenseIndex: number) {
    setDraft((current) => {
      if (!current) return current;

      const memberships = [...getMemberships(current)];
      memberships[membershipIndex] = {
        ...memberships[membershipIndex],
        licenses: memberships[membershipIndex].licenses.filter(
          (_, i) => i !== licenseIndex
        ),
      };

      return { ...current, memberships };
    });
  }

  function handlePhotoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setMessage("Veuillez sélectionner un fichier image.");
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setMessage("La photo ne doit pas dépasser 2 Mo.");
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      setDraft((current) =>
        current ? { ...current, photo: reader.result as string } : current
      );
      setMessage("");
    };

    reader.onerror = () => {
      setMessage("Impossible de lire cette image.");
    };

    reader.readAsDataURL(file);
    event.target.value = "";
  }

  function removePhoto() {
    setDraft((current) =>
      current ? { ...current, photo: "" } : current
    );
  }

  function saveChanges() {
    if (!draft || !archer) return;

    if (!draft.firstName.trim() || !draft.lastName.trim()) {
      setMessage("Le prénom et le nom sont obligatoires.");
      return;
    }

    const membershipsToSave = getMemberships(draft);

    if (membershipsToSave.some((membership) => !membership.organizationId)) {
      setMessage("Sélectionnez une organisation pour chaque affiliation.");
      return;
    }

    const organizationIds = membershipsToSave.map(
      (membership) => membership.organizationId
    );
    if (new Set(organizationIds).size !== organizationIds.length) {
      setMessage(
        "Une même organisation ne peut apparaître qu'une seule fois dans les affiliations de cet archer."
      );
      return;
    }

    if (
      membershipsToSave.some((membership) =>
        membership.licenses.some(
          (license) => !license.federationId || !license.number.trim()
        )
      )
    ) {
      setMessage(
        "Pour chaque licence, sélectionnez une fédération et renseignez le numéro."
      );
      return;
    }

    const federationIds = membershipsToSave.flatMap((membership) =>
      membership.licenses.map(
        (license) => license.federationId || findFederationId(license)
      )
    );
    if (new Set(federationIds).size !== federationIds.length) {
      setMessage(
        "Un archer ne peut avoir qu'une seule licence par fédération, toutes organisations confondues."
      );
      return;
    }

    if (!isSaved) {
      setMessage("Cette fiche de démonstration ne peut pas être modifiée.");
      return;
    }

    try {
      const stored = localStorage.getItem("archers");
      const savedArchers: Archer[] = stored ? JSON.parse(stored) : [];

      const updatedMemberships = membershipsToSave.map((membership) => {
        const organization = organizations.find(
          (item) => item.id === membership.organizationId
        );

        return {
          ...membership,
          organizationId: membership.organizationId,
          club: organization?.name || membership.club.trim(),
          licenses: membership.licenses.map((license) => {
            const federation = federations.find(
              (item) => item.id === license.federationId
            );

            return {
              ...license,
              federationId: license.federationId,
              federation:
                federation?.abbreviation || federation?.name || license.federation,
              number: license.number.trim(),
            };
          }),
        };
      });

      const updatedArcher: Archer = {
        ...archer,
        ...draft,
        firstName: draft.firstName.trim(),
        lastName: draft.lastName.trim(),
        memberships: updatedMemberships,
        licenses: updatedMemberships.flatMap((membership) =>
          membership.licenses.map((license) => ({
            ...license,
            club: membership.club,
          }))
        ),
      };

      const updatedArchers = savedArchers.map((item) =>
        item.id === updatedArcher.id ? updatedArcher : item
      );

      localStorage.setItem("archers", JSON.stringify(updatedArchers));

      setArcher(updatedArcher);
      setDraft(updatedArcher);
      setIsEditing(false);
      setMessage("Les modifications ont été enregistrées.");
    } catch (error) {
      console.error("Erreur lors de l'enregistrement :", error);
      setMessage("Une erreur est survenue pendant l'enregistrement.");
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-100 p-6 md:p-10">
        <div className="mx-auto max-w-5xl rounded-xl bg-white p-8">
          Chargement de la fiche de l'archer...
        </div>
      </main>
    );
  }

  if (!archer || !draft) {
    return (
      <main className="min-h-screen bg-slate-100 p-6 md:p-10">
        <div className="mx-auto max-w-5xl rounded-xl bg-white p-8">
          <h1 className="text-2xl font-bold text-slate-900">
            Archer introuvable
          </h1>
          <p className="mt-3 text-slate-500">
            Impossible de retrouver cette fiche dans les données enregistrées.
          </p>
          <Link
            href="/archers"
            className="mt-6 inline-block text-amber-700 hover:underline"
          >
            ← Retour à la liste des archers
          </Link>
        </div>
      </main>
    );
  }

  const memberships = getMemberships(archer);
  const fullName = `${archer.firstName} ${archer.lastName}`;
  const totalLicenses = memberships.reduce(
    (total, membership) => total + membership.licenses.length,
    0
  );

  const inputClass =
    "mt-1 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100";

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900 md:p-10">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/archers"
          className="text-sm text-amber-700 hover:underline"
        >
          ← Retour à la liste des archers
        </Link>

        {/* EN-TÊTE */}
        <section className="mt-6 rounded-2xl bg-white p-6 shadow-sm md:p-8">
          <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
            {draft.photo ? (
              <img
                src={draft.photo}
                alt={`Photo de ${draft.firstName} ${draft.lastName}`}
                className="h-28 w-28 rounded-full object-cover"
              />
            ) : (
              <div className="flex h-28 w-28 items-center justify-center rounded-full bg-amber-100 text-3xl font-bold text-amber-700">
                {draft.firstName.charAt(0)}
                {draft.lastName.charAt(0)}
              </div>
            )}

            <div className="text-center sm:text-left">
              <p className="text-sm font-medium text-amber-600">
                ARCHERY MANAGER
              </p>
              <h1 className="mt-2 text-3xl font-bold">
                {draft.firstName} {draft.lastName}
              </h1>
              <p className="mt-2 text-slate-500">
                Fiche personnelle de l'archer
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2 sm:justify-start">
                <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-medium text-blue-700">
                  {memberships.length} adhésion(s)
                </span>
                <span className="rounded-full bg-green-50 px-3 py-1 text-sm font-medium text-green-700">
                  {totalLicenses} licence(s)
                </span>
                {memberships.length === 0 && (
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-600">
                    Archer indépendant
                  </span>
                )}
              </div>
            </div>
          </div>

          {!isEditing && isSaved && (
            <div className="mt-6 border-t border-slate-100 pt-5">
              <button
                type="button"
                onClick={startEditing}
                className="rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white transition hover:bg-blue-800"
              >
                Modifier la fiche
              </button>
            </div>
          )}

          {!isSaved && (
            <p className="mt-5 text-sm text-slate-400">
              Fiche de démonstration : modification désactivée.
            </p>
          )}
        </section>

        {/* MESSAGE */}
        {message && (
          <div
            className={`mt-5 rounded-xl p-4 text-sm ${
              message.includes("enregistrées")
                ? "bg-green-50 text-green-700"
                : "bg-amber-50 text-amber-800"
            }`}
          >
            {message}
          </div>
        )}

        {/* MODE ÉDITION */}
        {isEditing && (
          <section className="mt-6 rounded-2xl border border-blue-200 bg-white p-6 shadow-sm md:p-8">
            <h2 className="text-xl font-semibold">
              Modifier les informations personnelles
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              Les modifications ne seront appliquées qu'après validation.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label className="text-sm font-medium">Prénom *</label>
                <input
                  className={inputClass}
                  value={draft.firstName}
                  onChange={(event) =>
                    updateField("firstName", event.target.value)
                  }
                />
              </div>

              <div>
                <label className="text-sm font-medium">Nom *</label>
                <input
                  className={inputClass}
                  value={draft.lastName}
                  onChange={(event) =>
                    updateField("lastName", event.target.value)
                  }
                />
              </div>

              <div>
                <label className="text-sm font-medium">
                  Date de naissance
                </label>
                <input
                  type="date"
                  className={inputClass}
                  value={draft.birthDate || ""}
                  onChange={(event) =>
                    updateField("birthDate", event.target.value)
                  }
                />
              </div>

              <div>
                <label className="text-sm font-medium">Sexe</label>
                <select
                  className={inputClass}
                  value={draft.sex || ""}
                  onChange={(event) =>
                    updateField("sex", event.target.value)
                  }
                >
                  <option value="">Non renseigné</option>
                  <option value="Homme">Homme</option>
                  <option value="Femme">Femme</option>
                  <option value="Autre">Autre</option>
                </select>
              </div>

              <div>
                <label className="text-sm font-medium">
                  Adresse électronique
                </label>
                <input
                  type="email"
                  className={inputClass}
                  value={draft.email || ""}
                  onChange={(event) =>
                    updateField("email", event.target.value)
                  }
                />
              </div>

              <div>
                <label className="text-sm font-medium">Téléphone</label>
                <input
                  type="tel"
                  className={inputClass}
                  value={draft.phone || ""}
                  onChange={(event) =>
                    updateField("phone", event.target.value)
                  }
                />
              </div>
            </div>

            <div className="mt-7 border-t border-slate-100 pt-6">
              <h3 className="font-semibold">Photo de l'archer</h3>
              <div className="mt-4 flex flex-wrap items-center gap-4">
                {draft.photo ? (
                  <img
                    src={draft.photo}
                    alt="Aperçu de la photo"
                    className="h-20 w-20 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-full bg-slate-100 text-sm text-slate-400">
                    Aucune
                  </div>
                )}

                <div>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoChange}
                    className="block max-w-full text-sm text-slate-600"
                  />
                  {draft.photo && (
                    <button
                      type="button"
                      onClick={removePhoto}
                      className="mt-2 text-sm text-red-600 hover:underline"
                    >
                      Supprimer la photo
                    </button>
                  )}
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-400">
                Formats image acceptés. Taille maximale : 2 Mo.
              </p>
            </div>

            <div className="mt-8 border-t border-slate-100 pt-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold">
                    Clubs et affiliations
                  </h3>
                  <p className="mt-1 text-sm text-slate-500">
                    Une organisation ne figure qu'une seule fois. Un archer
                    ne peut avoir qu'une licence par fédération, toutes
                    organisations confondues. Une adhésion peut être sans licence.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addMembership}
                  className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100"
                >
                  + Ajouter une organisation
                </button>
              </div>

              {getMemberships(draft).length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-sm text-slate-600">
                  Aucune affiliation : cet archer est indépendant.
                </p>
              ) : (
                <div className="mt-5 space-y-5">
                  {getMemberships(draft).map((membership, membershipIndex) => {
                    const selectedOrganizationIds = getMemberships(draft)
                      .filter((_, index) => index !== membershipIndex)
                      .map((item) => item.organizationId || "");

                    return (
                      <div
                        key={membership.id || membershipIndex}
                        className="rounded-xl border border-slate-200 p-4"
                      >
                        <div className="flex flex-wrap items-end gap-3">
                          <div className="min-w-[220px] flex-1">
                            <label className="text-sm font-medium">
                              Organisation *
                            </label>
                            <select
                              className={inputClass}
                              value={membership.organizationId || ""}
                              onChange={(event) =>
                                updateMembership(
                                  membershipIndex,
                                  event.target.value
                                )
                              }
                            >
                              <option value="">Sélectionner une organisation</option>
                              {membership.organizationId &&
                                !organizations.some(
                                  (item) => item.id === membership.organizationId
                                ) && (
                                  <option value={membership.organizationId}>
                                    {membership.club} (à réassocier)
                                  </option>
                                )}
                              {organizations
                                .filter(
                                  (organization) =>
                                    organization.isActive &&
                                    (!selectedOrganizationIds.includes(
                                      organization.id
                                    ) ||
                                      organization.id ===
                                        membership.organizationId)
                                )
                                .map((organization) => (
                                  <option
                                    key={organization.id}
                                    value={organization.id}
                                  >
                                    {organization.name}
                                    {organization.city
                                      ? ` — ${organization.city}`
                                      : ""}
                                  </option>
                                ))}
                            </select>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeMembership(membershipIndex)}
                            className="rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                          >
                            Supprimer cette affiliation
                          </button>
                        </div>

                        <div className="mt-5 border-t border-slate-100 pt-4">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <h4 className="font-semibold">
                              Licences fédérales
                            </h4>
                            <button
                              type="button"
                              onClick={() => addLicense(membershipIndex)}
                              className="rounded-lg bg-green-50 px-3 py-2 text-sm font-semibold text-green-700 hover:bg-green-100"
                            >
                              + Ajouter une licence
                            </button>
                          </div>

                          {membership.licenses.length === 0 ? (
                            <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
                              Aucune licence : adhésion de loisir.
                            </p>
                          ) : (
                            <div className="mt-3 space-y-3">
                              {membership.licenses.map(
                                (license, licenseIndex) => (
                                  <div
                                    key={license.id || licenseIndex}
                                    className="grid grid-cols-1 items-end gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-[1fr_1fr_auto]"
                                  >
                                    <div>
                                      <label className="text-xs font-medium text-slate-600">
                                        Fédération
                                      </label>
                                      <select
                                        className={inputClass}
                                        value={license.federationId || ""}
                                        onChange={(event) =>
                                          updateLicense(
                                            membershipIndex,
                                            licenseIndex,
                                            "federationId",
                                            event.target.value
                                          )
                                        }
                                      >
                                        <option value="">
                                          Sélectionner une fédération
                                        </option>
                                        {license.federationId &&
                                          !federations.some(
                                            (item) =>
                                              item.id === license.federationId
                                          ) && (
                                            <option value={license.federationId}>
                                              {license.federation} (à réassocier)
                                            </option>
                                          )}
                                        {federations
                                          .filter((item) => {
                                            if (!item.isActive) return false;

                                            // Exclure les fédérations déjà attribuées
                                            // à une autre licence de cet archer.
                                            const usedByAnotherLicense = getMemberships(draft)
                                              .flatMap((item) => item.licenses)
                                              .some(
                                                (otherLicense) =>
                                                  otherLicense.id !== license.id &&
                                                  (otherLicense.federationId ||
                                                    findFederationId(otherLicense)) === item.id
                                              );

                                            return (
                                              !usedByAnotherLicense ||
                                              item.id === license.federationId
                                            );
                                          })
                                          .map((federation) => (
                                            <option
                                              key={federation.id}
                                              value={federation.id}
                                            >
                                              {federation.abbreviation ||
                                                federation.name}
                                            </option>
                                          ))}
                                      </select>
                                    </div>

                                    <div>
                                      <label className="text-xs font-medium text-slate-600">
                                        Numéro de licence
                                      </label>
                                      <input
                                        className={inputClass}
                                        value={license.number}
                                        onChange={(event) =>
                                          updateLicense(
                                            membershipIndex,
                                            licenseIndex,
                                            "number",
                                            event.target.value
                                          )
                                        }
                                        placeholder="Numéro de licence"
                                      />
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        removeLicense(
                                          membershipIndex,
                                          licenseIndex
                                        )
                                      }
                                      className="rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                                    >
                                      Supprimer
                                    </button>
                                  </div>
                                )
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="mt-8 flex flex-wrap gap-3 border-t border-slate-100 pt-6">
              <button
                type="button"
                onClick={saveChanges}
                className="rounded-xl bg-green-700 px-5 py-3 font-semibold text-white transition hover:bg-green-800"
              >
                Enregistrer les modifications
              </button>
              <button
                type="button"
                onClick={cancelEditing}
                className="rounded-xl border border-slate-300 bg-white px-5 py-3 font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Annuler
              </button>
            </div>
          </section>
        )}

        {!isEditing && (
          <>
            {/* IDENTITÉ */}
            <section className="mt-6 rounded-2xl bg-white p-6 shadow-sm">
              <h2 className="text-xl font-semibold">
                Informations personnelles
              </h2>
              <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <p className="text-sm text-slate-500">Prénom</p>
                  <p className="mt-1 font-medium">{archer.firstName}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-500">Nom</p>
                  <p className="mt-1 font-medium">{archer.lastName}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-500">Date de naissance</p>
                  <p className="mt-1 font-medium">
                    {archer.birthDate
                      ? new Date(
                          `${archer.birthDate}T00:00:00`
                        ).toLocaleDateString("fr-FR")
                      : "Non renseignée"}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-slate-500">Sexe</p>
                  <p className="mt-1 font-medium">
                    {archer.sex || "Non renseigné"}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-slate-500">
                    Adresse électronique
                  </p>
                  <p className="mt-1 font-medium">
                    {archer.email || "Non renseignée"}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-slate-500">Téléphone</p>
                  <p className="mt-1 font-medium">
                    {archer.phone || "Non renseigné"}
                  </p>
                </div>
              </div>
            </section>

            {/* ADHÉSIONS ET LICENCES */}
            <section className="mt-6 rounded-2xl bg-white p-6 shadow-sm">
              <div>
                <h2 className="text-xl font-semibold">
                  Adhésions et licences fédérales
                </h2>
                <p className="mt-2 text-sm text-slate-500">
                  Chaque adhésion est présentée séparément avec les licences
                  qui lui sont associées.
                </p>
              </div>

              {memberships.length === 0 ? (
                <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
                  <h3 className="font-semibold">Archer indépendant</h3>
                  <p className="mt-2 text-sm text-slate-500">
                    Cet archer n'a actuellement aucune adhésion à un club et
                    aucune licence fédérale.
                  </p>
                </div>
              ) : (
                <div className="mt-6 space-y-5">
                  {memberships.map((membership, index) => (
                    <div
                      key={membership.id || index}
                      className="rounded-xl border border-slate-200 p-5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <h3 className="text-lg font-semibold">
                          {membership.club}
                        </h3>
                        <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
                          Adhésion {index + 1}
                        </span>
                      </div>

                      {membership.licenses.length === 0 ? (
                        <p className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
                          Adhésion sans licence fédérale (club de loisir).
                        </p>
                      ) : (
                        <div className="mt-4 space-y-3">
                          <p className="text-sm font-medium text-slate-600">
                            Licences associées :
                          </p>
                          {membership.licenses.map((license, licenseIndex) => (
                            <div
                              key={license.id || licenseIndex}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-4"
                            >
                              <div>
                                <span className="font-semibold text-slate-800">
                                  {license.federation}
                                </span>
                                <p className="mt-1 text-sm text-slate-500">
                                  Numéro : {license.number || "Non renseigné"}
                                </p>
                              </div>
                              <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-medium text-green-700">
                                Licence {licenseIndex + 1}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* HISTORIQUE */}
            <section className="mt-6 rounded-2xl bg-white p-6 shadow-sm">
              <h2 className="text-xl font-semibold">Historique</h2>
              <p className="mt-3 text-sm text-slate-500">
                Les entraînements, compétitions et résultats seront affichés ici
                dans les prochaines étapes.
              </p>
            </section>
          </>
        )}
      </div>
    </main>
  );
}

export default function ArcherProfile() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-slate-50 p-8">
          <p className="text-slate-600">
            Chargement de la fiche de l'archer...
          </p>
        </main>
      }
    >
      <ArcherProfileContent />
    </Suspense>
  );
}
