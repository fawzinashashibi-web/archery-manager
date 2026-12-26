"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { Bow, ArrowSet, EquipmentAccessories, ShootingMethod, Organization } from "@/lib/models";
import { federations } from "@/lib/data/references";
import { listOrganizations } from "@/lib/data/organization-service";
import { notifyArcherDirectoryChanged, saveArcherDirectoryRecord } from "@/lib/data/archer-directory-service";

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

type ArchiveEpisode = {
  id: string;
  archivedAt: string;
  reason: string;
  reasonDetail?: string;
  expectedReturnDate?: string;
  memberships: Membership[];
};

type ArchiveVerificationRecord = {
  fieldId: string;
  fieldLabel: string;
  originalValue: string;
  confirmedValue: string;
  verifiedAt: string;
  valueChanged: boolean;
};

type ArchiveVerification = {
  archiveId: string;
  fields: ArchiveVerificationRecord[];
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
  sourceArchiveId?: string;
  personHistoryId?: string;
  archiveHistory?: ArchiveEpisode[];
  archiveVerification?: ArchiveVerification;
};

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

function formatDate(value?: string): string {
  if (!value) return "Non renseignée";

  const date = new Date(
    value.length === 10 ? `${value}T00:00:00` : value
  );

  if (Number.isNaN(date.getTime())) {
    return "Date non disponible";
  }

  return date.toLocaleDateString("fr-FR");
}

