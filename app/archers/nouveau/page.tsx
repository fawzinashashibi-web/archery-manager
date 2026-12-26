"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { federations } from "@/lib/data/references";
import { listOrganizations } from "@/lib/data/organization-service";
import { notifyArcherDirectoryChanged, saveArcherDirectoryRecord } from "@/lib/data/archer-directory-service";
import type {
  Bow,
  BowFamily,
  BowConstructionType,
  Handedness,
  ArrowSet,
  EquipmentAccessories,
  ShootingMethod,
} from "@/lib/models/equipment";

/** Génère un UUID même lorsque randomUUID() est indisponible en HTTP local. */
function createCompatibleId(): string {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === "function") return cryptoApi.randomUUID();
  if (typeof cryptoApi?.getRandomValues !== "function") {
    throw new Error("Ce navigateur ne permet pas de générer un identifiant sécurisé. Mettez-le à jour.");
  }
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

type License = {
  id: string;
  federationId: string;
  number: string;
};

type ArchiveVerificationRecord = {
  fieldId: string;
  fieldLabel: string;
  originalValue: string;
  confirmedValue: string;
  verifiedAt: string;
  valueChanged: boolean;
};

type Membership = {
  id: string;
  organizationId: string;
  licenses: License[];
};

type ArchivedLicenseDraft = {
  federationId?: string;
  federation?: string;
  number?: string;
};

type ArchivedMembershipDraft = {
  club?: string;
  organizationName?: string;
  organizationId?: string;
  licenses?: ArchivedLicenseDraft[];
};