function ArcherProfileContent() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [archer, setArcher] = useState<Archer | null>(null);
  const [draft, setDraft] = useState<Archer | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSaved, setIsSaved] = useState(false);
  const [isSavingChanges, setIsSavingChanges] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [message, setMessage] = useState("");
  const [bows, setBows] = useState<Bow[]>([]);
  const [arrowSets, setArrowSets] = useState<ArrowSet[]>([]);

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      try {
        // La liste IndexedDB est la source unique : elle inclut aussi les
        // organisations créées depuis le menu Organisations.
        const availableOrganizations = await listOrganizations();
        if (!active) return;
        setOrganizations(availableOrganizations);

        const stored = localStorage.getItem("archers");
        const savedArchers: Archer[] = stored ? JSON.parse(stored) : [];

        const savedArcher = savedArchers.find((item) => item.id === id);
        const demoArcher = demoArchers.find((item) => item.id === id);
        const selectedArcher = savedArcher || demoArcher || null;

        setArcher(selectedArcher);
        setDraft(selectedArcher);
        setIsSaved(Boolean(savedArcher));

        const storedBows = localStorage.getItem("archerBows");
        const allBows: Bow[] = storedBows ? JSON.parse(storedBows) : [];
        setBows(allBows.filter((bow) => bow.archerProfileId === id));

        const storedArrowSets = localStorage.getItem("archerArrowSets");
        const allArrowSets: ArrowSet[] = storedArrowSets
          ? JSON.parse(storedArrowSets)
          : [];
        setArrowSets(allArrowSets.filter((set) => set.archerProfileId === id));
      } catch (error) {
        console.error("Erreur de chargement :", error);
        if (active) {
          setArcher(null);
          setDraft(null);
          setMessage(error instanceof Error ? error.message : "Erreur de chargement de la fiche.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadProfile();
    return () => { active = false; };
  }, [id]);

  function prepareMemberships(source: Archer): Membership[] {
    return getMemberships(source)
      .map((membership) => {
        // Ne conserver que les licences réellement renseignées.
        // Une licence doit avoir une fédération et un numéro.
        const licenses = (membership.licenses || [])
          .map((license) => ({
            ...license,
            id: license.id,
            federationId: findFederationId(license),
          }))
          .filter(
            (license) =>
              Boolean(license.federationId || license.federation.trim()) &&
              Boolean(license.number.trim())
          );

        return {
          ...membership,
          id: membership.id,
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
    // Restaurer les informations personnelles et les affiliations enregistrées
    setDraft(
      archer
        ? { ...archer, memberships: prepareMemberships(archer) }
        : null
    );

    // Restaurer les arcs enregistrés
    const storedBows = localStorage.getItem("archerBows");
    const allBows: Bow[] = storedBows ? JSON.parse(storedBows) : [];
    setBows(allBows.filter((bow) => bow.archerProfileId === id));

    // Restaurer les jeux de flèches enregistrés
    const storedArrowSets = localStorage.getItem("archerArrowSets");
    const allSets: ArrowSet[] = storedArrowSets
      ? JSON.parse(storedArrowSets)
      : [];
    setArrowSets(allSets.filter((set) => set.archerProfileId === id));

    // Rester en mode modification
    setMessage("");
  }

  function exitEditing() {
    if (!draft || !archer) {
      setIsEditing(false);
      return;
    }

    const originalDraft = {
      ...archer,
      memberships: prepareMemberships(archer),
    };

    const storedBows = localStorage.getItem("archerBows");
    const allBows: Bow[] = storedBows ? JSON.parse(storedBows) : [];
    const savedBows = allBows.filter((bow) => bow.archerProfileId === id);

    const storedArrowSets = localStorage.getItem("archerArrowSets");
    const allSets: ArrowSet[] = storedArrowSets
      ? JSON.parse(storedArrowSets)
      : [];
    const savedArrowSets = allSets.filter(
      (set) => set.archerProfileId === id
    );

    const hasUnsavedChanges =
      JSON.stringify(draft) !== JSON.stringify(originalDraft) ||
      JSON.stringify(bows) !== JSON.stringify(savedBows) ||
      JSON.stringify(arrowSets) !== JSON.stringify(savedArrowSets);

    if (
      hasUnsavedChanges &&
      !window.confirm(
        "Des modifications ne sont pas enregistrées. Voulez-vous les abandonner ?"
      )
    ) {
      return;
    }

    cancelEditing();
    setIsEditing(false);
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
            id: createCompatibleId(),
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
            id: createCompatibleId(),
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

  function persistBows(nextBows: Bow[]) {
    setBows(nextBows);
  }

  function persistArrowSets(nextSets: ArrowSet[]) {
    setArrowSets(nextSets);
  }

  function addBow() {
    const now = new Date().toISOString();
    const bow: Bow = {
      id: createCompatibleId(),
      archerProfileId: id,
      family: "recurve",
      createdAt: now,
    };
    persistBows([...bows, bow]);
  }

  function updateBow(bowId: string, changes: Partial<Bow>) {
    persistBows(
      bows.map((bow) =>
        bow.id === bowId
          ? { ...bow, ...changes, updatedAt: new Date().toISOString() }
          : bow
      )
    );
  }

  function removeBow(bowId: string) {
    persistBows(bows.filter((bow) => bow.id !== bowId));
  }

  function addArrowSet() {
    const now = new Date().toISOString();
    const arrowSet: ArrowSet = {
      id: createCompatibleId(),
      archerProfileId: id,
      name: `Jeu de flèches ${arrowSets.length + 1}`,
      createdAt: now,
    };
    persistArrowSets([...arrowSets, arrowSet]);
  }

  function updateArrowSet(setId: string, changes: Partial<ArrowSet>) {
    persistArrowSets(
      arrowSets.map((set) =>
        set.id === setId
          ? { ...set, ...changes, updatedAt: new Date().toISOString() }
          : set
      )
    );
  }

  function removeArrowSet(setId: string) {
    persistArrowSets(arrowSets.filter((set) => set.id !== setId));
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

  async function saveChanges() {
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

    setIsSavingChanges(true);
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

      await saveArcherDirectoryRecord({
        id: updatedArcher.id,
        personHistoryId: updatedArcher.personHistoryId,
        firstName: updatedArcher.firstName,
        lastName: updatedArcher.lastName,
        birthDate: updatedArcher.birthDate,
        sex: updatedArcher.sex,
        email: updatedArcher.email,
        phone: updatedArcher.phone,
        photo: updatedArcher.photo,
        memberships: updatedMemberships.map((membership) => ({
          id: membership.id,
          organizationId: membership.organizationId || "",
          licenses: membership.licenses.map((license) => ({
            id: license.id,
            federationId: license.federationId || findFederationId(license),
            number: license.number,
          })),
        })),
      });
      localStorage.setItem("archers", JSON.stringify(updatedArchers));
      notifyArcherDirectoryChanged();

      const storedBows = localStorage.getItem("archerBows");
      const allBows: Bow[] = storedBows ? JSON.parse(storedBows) : [];
      const otherBows = allBows.filter((bow) => bow.archerProfileId !== id);
      localStorage.setItem("archerBows", JSON.stringify([...otherBows, ...bows]));

      const storedArrowSets = localStorage.getItem("archerArrowSets");
      const allArrowSets: ArrowSet[] = storedArrowSets ? JSON.parse(storedArrowSets) : [];
      const otherArrowSets = allArrowSets.filter((set) => set.archerProfileId !== id);
      localStorage.setItem("archerArrowSets", JSON.stringify([...otherArrowSets, ...arrowSets]));

      setArcher(updatedArcher);
      setDraft(updatedArcher);
      setIsEditing(false);
      setMessage("Les modifications ont été enregistrées.");
    } catch (error) {
      console.error("Erreur lors de l'enregistrement :", error);
      setMessage(error instanceof Error ? error.message : "Une erreur est survenue pendant l'enregistrement.");
    } finally {
      setIsSavingChanges(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-100 p-6 md:p-10">
        <div className="mx-auto max-w-5xl rounded-xl bg-white p-8">
          Chargement de la fiche de l&apos;archer...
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

  const archiveHistory = Array.isArray(archer.archiveHistory)
    ? [...archer.archiveHistory].sort(
        (a, b) =>
          new Date(a.archivedAt).getTime() -
          new Date(b.archivedAt).getTime()
      )
    : [];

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
                Fiche personnelle de l&apos;archer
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
              Les modifications ne seront appliquées qu&apos;après validation.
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
              <h3 className="font-semibold">Photo de l&apos;archer</h3>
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
                  <label className="inline-flex cursor-pointer items-center rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-sm hover:bg-amber-400 focus-within:outline-none focus-within:ring-2 focus-within:ring-amber-600 focus-within:ring-offset-2">
                    Parcourir
                    <input type="file" accept="image/*" onChange={handlePhotoChange} className="sr-only" />
                  </label>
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
                    Une organisation ne figure qu&apos;une seule fois. Un archer
                    ne peut avoir qu&apos;une licence par fédération, toutes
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

                        {/* LICENCES DE CETTE AFFILIATION */}
                        <div className="mt-4 border-t border-slate-100 pt-4">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <h4 className="text-sm font-semibold">
                              Licences fédérales
                            </h4>
                            <button
                              type="button"
                              onClick={() => addLicense(membershipIndex)}
                              className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100"
                            >
                              + Ajouter une licence
                            </button>
                          </div>

                          {membership.licenses.length === 0 ? (
                            <p className="mt-3 text-sm text-slate-500">
                              Aucune licence associée à cette affiliation.
                            </p>
                          ) : (
                            <div className="mt-3 space-y-3">
                              {membership.licenses.map((license, licenseIndex) => {
                                const usedElsewhere = getMemberships(draft)
                                  .filter((_, index) => index !== membershipIndex)
                                  .flatMap((item) =>
                                    item.licenses.map(
                                      (itemLicense) =>
                                        itemLicense.federationId ||
                                        findFederationId(itemLicense)
                                    )
                                  );

                                return (
                                  <div
                                    key={license.id || licenseIndex}
                                    className="grid grid-cols-1 items-end gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-[1fr_1fr_auto]"
                                  >
                                    <label className="text-sm">
                                      Fédération
                                      <select
                                        className={inputClass}
                                        value={
                                          license.federationId ||
                                          findFederationId(license)
                                        }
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
                                        {federations
                                          .filter(
                                            (federation) =>
                                              federation.isActive ||
                                              federation.id ===
                                                (license.federationId ||
                                                  findFederationId(license))
                                          )
                                          .map((federation) => (
                                            <option
                                              key={federation.id}
                                              value={federation.id}
                                              disabled={usedElsewhere.includes(
                                                federation.id
                                              )}
                                            >
                                              {federation.name}
                                              {usedElsewhere.includes(
                                                federation.id
                                              )
                                                ? " (déjà utilisée)"
                                                : ""}
                                            </option>
                                          ))}
                                      </select>
                                    </label>

                                    <label className="text-sm">
                                      Numéro de licence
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
                                      />
                                    </label>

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
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* MATÉRIEL : ARCS */}
            <div className="mt-8 border-t border-slate-100 pt-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold">Arcs</h3>
                  <p className="mt-1 text-sm text-slate-500">
                    Les caractéristiques inconnues peuvent rester vides.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addBow}
                  className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100"
                >
                  + Ajouter un arc
                </button>
              </div>

              {bows.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-slate-300 p-5 text-sm text-slate-500">
                  Aucun arc enregistré.
                </p>
              ) : (
                <div className="mt-5 space-y-4">
                  {bows.map((bow) => (
                    <div key={bow.id} className="rounded-xl border border-slate-200 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => removeBow(bow.id)}
                          className="text-sm text-red-600 hover:underline"
                        >
                          Supprimer
                        </button>
                      </div>
                      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="text-sm">
                          Famille d&apos;arc
                          <select
                            className={inputClass}
                            value={bow.family}
                            onChange={(e) =>
                              updateBow(bow.id, {
                                family: e.target.value as Bow["family"],
                              })
                            }
                          >
                            <option value="recurve">Arc recurve / classique</option>
                            <option value="compound">Arc à poulies</option>
                            <option value="longbow">Longbow / arc droit</option>
                            <option value="traditional">Arc traditionnel</option>
                            <option value="historical">Arc historique</option>
                            <option value="other">Autre</option>
                          </select>
                        </label>
                        <label className="text-sm">
                          Marque
                          <input
                            className={inputClass}
                            value={bow.brand || ""}
                            onChange={(e) =>
                              updateBow(bow.id, { brand: e.target.value })
                            }
                          />
                        </label>
                        <label className="text-sm">
                          Modèle
                          <input
                            className={inputClass}
                            value={bow.model || ""}
                            onChange={(e) =>
                              updateBow(bow.id, { model: e.target.value })
                            }
                          />
                        </label>
                        <label className="text-sm">
                          Année d&apos;acquisition
                          <input
                            type="number"
                            className={inputClass}
                            value={bow.acquisitionYear || ""}
                            onChange={(e) =>
                              updateBow(bow.id, {
                                acquisitionYear: e.target.value
                                  ? Number(e.target.value)
                                  : undefined,
                              })
                            }
                          />
                        </label>
                        <label className="text-sm">
                          Numéro de série
                          <input
                            className={inputClass}
                            value={bow.serialNumber || ""}
                            onChange={(e) =>
                              updateBow(bow.id, { serialNumber: e.target.value })
                            }
                          />
                        </label>
                        <label className="text-sm">
                          Latéralité
                          <select
                            className={inputClass}
                            value={bow.handedness || ""}
                            onChange={(e) =>
                              updateBow(bow.id, {
                                handedness: (e.target.value || undefined) as Bow["handedness"],
                              })
                            }
                          >
                            <option value="">Non renseignée</option>
                            <option value="right">Droitier</option>
                            <option value="left">Gaucher</option>
                            <option value="ambidextrous">Ambidextre</option>
                          </select>
                        </label>
                        {bow.family !== "compound" && (
                          <>
                            <label className="text-sm">
                              Puissance nominale à 28 pouces (livres)
                              <input
                                type="number"
                                step="0.5"
                                className={inputClass}
                                value={bow.nominalDrawWeightAt28InchesLbs ?? ""}
                                onChange={(e) =>
                                  updateBow(bow.id, {
                                    nominalDrawWeightAt28InchesLbs: e.target.value
                                      ? Number(e.target.value)
                                      : undefined,
                                  })
                                }
                              />
                            </label>
                            <label className="text-sm">
                              Longueur de l&apos;arc (pouces)
                              <input
                                type="number"
                                step="0.5"
                                className={inputClass}
                                value={bow.bowLengthInches ?? ""}
                                onChange={(e) =>
                                  updateBow(bow.id, {
                                    bowLengthInches: e.target.value
                                      ? Number(e.target.value)
                                      : undefined,
                                  })
                                }
                              />
                            </label>
                            <label className="text-sm">
                              Band (pouces)
                              <input
                                type="number"
                                step="0.1"
                                className={inputClass}
                                value={bow.braceHeightInches ?? ""}
                                onChange={(e) =>
                                  updateBow(bow.id, {
                                    braceHeightInches: e.target.value
                                      ? Number(e.target.value)
                                      : undefined,
                                  })
                                }
                              />
                            </label>
                            <label className="text-sm">
                              Construction
                              <select
                                className={inputClass}
                                value={bow.constructionType || ""}
                                onChange={(e) =>
                                  updateBow(bow.id, {
                                    constructionType: e.target.value || undefined,
                                  })
                                }
                              >
                                <option value="">Non renseignée</option>
                                <option value="one_piece">Monobloc</option>
                                <option value="takedown">Démontable</option>
                                <option value="longbow">Arc droit</option>
                                <option value="historical">Historique</option>
                                <option value="hybrid">Hybride</option>
                                <option value="other">Autre</option>
                              </select>
                            </label>
                          </>
                        )}
                        {bow.family === "compound" && (
                          <>
                            <label className="text-sm">
                              Allonge réglée de l&apos;arc (pouces)
                              <input
                                type="number"
                                step="0.25"
                                className={inputClass}
                                value={bow.compoundDrawLengthInches ?? ""}
                                onChange={(e) =>
                                  updateBow(bow.id, {
                                    compoundDrawLengthInches: e.target.value
                                      ? Number(e.target.value)
                                      : undefined,
                                  })
                                }
                              />
                            </label>
                            <label className="text-sm">
                              Entraxe (axle-to-axle, pouces)
                              <input
                                type="number"
                                step="0.1"
                                className={inputClass}
                                value={bow.axleToAxleInches ?? ""}
                                onChange={(e) =>
                                  updateBow(bow.id, {
                                    axleToAxleInches: e.target.value
                                      ? Number(e.target.value)
                                      : undefined,
                                  })
                                }
                              />
                            </label>
                          </>
                        )}
                      </div>

                      <div className="mt-5 border-t border-slate-100 pt-4">
                        <h5 className="font-semibold">
                          Accessoires habituels de cet arc
                        </h5>
                        <p className="mt-1 text-xs text-slate-500">
                          Ces réglages servent de valeurs par défaut. Ils seront à confirmer pour chaque entraînement ou compétition.
                        </p>

                        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {/* DÉCOCHEUR */}
                          <label className="text-sm">
                            Décocheur
                            <select
                              className={inputClass}
                              value={
                                bow.defaultAccessories?.releaseAidUsed === undefined
                                  ? ""
                                  : String(bow.defaultAccessories.releaseAidUsed)
                              }
                              onChange={(e) =>
                                updateBow(bow.id, {
                                  defaultAccessories: {
                                    ...bow.defaultAccessories,
                                    releaseAidUsed:
                                      e.target.value === ""
                                        ? undefined
                                        : e.target.value === "true",
                                  },
                                })
                              }
                            >
                              <option value="">Non renseigné</option>
                              <option value="true">Utilisé</option>
                              <option value="false">Non utilisé</option>
                            </select>
                          </label>

                          {bow.defaultAccessories?.releaseAidUsed === true && (
                            <label className="text-sm">
                              Marque / modèle du décocheur
                              <input
                                className={inputClass}
                                value={bow.defaultAccessories?.releaseAidBrandModel || ""}
                                onChange={(e) =>
                                  updateBow(bow.id, {
                                    defaultAccessories: {
                                      ...bow.defaultAccessories,
                                      releaseAidBrandModel: e.target.value || undefined,
                                    },
                                  })
                                }
                              />
                            </label>
                          )}

                          {/* VISEUR */}
                          <label className="text-sm">
                            Viseur
                            <select
                              className={inputClass}
                              value={
                                bow.defaultAccessories?.sightUsed === undefined
                                  ? ""
                                  : String(bow.defaultAccessories.sightUsed)
                              }
                              onChange={(e) =>
                                updateBow(bow.id, {
                                  defaultAccessories: {
                                    ...bow.defaultAccessories,
                                    sightUsed:
                                      e.target.value === ""
                                        ? undefined
                                        : e.target.value === "true",
                                    sightType:
                                      e.target.value === "true"
                                        ? bow.defaultAccessories?.sightType
                                        : undefined,
                                    sightBrandModel:
                                      e.target.value === "true"
                                        ? bow.defaultAccessories?.sightBrandModel
                                        : undefined,
                                  },
                                })
                              }
                            >
                              <option value="">Non renseigné</option>
                              <option value="true">Utilisé</option>
                              <option value="false">Non utilisé</option>
                            </select>
                          </label>

                          {bow.defaultAccessories?.sightUsed === true && (
                            <>
                              <label className="text-sm">
                                Type de viseur
                                <select
                                  className={inputClass}
                                  value={bow.defaultAccessories?.sightType || ""}
                                  onChange={(e) =>
                                    updateBow(bow.id, {
                                      defaultAccessories: {
                                        ...bow.defaultAccessories,
                                        sightType: (e.target.value || undefined) as EquipmentAccessories["sightType"],
                                      },
                                    })
                                  }
                                >
                                  <option value="">Non renseigné</option>
                                  <option value="single_point">Monopoint</option>
                                  <option value="four_five_points">4–5 points</option>
                                  <option value="other">Autre</option>
                                </select>
                              </label>

                              <label className="text-sm">
                                Marque / modèle du viseur
                                <input
                                  className={inputClass}
                                  value={bow.defaultAccessories?.sightBrandModel || ""}
                                  onChange={(e) =>
                                    updateBow(bow.id, {
                                      defaultAccessories: {
                                        ...bow.defaultAccessories,
                                        sightBrandModel: e.target.value || undefined,
                                      },
                                    })
                                  }
                                />
                              </label>
                            </>
                          )}

                          {/* REPOSE-FLÈCHE ET BERGER BUTTON */}
                          <label className="text-sm sm:col-span-2">
                            Repose-flèche / dispositif d&apos;appui
                            <select
                              className={inputClass}
                              value={
                                bow.defaultAccessories?.arrowRestUsed === undefined
                                  ? ""
                                  : bow.defaultAccessories.arrowRestUsed === false
                                    ? "shelf"
                                    : bow.defaultAccessories.arrowRestOperation || "other"
                              }
                              onChange={(e) => {
                                const value = e.target.value;
                                updateBow(bow.id, {
                                  defaultAccessories: {
                                    ...bow.defaultAccessories,
                                    arrowRestUsed:
                                      value === "" ? undefined : value !== "shelf",
                                    arrowShelfUsed:
                                      value === "" ? undefined : value === "shelf",
                                    arrowRestOperation:
                                      value === "" || value === "shelf"
                                        ? undefined
                                        : value as EquipmentAccessories["arrowRestOperation"],
                                    arrowRestBrandModel:
                                      value === "" || value === "shelf"
                                        ? undefined
                                        : bow.defaultAccessories?.arrowRestBrandModel,
                                    arrowRestHeightCompliance:
                                      value === "fixed" ||
                                      value === "drop_away" ||
                                      value === "other"
                                        ? bow.defaultAccessories?.arrowRestHeightCompliance || "not_checked"
                                        : undefined,
                                  },
                                });
                              }}
                            >
                              <option value="">Non renseigné</option>
                              <option value="shelf">Table d&apos;arc (sans repose-flèche)</option>
                              <option value="fixed">Repose-flèche fixe</option>
                              <option value="drop_away">Repose-flèche escamotable</option>
                              <option value="berger_button">Berger Button</option>
                              <option value="other">Autre</option>
                            </select>
                          </label>

                          {bow.defaultAccessories?.arrowRestUsed === true && (
                            <>
                              <label className="text-sm">
                                Marque / modèle
                                <input
                                  className={inputClass}
                                  value={bow.defaultAccessories?.arrowRestBrandModel || ""}
                                  onChange={(e) =>
                                    updateBow(bow.id, {
                                      defaultAccessories: {
                                        ...bow.defaultAccessories,
                                        arrowRestBrandModel: e.target.value || undefined,
                                      },
                                    })
                                  }
                                />
                              </label>

                              {bow.defaultAccessories?.arrowRestOperation !== "berger_button" && (
                                <label className="text-sm">
                                  Position du point le plus haut du repose-flèche
                                  <select
                                    className={inputClass}
                                    value={bow.defaultAccessories?.arrowRestHeightCompliance || "not_checked"}
                                    onChange={(e) =>
                                      updateBow(bow.id, {
                                        defaultAccessories: {
                                          ...bow.defaultAccessories,
                                          arrowRestHeightCompliance: e.target.value as EquipmentAccessories["arrowRestHeightCompliance"],
                                        },
                                      })
                                    }
                                  >
                                    <option value="not_checked">Non vérifié</option>
                                    <option value="compliant">Conforme</option>
                                    <option value="non_compliant">Non conforme</option>
                                  </select>
                                </label>
                              )}
                            </>
                          )}

                          {/* STABILISATEUR */}
                          <label className="text-sm">
                            Stabilisateur
                            <select
                              className={inputClass}
                              value={
                                bow.defaultAccessories?.stabilizerUsed === undefined
                                  ? ""
                                  : String(bow.defaultAccessories.stabilizerUsed)
                              }
                              onChange={(e) =>
                                updateBow(bow.id, {
                                  defaultAccessories: {
                                    ...bow.defaultAccessories,
                                    stabilizerUsed:
                                      e.target.value === ""
                                        ? undefined
                                        : e.target.value === "true",
                                    stabilizerBrandModel:
                                      e.target.value === "true"
                                        ? bow.defaultAccessories?.stabilizerBrandModel
                                        : undefined,
                                  },
                                })
                              }
                            >
                              <option value="">Non renseigné</option>
                              <option value="true">Utilisé</option>
                              <option value="false">Non utilisé</option>
                            </select>
                          </label>

                          {bow.defaultAccessories?.stabilizerUsed === true && (
                            <label className="text-sm">
                              Marque / modèle du stabilisateur
                              <input
                                className={inputClass}
                                value={bow.defaultAccessories?.stabilizerBrandModel || ""}
                                onChange={(e) =>
                                  updateBow(bow.id, {
                                    defaultAccessories: {
                                      ...bow.defaultAccessories,
                                      stabilizerBrandModel: e.target.value || undefined,
                                    },
                                  })
                                }
                              />
                            </label>
                          )}
                        </div>
                      </div>

                      <div className="mt-5 border-t border-slate-100 pt-4">
                        <h5 className="font-semibold">Méthode de tir habituelle</h5>
                        <p className="mt-1 text-xs text-slate-500">
                          La méthode pourra être modifiée et confirmée lors de chaque activité.
                        </p>
                        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <label className="text-sm">
                            Prise de corde
                            <select
                              className={inputClass}
                              value={bow.defaultShootingMethod?.stringGrip || ""}
                              onChange={(e) =>
                                updateBow(bow.id, {
                                  defaultShootingMethod: {
                                    ...bow.defaultShootingMethod,
                                    stringGrip: (e.target.value || undefined) as ShootingMethod["stringGrip"],
                                  },
                                })
                              }
                            >
                              <option value="">Non renseignée</option>
                              <option value="mediterranean">Méditerranéenne</option>
                              <option value="three_under">Trois doigts dessous</option>
                              <option value="thumb">Au pouce</option>
                              <option value="other">Autre</option>
                            </select>
                          </label>
                          <label className="text-sm">
                            String walking
                            <select
                              className={inputClass}
                              value={
                                bow.defaultShootingMethod?.stringWalking === undefined
                                  ? ""
                                  : String(bow.defaultShootingMethod.stringWalking)
                              }
                              onChange={(e) =>
                                updateBow(bow.id, {
                                  defaultShootingMethod: {
                                    ...bow.defaultShootingMethod,
                                    stringWalking:
                                      e.target.value === ""
                                        ? undefined
                                        : e.target.value === "true",
                                  },
                                })
                              }
                            >
                              <option value="">Non renseigné</option>
                              <option value="true">Oui</option>
                              <option value="false">Non</option>
                            </select>
                          </label>
                          <label className="text-sm">
                            Face walking
                            <select
                              className={inputClass}
                              value={
                                bow.defaultShootingMethod?.faceWalking === undefined
                                  ? ""
                                  : String(bow.defaultShootingMethod.faceWalking)
                              }
                              onChange={(e) =>
                                updateBow(bow.id, {
                                  defaultShootingMethod: {
                                    ...bow.defaultShootingMethod,
                                    faceWalking:
                                      e.target.value === ""
                                        ? undefined
                                        : e.target.value === "true",
                                  },
                                })
                              }
                            >
                              <option value="">Non renseigné</option>
                              <option value="true">Oui</option>
                              <option value="false">Non</option>
                            </select>
                          </label>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* MATÉRIEL : JEUX DE FLÈCHES */}
            <div className="mt-8 border-t border-slate-100 pt-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold">Jeux de flèches</h3>
                  <p className="mt-1 text-sm text-slate-500">
                    Les flèches sont décrites par jeu, sans suivi individuel de chaque flèche.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addArrowSet}
                  className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100"
                >
                  + Ajouter un jeu de flèches
                </button>
              </div>

              {arrowSets.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-slate-300 p-5 text-sm text-slate-500">
                  Aucun jeu de flèches enregistré.
                </p>
              ) : (
                <div className="mt-5 space-y-4">
                  {arrowSets.map((set) => (
                    <div key={set.id} className="rounded-xl border border-slate-200 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <h4 className="font-semibold">{set.name}</h4>
                        <button
                          type="button"
                          onClick={() => removeArrowSet(set.id)}
                          className="text-sm text-red-600 hover:underline"
                        >
                          Supprimer
                        </button>
                      </div>
                      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="text-sm">
                          Nom du jeu
                          <input
                            className={inputClass}
                            value={set.name}
                            onChange={(e) =>
                              updateArrowSet(set.id, { name: e.target.value })
                            }
                          />
                        </label>
                        <label className="text-sm">
                          Marque
                          <input
                            className={inputClass}
                            value={set.brand || ""}
                            onChange={(e) =>
                              updateArrowSet(set.id, { brand: e.target.value })
                            }
                          />
                        </label>
                        <label className="text-sm">
                          Modèle
                          <input
                            className={inputClass}
                            value={set.model || ""}
                            onChange={(e) =>
                              updateArrowSet(set.id, { model: e.target.value })
                            }
                          />
                        </label>
                        <label className="text-sm">
                          Matériau du tube
                          <select
                            className={inputClass}
                            value={set.shaftMaterial || ""}
                            onChange={(e) =>
                              updateArrowSet(set.id, {
                                shaftMaterial: e.target.value || undefined,
                              })
                            }
                          >
                            <option value="">Non renseigné</option>
                            <option value="wood">Bois</option>
                            <option value="bamboo">Bambou</option>
                            <option value="aluminium">Aluminium</option>
                            <option value="carbon">Carbone</option>
                            <option value="aluminium_carbon">Aluminium-carbone</option>
                            <option value="other">Autre</option>
                          </select>
                        </label>
                        <label className="text-sm">
                          Longueur (pouces)
                          <input
                            type="number"
                            step="0.1"
                            className={inputClass}
                            value={set.lengthInches ?? ""}
                            onChange={(e) =>
                              updateArrowSet(set.id, {
                                lengthInches: e.target.value
                                  ? Number(e.target.value)
                                  : undefined,
                              })
                            }
                          />
                        </label>
                        <label className="text-sm">
                          Spine
                          <input
                            className={inputClass}
                            value={set.spine || ""}
                            onChange={(e) =>
                              updateArrowSet(set.id, { spine: e.target.value })
                            }
                          />
                        </label>
                        <label className="text-sm">
                          Diamètre (mm)
                          <input
                            type="number"
                            step="0.1"
                            className={inputClass}
                            value={set.diameterMm ?? ""}
                            onChange={(e) =>
                              updateArrowSet(set.id, {
                                diameterMm: e.target.value
                                  ? Number(e.target.value)
                                  : undefined,
                              })
                            }
                          />
                        </label>
                        <label className="text-sm">
                          Masse approximative (grains)
                          <input
                            type="number"
                            step="0.1"
                            className={inputClass}
                            value={set.approximateMassGrains ?? ""}
                            onChange={(e) =>
                              updateArrowSet(set.id, {
                                approximateMassGrains: e.target.value
                                  ? Number(e.target.value)
                                  : undefined,
                              })
                            }
                          />
                        </label>
                        <label className="text-sm">
                          Type de pointe
                          <input
                            className={inputClass}
                            value={set.pointType || ""}
                            onChange={(e) =>
                              updateArrowSet(set.id, { pointType: e.target.value })
                            }
                          />
                        </label>
                        <label className="text-sm">
                          Empennage
                          <select
                            className={inputClass}
                            value={set.fletchingType || ""}
                            onChange={(e) =>
                              updateArrowSet(set.id, {
                                fletchingType: e.target.value || undefined,
                              })
                            }
                          >
                            <option value="">Non renseigné</option>
                            <option value="natural_feathers">Plumes naturelles</option>
                            <option value="plastic_vanes">Plumes / ailettes synthétiques</option>
                            <option value="other">Autre</option>
                          </select>
                        </label>
                        <label className="text-sm">
                          Type d&apos;encoche
                          <input
                            className={inputClass}
                            value={set.nockType || ""}
                            onChange={(e) =>
                              updateArrowSet(set.id, { nockType: e.target.value })
                            }
                          />
                        </label>
                        <label className="text-sm sm:col-span-2">
                          Observations
                          <textarea
                            className={inputClass}
                            rows={2}
                            value={set.notes || ""}
                            onChange={(e) =>
                              updateArrowSet(set.id, { notes: e.target.value })
                            }
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-8 flex flex-wrap gap-3 border-t border-slate-100 pt-6">
              <button
                type="button"
                onClick={() => void saveChanges()}
                disabled={isSavingChanges}
                className="rounded-xl bg-green-700 px-5 py-3 font-semibold text-white transition hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSavingChanges ? "Enregistrement…" : "Valider les modifications"}
              </button>

              <button
                type="button"
                onClick={cancelEditing}
                className="rounded-xl border border-slate-300 bg-white px-5 py-3 font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Annuler
              </button>

              <button
                type="button"
                onClick={exitEditing}
                className="rounded-xl border border-red-300 bg-white px-5 py-3 font-semibold text-red-700 transition hover:bg-red-50"
              >
                Quitter la modification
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
                    Cet archer n&apos;a actuellement aucune adhésion à un club et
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

            {/* HISTORIQUE CUMULATIF DES ARCHIVAGES */}
            {archiveHistory.length > 0 && (
              <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-xl font-semibold">
                    Historique des archivages
                  </h2>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                    {archiveHistory.length} épisode(s)
                  </span>
                </div>

                <p className="mt-2 text-sm text-slate-500">
                  Cet historique conserve les différentes périodes de sortie
                  des effectifs de l&apos;archer. Les affiliations et licences
                  présentées correspondent à chaque épisode et ne sont pas
                  considérées comme des affiliations ou licences actuellement actives.
                </p>

                <div className="mt-6 space-y-5">
                  {archiveHistory.map((episode, index) => {
                    const episodeMemberships = Array.isArray(episode.memberships)
                      ? episode.memberships
                      : [];

                    return (
                      <article
                        key={episode.id || index}
                        className="rounded-xl border border-slate-200 p-5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                              Épisode {index + 1}
                            </p>
                            <h3 className="mt-1 text-lg font-semibold text-slate-900">
                              {episode.reason || "Motif non renseigné"}
                            </h3>
                            <p className="mt-1 text-sm text-slate-500">
                              Date d&apos;archivage : {formatDate(episode.archivedAt)}
                            </p>
                          </div>
                          <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
                            Archive historique
                          </span>
                        </div>

                        {episode.reasonDetail && (
                          <div className="mt-4 rounded-lg bg-slate-50 p-3">
                            <p className="text-xs font-medium text-slate-500">
                              Précisions sur le motif
                            </p>
                            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">
                              {episode.reasonDetail}
                            </p>
                          </div>
                        )}

                        {episode.expectedReturnDate && (
                          <p className="mt-3 text-sm text-slate-600">
                            Date de retour envisagée :{" "}
                            <span className="font-medium">
                              {formatDate(episode.expectedReturnDate)}
                            </span>
                          </p>
                        )}

                        <div className="mt-5 border-t border-slate-100 pt-4">
                          <h4 className="font-semibold text-slate-800">
                            Affiliations et licences à cette période
                          </h4>

                          {episodeMemberships.length === 0 ? (
                            <p className="mt-3 text-sm text-slate-500">
                              Aucune affiliation enregistrée pour cet épisode.
                            </p>
                          ) : (
                            <div className="mt-3 space-y-3">
                              {episodeMemberships.map((membership, membershipIndex) => (
                                <div
                                  key={membership.id || membershipIndex}
                                  className="rounded-lg bg-slate-50 p-4"
                                >
                                  <h5 className="font-medium text-slate-800">
                                    {membership.club || "Organisation non renseignée"}
                                  </h5>

                                  {!membership.licenses ||
                                  membership.licenses.length === 0 ? (
                                    <p className="mt-2 text-sm text-slate-500">
                                      Aucune licence associée à cette affiliation.
                                    </p>
                                  ) : (
                                    <div className="mt-3 space-y-2">
                                      {membership.licenses.map((license, licenseIndex) => (
                                        <div
                                          key={license.id || licenseIndex}
                                          className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 text-sm"
                                        >
                                          <span className="text-slate-700">
                                            {license.federation || "Fédération non renseignée"}
                                          </span>
                                          <span className="font-medium text-slate-900">
                                            {license.number || "Numéro non renseigné"}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {/* HISTORIQUE DES VÉRIFICATIONS ISSUES D'UNE ARCHIVE */}
            {archer.archiveVerification?.fields &&
              archer.archiveVerification.fields.length > 0 && (
                <section className="mt-6 rounded-2xl border border-amber-200 bg-white p-6 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-xl font-semibold">
                      Historique des vérifications
                    </h2>
                    <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800">
                      Fiche créée depuis une archive
                    </span>
                  </div>

                  <p className="mt-2 text-sm text-slate-500">
                    Les informations ci-dessous ont été reprises d&apos;une ancienne
                    fiche puis vérifiées lors de la création de cette fiche.
                    Cet historique est conservé à titre de traçabilité.
                  </p>

                  <p className="mt-3 text-xs text-slate-400">
                    Référence de l&apos;archive :{" "}
                    {archer.archiveVerification.archiveId}
                  </p>

                  <div className="mt-5 space-y-4">
                    {archer.archiveVerification.fields.map((record, index) => {
                      const verificationDate = new Date(record.verifiedAt);
                      const formattedDate = Number.isNaN(
                        verificationDate.getTime()
                      )
                        ? "Date non disponible"
                        : verificationDate.toLocaleString("fr-FR");

                      return (
                        <div
                          key={`${record.fieldId}-${index}`}
                          className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="font-semibold text-slate-800">
                              {record.fieldLabel}
                            </h3>

                            {record.valueChanged ? (
                              <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-medium text-blue-700">
                                Valeur modifiée
                              </span>
                            ) : (
                              <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-700">
                                Valeur confirmée
                              </span>
                            )}
                          </div>

                          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                              <p className="text-xs font-medium text-slate-500">
                                Valeur issue de l&apos;archive
                              </p>
                              <p className="mt-1 break-words text-sm text-slate-700">
                                {record.originalValue || "Non renseignée"}
                              </p>
                            </div>

                            <div>
                              <p className="text-xs font-medium text-slate-500">
                                Valeur confirmée
                              </p>
                              <p className="mt-1 break-words text-sm font-medium text-slate-900">
                                {record.confirmedValue || "Non renseignée"}
                              </p>
                            </div>
                          </div>

                          <p className="mt-3 text-xs text-slate-400">
                            Vérification effectuée le {formattedDate}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

            {/* MATÉRIEL ENREGISTRÉ */}
            <section className="mt-6 rounded-2xl bg-white p-6 shadow-sm">
              <h2 className="text-xl font-semibold">Matériel de l&apos;archer</h2>
              <div className="mt-5">
                <h3 className="font-semibold">Arcs ({bows.length})</h3>
                {bows.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">Aucun arc renseigné.</p>
                ) : (
                  <div className="mt-3 space-y-3">
                    {bows.map((bow) => (
                      <div key={bow.id} className="rounded-lg border border-slate-200 p-4">
                        <p className="mt-1 text-sm text-slate-600">
                          {[bow.brand, bow.model].filter(Boolean).join(" ") || "Marque et modèle non renseignés"}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="mt-6 border-t border-slate-100 pt-5">
                <h3 className="font-semibold">Jeux de flèches ({arrowSets.length})</h3>
                {arrowSets.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">Aucun jeu de flèches renseigné.</p>
                ) : (
                  <div className="mt-3 space-y-3">
                    {arrowSets.map((set) => (
                      <div key={set.id} className="rounded-lg border border-slate-200 p-4">
                        <p className="font-medium">{set.name}</p>
                        <p className="mt-1 text-sm text-slate-600">
                          {[set.brand, set.model, set.shaftMaterial, set.spine ? `Spine ${set.spine}` : ""]
                            .filter(Boolean).join(" · ") || "Caractéristiques non renseignées"}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* ACTIVITÉS PERSONNELLES */}
            <section className="mt-6 rounded-2xl bg-white p-6 shadow-sm">
              <h2 className="text-xl font-semibold">Activités</h2>
              <p className="mt-3 text-sm text-slate-500">
                Retrouvez les fiches d&apos;entraînement que l&apos;archer a volontairement conservées.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href={`/archers/${id}/entrainements`} className="inline-flex rounded-lg border border-blue-700 px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50">
                  Mes entraînements
                </Link>
                <Link href={`/archers/${id}/competitions`} className="inline-flex rounded-lg border border-blue-700 px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50">
                  Mes compétitions
                </Link>
                <Link href={`/archers/${id}/feuilles-de-marque`} className="inline-flex rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">
                  Mes feuilles de marque
                </Link>
                <Link href={`/archers/${id}/activites`} className="inline-flex rounded-lg border border-blue-700 px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50">
                  Ouvrir Mes Activités
                </Link>
              </div>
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
            Chargement de la fiche de l&apos;archer...
          </p>
        </main>
      }
    >
      <ArcherProfileContent />
    </Suspense>
  );
}