type ArchiveEpisode = {
  id: string;
  archivedAt: string;
  reason: string;
  reasonDetail?: string;
  expectedReturnDate?: string;
  memberships: Membership[];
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

const inputClass =
  "mt-2 w-full rounded-lg border border-slate-300 p-3";
const sectionClass = "rounded-xl bg-white p-6 shadow-sm";

function optionalNumber(value: string): number | undefined {
  if (value.trim() === "") return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function normalizeIdentityPart(value: string): string {
  return value
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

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

  const [archiveSourceId, setArchiveSourceId] = useState("");
  const [personHistoryId, setPersonHistoryId] = useState("");
  const [archiveHistory, setArchiveHistory] = useState<ArchiveEpisode[]>([]);

  const [archiveFieldsToVerify, setArchiveFieldsToVerify] = useState<string[]>([]);
  const [verifiedArchiveFields, setVerifiedArchiveFields] = useState<string[]>([]);
  const [archiveOriginalValues, setArchiveOriginalValues] = useState<
    Record<string, string>
  >({});

  const [organizations, setOrganizations] = useState<Organization[]>([]);

  const [bows, setBows] = useState<Bow[]>([]);
  const [arrowSets, setArrowSets] = useState<ArrowSet[]>([]);

  const submissionInProgress = useRef(false);

  useEffect(() => {
    async function loadArchiveDraft() {
    try {
      const availableOrganizations = await listOrganizations();
      setOrganizations(availableOrganizations);

      const rawDraft = localStorage.getItem("archerDraftFromArchive");
      if (!rawDraft) return;

      const draft = JSON.parse(rawDraft);

      if (
        !draft ||
        draft.source !== "archive" ||
        !draft.archiveId
      ) {
        return;
      }

      setFirstName(draft.firstName || "");
      setLastName(draft.lastName || "");
      setBirthDate(draft.birthDate || "");
      setSex(draft.sex || "Non renseigné");
      setEmail(draft.email || "");
      setPhone(draft.phone || "");
      setArchiveSourceId(String(draft.archiveId));

      // Identifiant permanent permettant de rattacher les archivages
      // successifs à une même personne.
      setPersonHistoryId(
        String(draft.personHistoryId || draft.archiveId)
      );

      // Historique complet des archivages antérieurs.
      // Il est conservé comme historique et n'est pas réactivé
      // automatiquement dans les adhésions de la nouvelle fiche.
      setArchiveHistory(
        Array.isArray(draft.archiveHistory)
          ? draft.archiveHistory
          : []
      );

      const previousMemberships: ArchivedMembershipDraft[] = Array.isArray(
        draft.previousMemberships
      )
        ? draft.previousMemberships
        : [];

      const preparedMemberships: Membership[] = previousMemberships.map(
        (previous) => {
          const previousOrganizationName =
            previous.club ||
            previous.organizationName ||
            "";

          const organization = availableOrganizations.find(
            (item) =>
              item.id === previous.organizationId ||
              item.name === previousOrganizationName
          );

          const previousLicenses = Array.isArray(previous.licenses)
            ? previous.licenses
            : [];

          return {
            id: createCompatibleId(),
            organizationId: organization?.id || "",
            licenses: previousLicenses.map((license) => {
              const federation = federations.find(
                (item) =>
                  item.id === license.federationId ||
                  item.abbreviation === license.federation ||
                  item.name === license.federation
              );

              return {
                id: createCompatibleId(),
                federationId: federation?.id || "",
                number: license.number || "",
              };
            }),
          };
        }
      );

      setMemberships(preparedMemberships);

      // Conserver les valeurs d'origine de l'archive pour la traçabilité.
      const originalValues: Record<string, string> = {};

      preparedMemberships.forEach((membership, membershipIndex) => {
        const previous = previousMemberships[membershipIndex] || {};

        const previousOrganizationName =
          previous.club ||
          previous.organizationName ||
          "";

        const originalOrganization = availableOrganizations.find(
          (item) =>
            item.id === previous.organizationId ||
            item.name === previousOrganizationName
        );

        originalValues[
          `membership:${membership.id}:organization`
        ] =
          originalOrganization?.name ||
          previousOrganizationName ||
          previous.organizationId ||
          "";

        const previousLicenses = Array.isArray(previous.licenses)
          ? previous.licenses
          : [];

        membership.licenses.forEach((license, licenseIndex) => {
          const previousLicense = previousLicenses[licenseIndex] || {};

          const originalFederation = federations.find(
            (item) =>
              item.id === previousLicense.federationId ||
              item.abbreviation === previousLicense.federation ||
              item.name === previousLicense.federation
          );

          originalValues[
            `license:${license.id}:federation`
          ] =
            originalFederation?.abbreviation ||
            originalFederation?.name ||
            previousLicense.federation ||
            previousLicense.federationId ||
            "";

          originalValues[
            `license:${license.id}:number`
          ] = String(previousLicense.number || "");
        });
      });

      setArchiveOriginalValues(originalValues);

      const fieldsToVerify: string[] = [];

      preparedMemberships.forEach((membership) => {
        fieldsToVerify.push(
          `membership:${membership.id}:organization`
        );

        membership.licenses.forEach((license) => {
          fieldsToVerify.push(`license:${license.id}:federation`);
          fieldsToVerify.push(`license:${license.id}:number`);
        });
      });

      setArchiveFieldsToVerify(fieldsToVerify);
      setVerifiedArchiveFields([]);

      setMessage(
        "Fiche préremplie depuis une archive. Vérifiez individuellement les anciennes affiliations et licences avant de les reprendre."
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Le brouillon issu de l'archive n'a pas pu être lu. Vous pouvez créer une fiche manuellement."
      );
    }
    }

    void loadArchiveDraft();
  }, []);

  function markArchiveFieldAsVerified(fieldId: string) {
    setVerifiedArchiveFields((previous) =>
      previous.includes(fieldId)
        ? previous
        : [...previous, fieldId]
    );
  }

  function unmarkArchiveFieldAsVerified(fieldId: string) {
    setVerifiedArchiveFields((previous) =>
      previous.filter((item) => item !== fieldId)
    );
  }

  function isArchiveFieldToVerify(fieldId: string) {
    return (
      archiveSourceId !== "" &&
      archiveFieldsToVerify.includes(fieldId) &&
      !verifiedArchiveFields.includes(fieldId)
    );
  }

  function addMembership() {
    setMemberships((previous) => [
      ...previous,
      {
        id: createCompatibleId(),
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
    const membership = memberships[index];

    if (membership) {
      unmarkArchiveFieldAsVerified(
        `membership:${membership.id}:organization`
      );
    }

    setMemberships((previous) =>
      previous.map((item, i) =>
        i === index ? { ...item, organizationId: value } : item
      )
    );
  }

  function addLicense(membershipIndex: number) {
    const usedFederations = memberships.flatMap((membership) =>
      membership.licenses.map((license) => license.federationId)
    );

    const availableFederation = federations.find(
      (item) => item.isActive && !usedFederations.includes(item.id)
    );

    if (!availableFederation) {
      setMessage(
        "Toutes les fédérations actives possèdent déjà une licence pour cet archer."
      );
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
                  id: createCompatibleId(),
                  federationId: availableFederation.id,
                  number: "",
                },
              ],
            }
          : item
      )
    );
    setMessage("");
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
    const membership = memberships[membershipIndex];
    const license = membership?.licenses[licenseIndex];

    if (license) {
      unmarkArchiveFieldAsVerified(
        `license:${license.id}:${field}`
      );
    }

    if (field === "federationId") {
      const alreadyUsed = memberships.some((membership, mi) =>
        membership.licenses.some(
          (license, li) =>
            license.federationId === value &&
            !(mi === membershipIndex && li === licenseIndex)
        )
      );

      if (alreadyUsed) {
        setMessage(
          "Cet archer possède déjà une licence pour cette fédération."
        );
        return;
      }
    }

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
    setMessage("");
  }

  function addBow() {
    const now = new Date().toISOString();

    setBows((previous) => [
      ...previous,
      {
        id: createCompatibleId(),
        archerProfileId: "",
        family: "recurve",
        defaultAccessories: {},
        defaultShootingMethod: {},
        createdAt: now,
        updatedAt: now,
      },
    ]);
  }

  function updateBow<K extends keyof Bow>(
    bowId: string,
    field: K,
    value: Bow[K]
  ) {
    setBows((previous) =>
      previous.map((bow) =>
        bow.id === bowId
          ? { ...bow, [field]: value, updatedAt: new Date().toISOString() }
          : bow
      )
    );
  }

  function updateBowAccessories(
    bowId: string,
    changes: Partial<EquipmentAccessories>
  ) {
    setBows((previous) =>
      previous.map((bow) =>
        bow.id === bowId
          ? {
              ...bow,
              defaultAccessories: {
                ...bow.defaultAccessories,
                ...changes,
              },
              updatedAt: new Date().toISOString(),
            }
          : bow
      )
    );
  }

  function updateBowShootingMethod(
    bowId: string,
    changes: Partial<ShootingMethod>
  ) {
    setBows((previous) =>
      previous.map((bow) =>
        bow.id === bowId
          ? {
              ...bow,
              defaultShootingMethod: {
                ...bow.defaultShootingMethod,
                ...changes,
              },
              updatedAt: new Date().toISOString(),
            }
          : bow
      )
    );
  }

  function removeBow(bowId: string) {
    setBows((previous) => previous.filter((bow) => bow.id !== bowId));
  }

  function addArrowSet() {
    const now = new Date().toISOString();

    setArrowSets((previous) => [
      ...previous,
      {
        id: createCompatibleId(),
        archerProfileId: "",
        name: `Jeu de flèches ${previous.length + 1}`,
        createdAt: now,
        updatedAt: now,
      },
    ]);
  }

  function updateArrowSet<K extends keyof ArrowSet>(
    arrowSetId: string,
    field: K,
    value: ArrowSet[K]
  ) {
    setArrowSets((previous) =>
      previous.map((arrowSet) =>
        arrowSet.id === arrowSetId
          ? {
              ...arrowSet,
              [field]: value,
              updatedAt: new Date().toISOString(),
            }
          : arrowSet
      )
    );
  }

  function removeArrowSet(arrowSetId: string) {
    setArrowSets((previous) =>
      previous.filter((item) => item.id !== arrowSetId)
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submissionInProgress.current) return;

    if (!firstName.trim() || !lastName.trim()) {
      setMessage("Veuillez renseigner le prénom et le nom.");
      return;
    }

    // Les données reprises d'une archive doivent être vérifiées
    // explicitement avant leur reprise dans la nouvelle fiche.
    if (archiveSourceId) {
      const currentArchiveFields: string[] = [];

      memberships.forEach((membership) => {
        if (
          archiveFieldsToVerify.includes(
            `membership:${membership.id}:organization`
          )
        ) {
          currentArchiveFields.push(
            `membership:${membership.id}:organization`
          );
        }

        membership.licenses.forEach((license) => {
          if (
            archiveFieldsToVerify.includes(
              `license:${license.id}:federation`
            )
          ) {
            currentArchiveFields.push(
              `license:${license.id}:federation`
            );
          }

          if (
            archiveFieldsToVerify.includes(
              `license:${license.id}:number`
            )
          ) {
            currentArchiveFields.push(
              `license:${license.id}:number`
            );
          }
        });
      });

      const unverifiedFields = currentArchiveFields.filter(
        (fieldId) => !verifiedArchiveFields.includes(fieldId)
      );

      if (unverifiedFields.length > 0) {
        setMessage(
          "Certaines anciennes affiliations ou licences n'ont pas encore été vérifiées. Cochez la case de vérification correspondante pour chaque champ, ou supprimez les anciennes adhésions que vous ne souhaitez pas reprendre."
        );
        return;
      }
    }

    // Vérification des archives pour éviter une création en double.
    if (birthDate.trim() && !archiveSourceId) {
      let archivedArchers: unknown;

      try {
        archivedArchers = JSON.parse(
          localStorage.getItem("archivedArchers") || "[]"
        );
      } catch {
        setMessage(
          "Impossible de vérifier les archives : les données archivées sont invalides."
        );
        return;
      }

      if (!Array.isArray(archivedArchers)) {
        setMessage(
          "Impossible de vérifier les archives : leur format est invalide."
        );
        return;
      }

      const archivedMatch = archivedArchers.find((archived) => {
        if (!archived || typeof archived !== "object") return false;

        const item = archived as {
          firstName?: string;
          lastName?: string;
          birthDate?: string;
        };

        return (
          normalizeIdentityPart(item.firstName || "") ===
            normalizeIdentityPart(firstName) &&
          normalizeIdentityPart(item.lastName || "") ===
            normalizeIdentityPart(lastName) &&
          item.birthDate === birthDate
        );
      });

      if (archivedMatch) {
        setMessage(
          "Une fiche correspondant à cette identité existe déjà dans les archives. Consultez les archives des archers et utilisez l'action de création d'une nouvelle fiche depuis les archives au lieu d'en créer une nouvelle."
        );
        return;
      }
    }

    for (const membership of memberships) {
      const organization = organizations.find(
        (item) =>
          item.id === membership.organizationId && item.isActive
      );

      if (!organization) {
        setMessage(
          "Veuillez sélectionner une organisation valide pour chaque adhésion."
        );
        return;
      }

      for (const license of membership.licenses) {
        const federation = federations.find(
          (item) =>
            item.id === license.federationId && item.isActive
        );

        if (!federation || !license.number.trim()) {
          setMessage(
            "Chaque licence doit avoir une fédération valide et un numéro."
          );
          return;
        }
      }
    }

    const allFederationIds = memberships.flatMap((membership) =>
      membership.licenses.map((license) => license.federationId)
    );

    if (new Set(allFederationIds).size !== allFederationIds.length) {
      setMessage(
        "Un archer ne peut posséder qu'une licence par fédération."
      );
      return;
    }

    if (arrowSets.some((item) => !item.name.trim())) {
      setMessage("Chaque jeu de flèches doit avoir un nom.");
      return;
    }

    submissionInProgress.current = true;
    setIsSaving(true);
    setMessage("");

    try {
      const archerId = createCompatibleId();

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

      // Historique des vérifications des données reprises de l'archive.
      const verificationTimestamp = new Date().toISOString();

      const archiveVerification = archiveSourceId
        ? {
            archiveId: archiveSourceId,
            fields: memberships.flatMap((membership) => {
              const records: ArchiveVerificationRecord[] = [];

              const organizationFieldId =
                `membership:${membership.id}:organization`;

              if (archiveFieldsToVerify.includes(organizationFieldId)) {
                const organization = organizations.find(
                  (item) => item.id === membership.organizationId
                );

                const originalValue =
                  archiveOriginalValues[organizationFieldId] || "";

                const confirmedValue = organization?.name || "";

                records.push({
                  fieldId: organizationFieldId,
                  fieldLabel: "Organisation",
                  originalValue,
                  confirmedValue,
                  verifiedAt: verificationTimestamp,
                  valueChanged:
                    originalValue.trim().toLowerCase() !==
                    confirmedValue.trim().toLowerCase(),
                });
              }

              membership.licenses.forEach((license) => {
                const federationFieldId =
                  `license:${license.id}:federation`;

                if (archiveFieldsToVerify.includes(federationFieldId)) {
                  const federation = federations.find(
                    (item) => item.id === license.federationId
                  );

                  const originalValue =
                    archiveOriginalValues[federationFieldId] || "";

                  const confirmedValue =
                    federation?.abbreviation || federation?.name || "";

                  records.push({
                    fieldId: federationFieldId,
                    fieldLabel: "Fédération",
                    originalValue,
                    confirmedValue,
                    verifiedAt: verificationTimestamp,
                    valueChanged:
                      originalValue.trim().toLowerCase() !==
                      confirmedValue.trim().toLowerCase(),
                  });
                }

                const numberFieldId =
                  `license:${license.id}:number`;

                if (archiveFieldsToVerify.includes(numberFieldId)) {
                  const originalValue =
                    archiveOriginalValues[numberFieldId] || "";

                  const confirmedValue = license.number.trim();

                  records.push({
                    fieldId: numberFieldId,
                    fieldLabel: "Numéro de licence",
                    originalValue,
                    confirmedValue,
                    verifiedAt: verificationTimestamp,
                    valueChanged:
                      originalValue.trim() !== confirmedValue,
                  });
                }
              });

              return records;
            }),
          }
        : undefined;

      const archer = {
        id: archerId,
        sourceArchiveId: archiveSourceId || undefined,

        // Identifiant commun à toutes les fiches successives
        // correspondant à la même personne.
        personHistoryId: personHistoryId || undefined,

        // Historique cumulatif des archivages antérieurs.
        // Il est conservé sans réactiver automatiquement les anciennes
        // affiliations ou licences.
        archiveHistory: archiveHistory,

        archiveVerification,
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

      // Enregistrer également le profil, ses adhésions et ses licences
      // dans l'annuaire IndexedDB partagé avec les autres modules.
      await saveArcherDirectoryRecord(archer);

      const existing = JSON.parse(
        localStorage.getItem("archers") || "[]"
      );

      if (!Array.isArray(existing)) {
        throw new Error("Données d'archers invalides.");
      }

      const existingBows = JSON.parse(
        localStorage.getItem("archerBows") || "[]"
      );
      const existingArrowSets = JSON.parse(
        localStorage.getItem("archerArrowSets") || "[]"
      );

      if (!Array.isArray(existingBows) || !Array.isArray(existingArrowSets)) {
        throw new Error("Données de matériel invalides.");
      }

      const savedBows = bows.map((bow) => ({
        ...bow,
        archerProfileId: archerId,
      }));

      const savedArrowSets = arrowSets.map((arrowSet) => ({
        ...arrowSet,
        archerProfileId: archerId,
      }));

      localStorage.setItem(
        "archers",
        JSON.stringify([...existing, archer])
      );
      localStorage.setItem(
        "archerBows",
        JSON.stringify([...existingBows, ...savedBows])
      );
      localStorage.setItem(
        "archerArrowSets",
        JSON.stringify([...existingArrowSets, ...savedArrowSets])
      );
      notifyArcherDirectoryChanged();

      if (archiveSourceId) {
        localStorage.removeItem("archerDraftFromArchive");
      }

      setMessage(
        `Le profil de ${firstName.trim()} ${lastName.trim()} et son matériel ont été enregistrés sur cet appareil.`
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Une erreur est survenue pendant l'enregistrement."
      );
    } finally {
      submissionInProgress.current = false;
      setIsSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900 md:p-10">
      <div className="mx-auto max-w-4xl">
        <div className="flex flex-wrap items-center gap-4">
          <Link
            href="/archers"
            className="text-sm text-amber-700 hover:underline"
          >
            ← Retour à la liste des archers
          </Link>

          <Link
            href="/archers/archives"
            className="text-sm text-blue-700 hover:underline"
          >
            Consulter les archives
          </Link>
        </div>

        <div className="mt-5">
          <p className="text-sm font-medium text-amber-600">
            ARCHERY MANAGER
          </p>
          <h1 className="mt-2 text-3xl font-bold">Ajouter un archer</h1>
          <p className="mt-2 text-slate-500">
            Créez une fiche personnelle, puis renseignez ses affiliations et
            son matériel.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-8 space-y-6">
          {archiveSourceId && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-5">
              <h2 className="font-semibold text-amber-900">
                Nouvelle fiche créée à partir d&apos;une archive
              </h2>
              <p className="mt-2 text-sm text-amber-800">
                Les informations personnelles ont été reprises de l&apos;archive.
                Les anciennes adhésions et licences sont proposées à titre
                indicatif. Chaque ancienne organisation, fédération et numéro
                de licence doit être vérifié explicitement avant d&apos;être repris
                dans cette nouvelle fiche. Vous pouvez aussi supprimer les
                anciennes adhésions que vous ne souhaitez pas conserver.
                L&apos;archive d&apos;origine sera conservée.
              </p>
            </div>
          )}

          <section className={sectionClass}>
            <h2 className="text-lg font-semibold">Identité de l&apos;archer</h2>

            <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label className="text-sm font-medium">Prénom *</label>
                <input
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div>
                <label className="text-sm font-medium">Nom *</label>
                <input
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className={inputClass}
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
                  className={inputClass}
                />
              </div>

              <div>
                <label className="text-sm font-medium">Sexe</label>
                <select
                  value={sex}
                  onChange={(e) => setSex(e.target.value)}
                  className={inputClass}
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
                  className={inputClass}
                />
              </div>

              <div>
                <label className="text-sm font-medium">Téléphone</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="mt-6">
              <label className="text-sm font-medium">
                Photo de l&apos;archer (facultative)
              </label>
              <label className="mt-2 inline-flex cursor-pointer items-center rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-sm hover:bg-amber-400 focus-within:outline-none focus-within:ring-2 focus-within:ring-amber-600 focus-within:ring-offset-2">
                Parcourir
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
                  className="sr-only"
                />
              </label>
              {photo && (
                <img
                  src={photo}
                  alt="Photo de l'archer"
                  className="mt-4 h-24 w-24 rounded-full object-cover"
                />
              )}
            </div>
          </section>

          <section className={sectionClass}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">
                  Adhésions aux organisations
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Un archer peut appartenir à plusieurs organisations.
                </p>
              </div>
              <button
                type="button"
                onClick={addMembership}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
              >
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
                      Organisation *
                    </label>
                    <select
                      value={membership.organizationId}
                      onChange={(e) =>
                        updateMembership(membershipIndex, e.target.value)
                      }
                      className={`${inputClass} ${
                        isArchiveFieldToVerify(
                          `membership:${membership.id}:organization`
                        )
                          ? "border-amber-500 bg-amber-50 ring-1 ring-amber-400"
                          : ""
                      }`}
                    >
                      <option value="">
                        Sélectionner une organisation
                      </option>
                      {organizations
                        .filter((item) => item.isActive)
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name} {item.city ? `— ${item.city}` : ""}
                          </option>
                        ))}
                    </select>

                    {archiveFieldsToVerify.includes(
                      `membership:${membership.id}:organization`
                    ) && (
                      <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={verifiedArchiveFields.includes(
                            `membership:${membership.id}:organization`
                          )}
                          onChange={(e) => {
                            const fieldId =
                              `membership:${membership.id}:organization`;

                            if (e.target.checked) {
                              markArchiveFieldAsVerified(fieldId);
                            } else {
                              unmarkArchiveFieldAsVerified(fieldId);
                            }
                          }}
                        />
                        J&apos;ai vérifié cette organisation et confirme sa reprise.
                      </label>
                    )}

                    <Link
                      href="/organisations/nouvelle"
                      className="mt-2 inline-block text-sm text-blue-700 hover:underline"
                    >
                      + Ajouter une nouvelle organisation
                    </Link>
                  </div>

                  <div className="mt-5 border-t border-slate-200 pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h4 className="font-medium">Licences fédérales</h4>
                        <p className="mt-1 text-sm text-slate-500">
                          Une seule licence par fédération pour un même
                          archer.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => addLicense(membershipIndex)}
                        className="rounded-lg border border-blue-700 px-3 py-2 text-sm text-blue-700"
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
                      {membership.licenses.map((license, licenseIndex) => {
                        const usedByOtherLicenses = memberships.flatMap(
                          (item, mi) =>
                            item.licenses
                              .filter(
                                (_, li) =>
                                  !(
                                    mi === membershipIndex &&
                                    li === licenseIndex
                                  )
                              )
                              .map((otherLicense) => otherLicense.federationId)
                        );

                        const federationFieldId =
                          `license:${license.id}:federation`;
                        const numberFieldId =
                          `license:${license.id}:number`;

                        return (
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
                                  removeLicense(
                                    membershipIndex,
                                    licenseIndex
                                  )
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
                                  value={license.federationId}
                                  onChange={(e) =>
                                    updateLicense(
                                      membershipIndex,
                                      licenseIndex,
                                      "federationId",
                                      e.target.value
                                    )
                                  }
                                  className={`${inputClass} ${
                                    isArchiveFieldToVerify(federationFieldId)
                                      ? "border-amber-500 bg-amber-50 ring-1 ring-amber-400"
                                      : ""
                                  }`}
                                >
                                  <option value="">
                                    Fédération à confirmer
                                  </option>
                                  {federations
                                    .filter(
                                      (item) =>
                                        item.isActive &&
                                        (!usedByOtherLicenses.includes(
                                          item.id
                                        ) ||
                                          item.id === license.federationId)
                                    )
                                    .map((item) => (
                                      <option key={item.id} value={item.id}>
                                        {item.abbreviation || item.name}
                                      </option>
                                    ))}
                                </select>

                                {archiveFieldsToVerify.includes(
                                  federationFieldId
                                ) && (
                                  <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">
                                    <input
                                      type="checkbox"
                                      checked={verifiedArchiveFields.includes(
                                        federationFieldId
                                      )}
                                      onChange={(e) => {
                                        if (e.target.checked) {
                                          markArchiveFieldAsVerified(
                                            federationFieldId
                                          );
                                        } else {
                                          unmarkArchiveFieldAsVerified(
                                            federationFieldId
                                          );
                                        }
                                      }}
                                    />
                                    Fédération vérifiée et confirmée.
                                  </label>
                                )}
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
                                  className={`${inputClass} ${
                                    isArchiveFieldToVerify(numberFieldId)
                                      ? "border-amber-500 bg-amber-50 ring-1 ring-amber-400"
                                      : ""
                                  }`}
                                  placeholder="Numéro de licence"
                                />

                                {archiveFieldsToVerify.includes(
                                  numberFieldId
                                ) && (
                                  <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">
                                    <input
                                      type="checkbox"
                                      checked={verifiedArchiveFields.includes(
                                        numberFieldId
                                      )}
                                      onChange={(e) => {
                                        if (e.target.checked) {
                                          markArchiveFieldAsVerified(
                                            numberFieldId
                                          );
                                        } else {
                                          unmarkArchiveFieldAsVerified(
                                            numberFieldId
                                          );
                                        }
                                      }}
                                    />
                                    Numéro vérifié et confirmé.
                                  </label>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className={sectionClass}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Arcs</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Vous pouvez enregistrer plusieurs arcs. Les informations
                  techniques inconnues peuvent rester vides.
                </p>
              </div>
              <button
                type="button"
                onClick={addBow}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
              >
                + Ajouter un arc
              </button>
            </div>

            {bows.length === 0 && (
              <p className="mt-5 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-sm text-slate-500">
                Aucun arc renseigné.
              </p>
            )}

            <div className="mt-5 space-y-6">
              {bows.map((bow, index) => {
                const accessories = bow.defaultAccessories || {};
                const method = bow.defaultShootingMethod || {};

                let restValue = "";
                if (accessories.arrowRestUsed === false) {
                  restValue = "shelf";
                } else if (accessories.arrowRestUsed === true) {
                  restValue = accessories.arrowRestOperation || "other";
                }

                return (
                  <div
                    key={bow.id}
                    className="rounded-lg border border-slate-200 p-4"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="font-semibold">Arc {index + 1}</h3>
                      <button
                        type="button"
                        onClick={() => removeBow(bow.id)}
                        className="text-sm text-red-600 hover:underline"
                      >
                        Supprimer cet arc
                      </button>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="text-sm font-medium">
                          Famille d&apos;arc
                        </label>
                        <select
                          value={bow.family}
                          onChange={(e) =>
                            updateBow(
                              bow.id,
                              "family",
                              e.target.value as BowFamily
                            )
                          }
                          className={inputClass}
                        >
                          <option value="recurve">Arc recurve</option>
                          <option value="compound">Arc à poulies</option>
                          <option value="longbow">Longbow</option>
                          <option value="traditional">Arc traditionnel</option>
                          <option value="historical">Arc historique</option>
                          <option value="other">Autre</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-sm font-medium">
                          Type déclaré par le fabricant
                        </label>
                        <input
                          value={bow.manufacturerDeclaredType || ""}
                          onChange={(e) =>
                            updateBow(
                              bow.id,
                              "manufacturerDeclaredType",
                              e.target.value
                            )
                          }
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="text-sm font-medium">Marque</label>
                        <input
                          value={bow.brand || ""}
                          onChange={(e) =>
                            updateBow(bow.id, "brand", e.target.value)
                          }
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="text-sm font-medium">Modèle</label>
                        <input
                          value={bow.model || ""}
                          onChange={(e) =>
                            updateBow(bow.id, "model", e.target.value)
                          }
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="text-sm font-medium">
                          Année d&apos;acquisition
                        </label>
                        <input
                          type="number"
                          value={bow.acquisitionYear ?? ""}
                          onChange={(e) =>
                            updateBow(
                              bow.id,
                              "acquisitionYear",
                              optionalNumber(e.target.value)
                            )
                          }
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="text-sm font-medium">
                          Numéro de série
                        </label>
                        <input
                          value={bow.serialNumber || ""}
                          onChange={(e) =>
                            updateBow(
                              bow.id,
                              "serialNumber",
                              e.target.value
                            )
                          }
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="text-sm font-medium">
                          Latéralité
                        </label>
                        <select
                          value={bow.handedness || ""}
                          onChange={(e) =>
                            updateBow(
                              bow.id,
                              "handedness",
                              (e.target.value || undefined) as
                                | Handedness
                                | undefined
                            )
                          }
                          className={inputClass}
                        >
                          <option value="">Non renseignée</option>
                          <option value="right">Droitier</option>
                          <option value="left">Gaucher</option>
                          <option value="ambidextrous">Ambidextre</option>
                        </select>
                      </div>

                      {bow.family === "compound" ? (
                        <>
                          <div>
                            <label className="text-sm font-medium">
                              Allonge réglée (pouces)
                            </label>
                            <input
                              type="number"
                              step="0.1"
                              value={bow.compoundDrawLengthInches ?? ""}
                              onChange={(e) =>
                                updateBow(
                                  bow.id,
                                  "compoundDrawLengthInches",
                                  optionalNumber(e.target.value)
                                )
                              }
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className="text-sm font-medium">
                              Entraxe (pouces)
                            </label>
                            <input
                              type="number"
                              step="0.1"
                              value={bow.axleToAxleInches ?? ""}
                              onChange={(e) =>
                                updateBow(
                                  bow.id,
                                  "axleToAxleInches",
                                  optionalNumber(e.target.value)
                                )
                              }
                              className={inputClass}
                            />
                          </div>
                        </>
                      ) : (
                        <>
                          <div>
                            <label className="text-sm font-medium">
                              Puissance nominale à 28 pouces (livres)
                            </label>
                            <input
                              type="number"
                              step="0.5"
                              value={
                                bow.nominalDrawWeightAt28InchesLbs ?? ""
                              }
                              onChange={(e) =>
                                updateBow(
                                  bow.id,
                                  "nominalDrawWeightAt28InchesLbs",
                                  optionalNumber(e.target.value)
                                )
                              }
                              className={inputClass}
                            />
                          </div>

                          <div>
                            <label className="text-sm font-medium">
                              Longueur de l&apos;arc (pouces)
                            </label>
                            <input
                              type="number"
                              step="0.5"
                              value={bow.bowLengthInches ?? ""}
                              onChange={(e) =>
                                updateBow(
                                  bow.id,
                                  "bowLengthInches",
                                  optionalNumber(e.target.value)
                                )
                              }
                              className={inputClass}
                            />
                          </div>

                          <div>
                            <label className="text-sm font-medium">
                              Band (pouces)
                            </label>
                            <input
                              type="number"
                              step="0.1"
                              value={bow.braceHeightInches ?? ""}
                              onChange={(e) =>
                                updateBow(
                                  bow.id,
                                  "braceHeightInches",
                                  optionalNumber(e.target.value)
                                )
                              }
                              className={inputClass}
                            />
                          </div>

                          <div>
                            <label className="text-sm font-medium">
                              Construction
                            </label>
                            <select
                              value={bow.constructionType || ""}
                              onChange={(e) =>
                                updateBow(
                                  bow.id,
                                  "constructionType",
                                  (e.target.value || undefined) as
                                    | BowConstructionType
                                    | undefined
                                )
                              }
                              className={inputClass}
                            >
                              <option value="">Non renseignée</option>
                              <option value="one_piece">Monobloc</option>
                              <option value="takedown">Démontable</option>
                              <option value="longbow">Longbow</option>
                              <option value="historical">Historique</option>
                              <option value="hybrid">Hybride</option>
                              <option value="other">Autre</option>
                            </select>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="mt-6 border-t border-slate-200 pt-5">
                      <h4 className="font-semibold">Accessoires et dispositifs</h4>

                      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label className="text-sm font-medium">
                            Décocheur utilisé
                          </label>
                          <select
                            value={
                              accessories.releaseAidUsed === undefined
                                ? ""
                                : accessories.releaseAidUsed
                                  ? "yes"
                                  : "no"
                            }
                            onChange={(e) =>
                              updateBowAccessories(bow.id, {
                                releaseAidUsed:
                                  e.target.value === ""
                                    ? undefined
                                    : e.target.value === "yes",
                                ...(e.target.value === "no"
                                  ? { releaseAidBrandModel: "" }
                                  : {}),
                              })
                            }
                            className={inputClass}
                          >
                            <option value="">Non renseigné</option>
                            <option value="yes">Oui</option>
                            <option value="no">Non</option>
                          </select>
                          {accessories.releaseAidUsed === true && (
                            <input
                              value={accessories.releaseAidBrandModel || ""}
                              onChange={(e) =>
                                updateBowAccessories(bow.id, {
                                  releaseAidBrandModel: e.target.value,
                                })
                              }
                              placeholder="Marque et modèle"
                              className={inputClass}
                            />
                          )}
                        </div>

                        <div>
                          <label className="text-sm font-medium">
                            Viseur utilisé
                          </label>
                          <select
                            value={
                              accessories.sightUsed === undefined
                                ? ""
                                : accessories.sightUsed
                                  ? "yes"
                                  : "no"
                            }
                            onChange={(e) =>
                              updateBowAccessories(bow.id, {
                                sightUsed:
                                  e.target.value === ""
                                    ? undefined
                                    : e.target.value === "yes",
                                ...(e.target.value !== "yes"
                                  ? {
                                      sightType: undefined,
                                      sightBrandModel: "",
                                    }
                                  : {}),
                              })
                            }
                            className={inputClass}
                          >
                            <option value="">Non renseigné</option>
                            <option value="yes">Oui</option>
                            <option value="no">Non</option>
                          </select>

                          {accessories.sightUsed === true && (
                            <>
                              <select
                                value={accessories.sightType || ""}
                                onChange={(e) =>
                                  updateBowAccessories(bow.id, {
                                    sightType: e.target.value
                                      ? (e.target.value as
                                          | "single_point"
                                          | "four_five_points"
                                          | "other")
                                      : undefined,
                                  })
                                }
                                className={inputClass}
                              >
                                <option value="">Type de viseur</option>
                                <option value="single_point">
                                  Un seul point
                                </option>
                                <option value="four_five_points">
                                  4 ou 5 points
                                </option>
                                <option value="other">Autre</option>
                              </select>
                              <input
                                value={accessories.sightBrandModel || ""}
                                onChange={(e) =>
                                  updateBowAccessories(bow.id, {
                                    sightBrandModel: e.target.value,
                                  })
                                }
                                placeholder="Marque et modèle"
                                className={inputClass}
                              />
                            </>
                          )}
                        </div>

                        <div>
                          <label className="text-sm font-medium">
                            Repose-flèche / dispositif d&apos;appui
                          </label>
                          <select
                            value={restValue}
                            onChange={(e) => {
                              const value = e.target.value;
                              updateBowAccessories(bow.id, {
                                arrowRestUsed:
                                  value === ""
                                    ? undefined
                                    : value !== "shelf",
                                arrowShelfUsed:
                                  value === "shelf" ? true : undefined,
                                arrowRestOperation:
                                  value === "fixed" ||
                                  value === "drop_away" ||
                                  value === "berger_button" ||
                                  value === "other"
                                    ? value
                                    : undefined,
                                arrowRestBrandModel: "",
                                arrowRestHeightCompliance: undefined,
                              });
                            }}
                            className={inputClass}
                          >
                            <option value="">Non renseigné</option>
                            <option value="shelf">
                              Table d&apos;arc (sans repose-flèche)
                            </option>
                            <option value="fixed">Repose-flèche fixe</option>
                            <option value="drop_away">
                              Repose-flèche escamotable
                            </option>
                            <option value="berger_button">Berger Button</option>
                            <option value="other">Autre</option>
                          </select>

                          {accessories.arrowRestUsed === true && (
                            <>
                              <input
                                value={accessories.arrowRestBrandModel || ""}
                                onChange={(e) =>
                                  updateBowAccessories(bow.id, {
                                    arrowRestBrandModel: e.target.value,
                                  })
                                }
                                placeholder="Marque et modèle"
                                className={inputClass}
                              />

                              {accessories.arrowRestOperation !==
                                "berger_button" && (
                                <select
                                  value={
                                    accessories.arrowRestHeightCompliance ||
                                    ""
                                  }
                                  onChange={(e) =>
                                    updateBowAccessories(bow.id, {
                                      arrowRestHeightCompliance: e.target
                                        .value
                                        ? (e.target.value as
                                            | "compliant"
                                            | "non_compliant"
                                            | "not_checked")
                                        : undefined,
                                    })
                                  }
                                  className={inputClass}
                                >
                                  <option value="">
                                    Conformité en hauteur non renseignée
                                  </option>
                                  <option value="compliant">Conforme</option>
                                  <option value="non_compliant">
                                    Non conforme
                                  </option>
                                  <option value="not_checked">
                                    Non vérifiée
                                  </option>
                                </select>
                              )}
                            </>
                          )}
                        </div>

                        <div>
                          <label className="text-sm font-medium">
                            Stabilisateur utilisé
                          </label>
                          <select
                            value={
                              accessories.stabilizerUsed === undefined
                                ? ""
                                : accessories.stabilizerUsed
                                  ? "yes"
                                  : "no"
                            }
                            onChange={(e) =>
                              updateBowAccessories(bow.id, {
                                stabilizerUsed:
                                  e.target.value === ""
                                    ? undefined
                                    : e.target.value === "yes",
                                ...(e.target.value !== "yes"
                                  ? { stabilizerBrandModel: "" }
                                  : {}),
                              })
                            }
                            className={inputClass}
                          >
                            <option value="">Non renseigné</option>
                            <option value="yes">Oui</option>
                            <option value="no">Non</option>
                          </select>
                          {accessories.stabilizerUsed === true && (
                            <input
                              value={accessories.stabilizerBrandModel || ""}
                              onChange={(e) =>
                                updateBowAccessories(bow.id, {
                                  stabilizerBrandModel: e.target.value,
                                })
                              }
                              placeholder="Marque et modèle"
                              className={inputClass}
                            />
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="mt-6 border-t border-slate-200 pt-5">
                      <h4 className="font-semibold">Méthode de tir habituelle</h4>

                      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label className="text-sm font-medium">
                            Prise de corde
                          </label>
                          <select
                            value={method.stringGrip || ""}
                            onChange={(e) =>
                              updateBowShootingMethod(bow.id, {
                                stringGrip: e.target.value
                                  ? (e.target.value as
                                      | "mediterranean"
                                      | "three_under"
                                      | "thumb"
                                      | "other")
                                  : undefined,
                              })
                            }
                            className={inputClass}
                          >
                            <option value="">Non renseignée</option>
                            <option value="mediterranean">
                              Méditerranéenne
                            </option>
                            <option value="three_under">Trois doigts dessous</option>
                            <option value="thumb">Au pouce</option>
                            <option value="other">Autre</option>
                          </select>
                        </div>

                        <div>
                          <label className="text-sm font-medium">
                            String walking
                          </label>
                          <select
                            value={
                              method.stringWalking === undefined
                                ? ""
                                : method.stringWalking
                                  ? "yes"
                                  : "no"
                            }
                            onChange={(e) =>
                              updateBowShootingMethod(bow.id, {
                                stringWalking:
                                  e.target.value === ""
                                    ? undefined
                                    : e.target.value === "yes",
                              })
                            }
                            className={inputClass}
                          >
                            <option value="">Non renseigné</option>
                            <option value="yes">Oui</option>
                            <option value="no">Non</option>
                          </select>
                        </div>

                        <div>
                          <label className="text-sm font-medium">
                            Face walking
                          </label>
                          <select
                            value={
                              method.faceWalking === undefined
                                ? ""
                                : method.faceWalking
                                  ? "yes"
                                  : "no"
                            }
                            onChange={(e) =>
                              updateBowShootingMethod(bow.id, {
                                faceWalking:
                                  e.target.value === ""
                                    ? undefined
                                    : e.target.value === "yes",
                              })
                            }
                            className={inputClass}
                          >
                            <option value="">Non renseigné</option>
                            <option value="yes">Oui</option>
                            <option value="no">Non</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className={sectionClass}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Jeux de flèches</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Décrivez chaque jeu de flèches. Vous pourrez en enregistrer
                  plusieurs.
                </p>
              </div>
              <button
                type="button"
                onClick={addArrowSet}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
              >
                + Ajouter un jeu de flèches
              </button>
            </div>

            {arrowSets.length === 0 && (
              <p className="mt-5 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-sm text-slate-500">
                Aucun jeu de flèches renseigné.
              </p>
            )}

            <div className="mt-5 space-y-5">
              {arrowSets.map((arrowSet, index) => (
                <div
                  key={arrowSet.id}
                  className="rounded-lg border border-slate-200 p-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-semibold">
                      Jeu de flèches {index + 1}
                    </h3>
                    <button
                      type="button"
                      onClick={() => removeArrowSet(arrowSet.id)}
                      className="text-sm text-red-600 hover:underline"
                    >
                      Supprimer ce jeu
                    </button>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="text-sm font-medium">Nom *</label>
                      <input
                        value={arrowSet.name}
                        onChange={(e) =>
                          updateArrowSet(arrowSet.id, "name", e.target.value)
                        }
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="text-sm font-medium">Marque</label>
                      <input
                        value={arrowSet.brand || ""}
                        onChange={(e) =>
                          updateArrowSet(arrowSet.id, "brand", e.target.value)
                        }
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="text-sm font-medium">Modèle</label>
                      <input
                        value={arrowSet.model || ""}
                        onChange={(e) =>
                          updateArrowSet(arrowSet.id, "model", e.target.value)
                        }
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="text-sm font-medium">
                        Matériau du tube
                      </label>
                      <select
                        value={arrowSet.shaftMaterial || ""}
                        onChange={(e) =>
                          updateArrowSet(
                            arrowSet.id,
                            "shaftMaterial",
                            e.target.value || undefined
                          )
                        }
                        className={inputClass}
                      >
                        <option value="">Non renseigné</option>
                        <option value="wood">Bois</option>
                        <option value="bamboo">Bambou</option>
                        <option value="aluminium">Aluminium</option>
                        <option value="carbon">Carbone</option>
                        <option value="aluminium_carbon">
                          Aluminium-carbone
                        </option>
                        <option value="other">Autre</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-sm font-medium">
                        Longueur (pouces)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        value={arrowSet.lengthInches ?? ""}
                        onChange={(e) =>
                          updateArrowSet(
                            arrowSet.id,
                            "lengthInches",
                            optionalNumber(e.target.value)
                          )
                        }
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="text-sm font-medium">Spine</label>
                      <input
                        value={arrowSet.spine || ""}
                        onChange={(e) =>
                          updateArrowSet(arrowSet.id, "spine", e.target.value)
                        }
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="text-sm font-medium">
                        Diamètre (mm)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={arrowSet.diameterMm ?? ""}
                        onChange={(e) =>
                          updateArrowSet(
                            arrowSet.id,
                            "diameterMm",
                            optionalNumber(e.target.value)
                          )
                        }
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="text-sm font-medium">
                        Masse approximative (grains)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        value={arrowSet.approximateMassGrains ?? ""}
                        onChange={(e) =>
                          updateArrowSet(
                            arrowSet.id,
                            "approximateMassGrains",
                            optionalNumber(e.target.value)
                          )
                        }
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="text-sm font-medium">
                        Type de pointe
                      </label>
                      <input
                        value={arrowSet.pointType || ""}
                        onChange={(e) =>
                          updateArrowSet(
                            arrowSet.id,
                            "pointType",
                            e.target.value
                          )
                        }
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="text-sm font-medium">Empennage</label>
                      <select
                        value={arrowSet.fletchingType || ""}
                        onChange={(e) =>
                          updateArrowSet(
                            arrowSet.id,
                            "fletchingType",
                            e.target.value || undefined
                          )
                        }
                        className={inputClass}
                      >
                        <option value="">Non renseigné</option>
                        <option value="natural_feathers">
                          Plumes naturelles
                        </option>
                        <option value="plastic_vanes">Vanes plastiques</option>
                        <option value="other">Autre</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-sm font-medium">Encoche</label>
                      <input
                        value={arrowSet.nockType || ""}
                        onChange={(e) =>
                          updateArrowSet(
                            arrowSet.id,
                            "nockType",
                            e.target.value
                          )
                        }
                        className={inputClass}
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="text-sm font-medium">
                        Observations
                      </label>
                      <textarea
                        value={arrowSet.notes || ""}
                        onChange={(e) =>
                          updateArrowSet(
                            arrowSet.id,
                            "notes",
                            e.target.value
                          )
                        }
                        rows={3}
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-lg bg-amber-500 px-6 py-3 font-semibold text-slate-950 disabled:opacity-50"
            >
              {isSaving ? "Enregistrement..." : "Enregistrer l'archer"}
            </button>
            <Link
              href="/archers"
              className="rounded-lg border border-slate-300 px-6 py-3 font-medium"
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