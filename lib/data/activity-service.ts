import type {
  Activity,
  ActivityCourse,
  ActivityParticipant,
  ActivityParticipantIdentitySnapshot,
  CompetitionRegistrationSnapshot,
  License,
  Membership,
  Organization,
  OfficialScore,
  ManualPelotonScoreSheet,
  ScoreSheet,
  ShotRecord,
  ActivityParticipantStatus,
  ActivityParticipantVisitorIdentity,
  ActivityStatus,
  ActivityType,
  PersonalActivityRecord,
} from "@/lib/models";
import { readCapturedLegacyValue } from "@/lib/data/legacy-migration";
import { getLocalCalendarDate } from "@/lib/models";
import { ensureOrganizationDataReady } from "@/lib/data/organization-service";
import { listActiveArchers, type AvailableArcher } from "@/lib/data/archer-directory-service";
import { requestToPromise, withAppTransaction } from "@/lib/data/indexed-db";
import {
  getAllRecords,
  getRecordByKey,
  getRecordsByIndex,
} from "@/lib/data/repository";

function canonicalTrainingSheetForParticipant(
  sheets: ScoreSheet[],
  courseId: string,
  participantId: string,
): ScoreSheet | undefined {
  return sheets
    .filter((sheet) => sheet.courseId === courseId && sheet.activityParticipantId === participantId
      && (sheet.markingRole ?? "single") === "single" && !sheet.revisionOfScoreSheetId && !sheet.correctionRoundId)
    .sort((left, right) => {
      const leftDate = new Date(left.updatedAt ?? left.createdAt).getTime() || 0;
      const rightDate = new Date(right.updatedAt ?? right.createdAt).getTime() || 0;
      return leftDate - rightDate || left.id.localeCompare(right.id);
    })
    .at(-1);
}

const LEGACY_ACTIVITIES_KEY = "archery-manager-activities";
const LEGACY_PARTICIPANTS_KEY = "archery-manager-activity-participants";
const LEGACY_ARCHERS_KEY = "archers";
const LEGACY_ARCHIVED_ARCHERS_KEY = "archivedArchers";
const ACTIVITY_MIGRATION_KEY = "training-activities-local-storage-v1";

const ACTIVITY_TYPES: readonly ActivityType[] = [
  "individual_training",
  "collective_training",
  "open_training",
  "competition",
  "friendly_competition",
];

const ACTIVITY_STATUSES: readonly ActivityStatus[] = [
  "planned",
  "open",
  "in_progress",
  "completed",
  "cancelled",
];

const PARTICIPANT_STATUSES: readonly ActivityParticipantStatus[] = [
  "registered",
  "present",
  "withdrawn",
  "completed",
];

export type TrainingActivityType = "individual_training" | "collective_training";

/**
 * Génère un identifiant compatible avec les navigateurs mobiles en HTTP local.
 * crypto.randomUUID() est réservé aux contextes sécurisés ; getRandomValues()
 * reste disponible sur les navigateurs qui ouvrent l'application via Tailscale.
 */
function createActivityId(): string {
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

export type CreateTrainingActivityInput = {
  title: string;
  type: TrainingActivityType;
  organizationId?: string;
  description?: string;
  location?: string;
  startsAt: string;
  endsAt?: string;
  scoringEnabled: boolean;
  individualArcherId?: string;
};

export type UpdateTrainingActivityInput = Pick<
  Activity,
  "title" | "description" | "location" | "startsAt" | "endsAt" | "status" | "scoringEnabled"
> & {
  /** undefined = conserver l'organisation actuelle ; null = retirer l'organisation. */
  organizationId?: string | null;
};

export type CreateVisitorInput = Pick<ActivityParticipantVisitorIdentity, "firstName" | "lastName">;

export type ActivityDataMigrationSummary = {
  importedActivities: number;
  importedParticipants: number;
  skippedActivities: number;
  skippedParticipants: number;
  alreadyMigrated: boolean;
};

let initializationPromise: Promise<ActivityDataMigrationSummary> | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function requiredString(value: unknown): string | undefined {
  const normalized = optionalString(value);
  return normalized;
}

async function readLegacyArray(key: typeof LEGACY_ACTIVITIES_KEY | typeof LEGACY_PARTICIPANTS_KEY | typeof LEGACY_ARCHERS_KEY | typeof LEGACY_ARCHIVED_ARCHERS_KEY): Promise<unknown[]> {
  if (typeof window === "undefined") return [];
  const raw = window.localStorage.getItem(key);
  let parsed: unknown;
  if (raw !== null) {
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch (error) {
      throw new Error(
        `Les anciennes données « ${key} » ne sont pas un JSON valide. Elles sont conservées dans le navigateur, mais ne peuvent pas encore être importées.`,
        { cause: error },
      );
    }
  } else {
    // Si la clé a été effacée depuis la capture initiale, utiliser sa copie
    // conservée dans legacyCollections plutôt que perdre les données historiques.
    parsed = await readCapturedLegacyValue<unknown[]>(key, []);
  }
  if (!Array.isArray(parsed)) {
    throw new Error(`Les anciennes données « ${key} » ne contiennent pas une liste valide.`);
  }
  return parsed;
}

function normalizeIdentity(value: unknown): ActivityParticipantIdentitySnapshot | undefined {
  if (!isRecord(value)) return undefined;
  const firstName = requiredString(value.firstName);
  const lastName = requiredString(value.lastName);
  if (!firstName || !lastName) return undefined;
  return {
    firstName,
    lastName,
    birthDate: optionalString(value.birthDate),
    email: optionalString(value.email),
    phone: optionalString(value.phone),
  };
}

function normalizeStoredArcher(value: unknown): AvailableArcher | undefined {
  if (!isRecord(value)) return undefined;
  const id = requiredString(value.id);
  const firstName = requiredString(value.firstName);
  const lastName = requiredString(value.lastName);
  if (!id || !firstName || !lastName) return undefined;
  const recordStatus = value.recordStatus === "provisional" ? "provisional" : "complete";
  return {
    id,
    firstName,
    lastName,
    birthDate: optionalString(value.birthDate),
    email: optionalString(value.email),
    phone: optionalString(value.phone),
    photo: optionalString(value.photo),
    recordStatus,
  };
}

function normalizeLegacyActivity(value: unknown, now: string): Activity | undefined {
  if (!isRecord(value)) return undefined;
  const id = requiredString(value.id);
  const title = requiredString(value.title);
  const type = value.type;
  const startsAt = requiredString(value.startsAt);
  if (!id || !title || typeof type !== "string" || !ACTIVITY_TYPES.includes(type as ActivityType) || !startsAt) {
    return undefined;
  }
  const status = typeof value.status === "string" && ACTIVITY_STATUSES.includes(value.status as ActivityStatus)
    ? value.status as ActivityStatus
    : "planned";
  return {
    id,
    organizationId: optionalString(value.organizationId),
    title,
    type: type as ActivityType,
    status,
    description: optionalString(value.description),
    location: optionalString(value.location),
    startsAt,
    endsAt: optionalString(value.endsAt),
    scoringEnabled: typeof value.scoringEnabled === "boolean" ? value.scoringEnabled : true,
    createdAt: optionalString(value.createdAt) ?? now,
    updatedAt: optionalString(value.updatedAt),
  };
}

function normalizeLegacyParticipant(
  value: unknown,
  activityIds: ReadonlySet<string>,
  archersById: ReadonlyMap<string, AvailableArcher>,
  now: string,
): ActivityParticipant | undefined {
  if (!isRecord(value)) return undefined;
  const id = requiredString(value.id);
  const activityId = requiredString(value.activityId);
  if (!id || !activityId || !activityIds.has(activityId)) return undefined;

  const archerProfileId = optionalString(value.archerProfileId);
  const visitorIdentity = normalizeIdentity(value.visitorIdentity);
  if (!archerProfileId && !visitorIdentity) return undefined;

  const status = typeof value.status === "string" && PARTICIPANT_STATUSES.includes(value.status as ActivityParticipantStatus)
    ? value.status as ActivityParticipantStatus
    : "registered";
  const identitySnapshot = visitorIdentity ?? (archerProfileId ? archersById.get(archerProfileId) : undefined);
  const base = {
    id,
    activityId,
    status,
    arrivedAt: optionalString(value.arrivedAt),
    declaredCategoryId: optionalString(value.declaredCategoryId),
    confirmedCategoryId: optionalString(value.confirmedCategoryId),
    identitySnapshot: identitySnapshot
      ? {
          firstName: identitySnapshot.firstName,
          lastName: identitySnapshot.lastName,
          birthDate: identitySnapshot.birthDate,
          email: identitySnapshot.email,
          phone: identitySnapshot.phone,
        }
      : undefined,
    createdAt: optionalString(value.createdAt) ?? now,
    updatedAt: optionalString(value.updatedAt),
  };

  if (archerProfileId) {
    return {
      ...base,
      archerProfileId,
      visitorIdentity: visitorIdentity,
    };
  }

  return {
    ...base,
    visitorIdentity: visitorIdentity!,
  };
}

/**
 * Capture les anciennes clés localStorage, puis importe une seule fois les
 * activités et participants historiques dans leurs magasins métier IndexedDB.
 * Les clés localStorage ne sont jamais supprimées ni réécrites.
 */
export async function ensureActivityDataReady(): Promise<ActivityDataMigrationSummary> {
  if (typeof window === "undefined") {
    throw new Error("Les entraînements sont accessibles uniquement depuis le navigateur.");
  }
  if (initializationPromise) return initializationPromise;

  initializationPromise = (async () => {
    const existingMarker = await getRecordByKey("metadata", ACTIVITY_MIGRATION_KEY);
    if (existingMarker) {
      return {
        importedActivities: 0,
        importedParticipants: 0,
        skippedActivities: 0,
        skippedParticipants: 0,
        alreadyMigrated: true,
      };
    }

    // Les clés d'origine sont lues sans être supprimées ni réécrites. On évite
    // ici de dupliquer tout l'annuaire et ses photos dans legacyCollections.
    const now = new Date().toISOString();
    const [legacyActivities, legacyParticipants, rawLegacyArchers, rawArchivedArchers] = await Promise.all([
      readLegacyArray(LEGACY_ACTIVITIES_KEY),
      readLegacyArray(LEGACY_PARTICIPANTS_KEY),
      readLegacyArray(LEGACY_ARCHERS_KEY),
      readLegacyArray(LEGACY_ARCHIVED_ARCHERS_KEY),
    ]);
    const legacyArchers = [...rawArchivedArchers, ...rawLegacyArchers]
      .map(normalizeStoredArcher)
      .filter((item): item is AvailableArcher => Boolean(item));
    const archersById = new Map(legacyArchers.map((archer) => [archer.id, archer]));

    return withAppTransaction(
      ["activities", "activityParticipants", "metadata"],
      "readwrite",
      async (transaction) => {
        const metadataStore = transaction.objectStore("metadata");
        const marker = await requestToPromise(metadataStore.get(ACTIVITY_MIGRATION_KEY));
        if (marker) {
          return {
            importedActivities: 0,
            importedParticipants: 0,
            skippedActivities: 0,
            skippedParticipants: 0,
            alreadyMigrated: true,
          };
        }

        const activitiesStore = transaction.objectStore("activities");
        const participantsStore = transaction.objectStore("activityParticipants");
        const existingActivities = await requestToPromise(activitiesStore.getAll()) as Activity[];
        const existingParticipants = await requestToPromise(participantsStore.getAll()) as ActivityParticipant[];
        const existingActivityIds = new Set(existingActivities.map((item) => item.id));
        const existingParticipantIds = new Set(existingParticipants.map((item) => item.id));

        const normalizedActivities = legacyActivities
          .map((item) => normalizeLegacyActivity(item, now))
          .filter((item): item is Activity => Boolean(item));
        const newActivities = normalizedActivities.filter((item) => !existingActivityIds.has(item.id));
        const allActivityIds = new Set([...existingActivityIds, ...newActivities.map((item) => item.id)]);

        const normalizedParticipants = legacyParticipants
          .map((item) => normalizeLegacyParticipant(item, allActivityIds, archersById, now))
          .filter((item): item is ActivityParticipant => Boolean(item));
        const newParticipants = normalizedParticipants.filter((item) => !existingParticipantIds.has(item.id));

        for (const activity of newActivities) {
          await requestToPromise(activitiesStore.put(activity));
        }
        for (const participant of newParticipants) {
          await requestToPromise(participantsStore.put(participant));
        }

        const summary: ActivityDataMigrationSummary = {
          importedActivities: newActivities.length,
          importedParticipants: newParticipants.length,
          skippedActivities: legacyActivities.length - normalizedActivities.length,
          skippedParticipants: legacyParticipants.length - normalizedParticipants.length,
          alreadyMigrated: false,
        };
        await requestToPromise(metadataStore.put({
          key: ACTIVITY_MIGRATION_KEY,
          value: summary,
          updatedAt: now,
        }));
        return summary;
      },
    );
  })().catch((error: unknown) => {
    initializationPromise = null;
    throw error;
  });

  return initializationPromise;
}

export async function listActivities(): Promise<Activity[]> {
  await ensureActivityDataReady();
  const activities = await getAllRecords("activities");
  return activities.slice().sort((a, b) => b.startsAt.localeCompare(a.startsAt));
}

export async function getActivity(activityId: string): Promise<Activity | undefined> {
  await ensureActivityDataReady();
  return getRecordByKey("activities", activityId);
}

/** Enregistre le logo propre à une compétition, fourni par son organisateur. */
export async function updateCompetitionOrganizerLogo(
  activityId: string,
  mediaAssetId?: string,
): Promise<Activity> {
  await ensureActivityDataReady();
  return withAppTransaction(["activities", "mediaAssets"], "readwrite", async (transaction) => {
    const activities = transaction.objectStore("activities");
    const current = await requestToPromise(activities.get(activityId)) as Activity | undefined;
    if (!current) throw new Error("Cette compétition n'existe plus.");
    if (current.type !== "competition" && current.type !== "friendly_competition") {
      throw new Error("Le logo propre à l'organisateur est réservé aux compétitions.");
    }
    if (mediaAssetId) {
      const asset = await requestToPromise(transaction.objectStore("mediaAssets").get(mediaAssetId));
      if (!asset) throw new Error("Le fichier du logo est introuvable.");
    }
    const updated: Activity = {
      ...current,
      organizerLogoMediaAssetId: mediaAssetId || undefined,
      updatedAt: new Date().toISOString(),
    };
    await requestToPromise(activities.put(updated));
    return updated;
  });
}

export async function getActivityParticipants(activityId: string): Promise<ActivityParticipant[]> {
  await ensureActivityDataReady();
  const participants = await getRecordsByIndex("activityParticipants", "activityId", activityId);
  return participants.slice().sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/**
 * Lit les archers existants dans l'annuaire historique encore utilisé par le
 * module Archers. Cette lecture est temporaire : les activités/participants,
 * eux, sont enregistrés dans IndexedDB. Aucun profil permanent n'est créé ici.
 */
export async function listAvailableArchers(): Promise<AvailableArcher[]> {
  await ensureActivityDataReady();
  return listActiveArchers();
}

function identityFromArcher(archer: AvailableArcher): ActivityParticipantIdentitySnapshot {
  return {
    firstName: archer.firstName,
    lastName: archer.lastName,
    birthDate: archer.birthDate,
    email: archer.email,
    phone: archer.phone,
  };
}

function validateTrainingInput(input: CreateTrainingActivityInput): void {
  if (!input.title.trim()) throw new Error("Le nom de l'entraînement est obligatoire.");
  if (!input.startsAt || Number.isNaN(new Date(input.startsAt).getTime())) {
    throw new Error("La date et l'heure de début sont obligatoires et doivent être valides.");
  }
  if (input.endsAt && Number.isNaN(new Date(input.endsAt).getTime())) {
    throw new Error("La date de fin est invalide.");
  }
  if (input.endsAt && new Date(input.endsAt).getTime() < new Date(input.startsAt).getTime()) {
    throw new Error("La date de fin ne peut pas précéder la date de début.");
  }
  if (input.type !== "individual_training" && input.type !== "collective_training") {
    throw new Error("Seuls les entraînements individuels et collectifs peuvent être créés en V1.");
  }
  if (input.type === "individual_training" && !input.individualArcherId) {
    throw new Error("Un archer doit être sélectionné pour un entraînement individuel.");
  }
}

export async function createTrainingActivity(
  input: CreateTrainingActivityInput,
): Promise<Activity> {
  await ensureActivityDataReady();
  validateTrainingInput(input);

  const organizationId = optionalString(input.organizationId);
  if (organizationId) await ensureOrganizationDataReady();

  let individualArcher: AvailableArcher | undefined;
  if (input.type === "individual_training") {
    const archers = await listAvailableArchers();
    individualArcher = archers.find((item) => item.id === input.individualArcherId);
    if (!individualArcher) {
      throw new Error("L'archer sélectionné n'existe plus dans l'annuaire actif.");
    }
  }

  const now = new Date().toISOString();
  const activity: Activity = {
    id: createActivityId(),
    title: input.title.trim(),
    type: input.type,
    organizationId,
    status: "planned",
    description: optionalString(input.description),
    location: optionalString(input.location),
    startsAt: new Date(input.startsAt).toISOString(),
    endsAt: input.endsAt ? new Date(input.endsAt).toISOString() : undefined,
    scoringEnabled: input.scoringEnabled,
    createdAt: now,
    updatedAt: now,
  };

  const transactionStores: ("activities" | "activityParticipants" | "organizations")[] = ["activities"];
  if (individualArcher) transactionStores.push("activityParticipants");
  if (organizationId) transactionStores.push("organizations");
  await withAppTransaction(
    transactionStores,
    "readwrite",
    async (transaction) => {
      if (organizationId) {
        const organization = await requestToPromise(transaction.objectStore("organizations").get(organizationId)) as Organization | undefined;
        if (!organization || !organization.isActive) throw new Error("L'organisation sélectionnée est introuvable ou inactive.");
      }
      await requestToPromise(transaction.objectStore("activities").add(activity));
      if (individualArcher) {
        const participant: ActivityParticipant = {
          id: crypto.randomUUID(),
          activityId: activity.id,
          archerProfileId: individualArcher.id,
          identitySnapshot: identityFromArcher(individualArcher),
          status: "registered",
          createdAt: now,
          updatedAt: now,
        };
        await requestToPromise(transaction.objectStore("activityParticipants").add(participant));
      }
    },
  );

  return activity;
}

export async function updateTrainingActivity(
  activityId: string,
  input: UpdateTrainingActivityInput,
): Promise<Activity> {
  await ensureActivityDataReady();
  if (!input.title.trim()) throw new Error("Le nom de l'entraînement est obligatoire.");
  if (Number.isNaN(new Date(input.startsAt).getTime())) throw new Error("La date de début est invalide.");
  if (input.endsAt && Number.isNaN(new Date(input.endsAt).getTime())) {
    throw new Error("La date de fin est invalide.");
  }
  if (input.endsAt && new Date(input.endsAt).getTime() < new Date(input.startsAt).getTime()) {
    throw new Error("La date de fin ne peut pas précéder la date de début.");
  }

  if (input.organizationId !== undefined) await ensureOrganizationDataReady();
  return withAppTransaction(input.organizationId !== undefined ? ["activities", "activityCourses", "activityParticipants", "scoreSheets", "organizations"] : ["activities", "activityCourses", "activityParticipants", "scoreSheets"], "readwrite", async (transaction) => {
    const store = transaction.objectStore("activities");
    const current = await requestToPromise(store.get(activityId)) as Activity | undefined;
    if (!current) throw new Error("Cet entraînement n'existe plus.");
    if (current.type !== "individual_training" && current.type !== "collective_training") {
      throw new Error("Cette activité n'est pas modifiable dans la V1 des entraînements.");
    }
    const nextOrganizationId = input.organizationId === undefined ? current.organizationId : optionalString(input.organizationId);
    if (nextOrganizationId && nextOrganizationId !== current.organizationId) {
      const organization = await requestToPromise(transaction.objectStore("organizations").get(nextOrganizationId)) as Organization | undefined;
      if (!organization || !organization.isActive) throw new Error("L'organisation sélectionnée est introuvable ou inactive.");
    }
    const now = new Date().toISOString();
    if (current.status === "cancelled" && input.status !== "cancelled") {
      throw new Error("Un entraînement annulé ne peut pas être réouvert.");
    }
    if (current.status === "completed" && input.status === "cancelled") {
      throw new Error("Un entraînement terminé doit d'abord être réouvert avant de pouvoir être annulé.");
    }
    if (current.status !== "completed" && input.status === "completed") {
      const courses = await requestToPromise(transaction.objectStore("activityCourses").index("activityId").getAll(activityId)) as ActivityCourse[];
      const openCourses = courses.filter((course) => course.targetMode === "open");
      if (current.type === "collective_training") {
        const unvalidated = openCourses.filter((course) => !course.validatedTargetCount || !course.targetCountValidatedAt);
        if (unvalidated.length) {
          throw new Error("Avant de clôturer l'entraînement, le marqueur doit valider le nombre final commun de cibles de chaque parcours Open.");
        }
      } else if (current.type === "individual_training" && current.scoringEnabled !== false && openCourses.length) {
        const participants = await requestToPromise(transaction.objectStore("activityParticipants").index("activityId").getAll(activityId)) as ActivityParticipant[];
        const activeParticipants = participants.filter((participant) => participant.status !== "withdrawn");
        const allSheets = await requestToPromise(transaction.objectStore("scoreSheets").index("activityId").getAll(activityId)) as ScoreSheet[];
        const missingValidation = openCourses.some((course) => activeParticipants.some((participant) =>
          !canonicalTrainingSheetForParticipant(allSheets, course.id, participant.id)?.validatedTargetCount,
        ));
        if (missingValidation) {
          throw new Error("Avant de clôturer l'entraînement individuel Open, le marqueur doit valider le nombre final de cibles sur chaque feuille.");
        }
      }
    }
    const closureHistory = [...(current.closureHistory ?? [])];
    if (current.status !== "completed" && input.status === "completed") {
      closureHistory.push({ completedAt: now });
    } else if (current.status === "completed" && input.status !== "completed") {
      const openClosureIndex = closureHistory.map((item) => item.reopenedAt ? -1 : 1).lastIndexOf(1);
      if (openClosureIndex >= 0) {
        closureHistory[openClosureIndex] = { ...closureHistory[openClosureIndex], reopenedAt: now };
      } else {
        // Ancienne activité déjà terminée avant l'introduction de l'historique :
        // la date de clôture reste inconnue plutôt que d'être inventée.
        closureHistory.push({ reopenedAt: now });
      }
    }
    const updated: Activity = {
      ...current,
      title: input.title.trim(),
      description: optionalString(input.description),
      location: optionalString(input.location),
      organizationId: nextOrganizationId,
      startsAt: new Date(input.startsAt).toISOString(),
      endsAt: input.endsAt ? new Date(input.endsAt).toISOString() : undefined,
      status: input.status,
      scoringEnabled: input.scoringEnabled,
      closureHistory,
      updatedAt: now,
    };
    await requestToPromise(store.put(updated));
    return updated;
  });
}

export async function completeTrainingActivity(activityId: string): Promise<Activity> {
  await ensureActivityDataReady();
  return withAppTransaction(["activities", "activityCourses", "activityParticipants", "scoreSheets"], "readwrite", async (transaction) => {
    const store = transaction.objectStore("activities");
    const current = await requestToPromise(store.get(activityId)) as Activity | undefined;
    if (!current) throw new Error("Cet entraînement n'existe plus.");
    if (!["individual_training", "collective_training", "open_training"].includes(current.type)) {
      throw new Error("Seul un entraînement peut être clôturé par cette action.");
    }
    if (current.status === "cancelled") throw new Error("Un entraînement annulé ne peut pas être clôturé.");
    if (current.status === "completed") return current;
    const courses = await requestToPromise(transaction.objectStore("activityCourses").index("activityId").getAll(activityId)) as ActivityCourse[];
    const openCourses = courses.filter((course) => course.targetMode === "open");
    if (current.type === "collective_training") {
      const unvalidated = openCourses.filter((course) => !course.validatedTargetCount || !course.targetCountValidatedAt);
      if (unvalidated.length) {
        throw new Error("Avant de clôturer l'entraînement, le marqueur doit valider le nombre final commun de cibles de chaque parcours Open.");
      }
    } else if (current.type === "individual_training" && current.scoringEnabled !== false && openCourses.length) {
      const participants = await requestToPromise(transaction.objectStore("activityParticipants").index("activityId").getAll(activityId)) as ActivityParticipant[];
      const activeParticipants = participants.filter((participant) => participant.status !== "withdrawn");
      const allSheets = await requestToPromise(transaction.objectStore("scoreSheets").index("activityId").getAll(activityId)) as ScoreSheet[];
      const missingValidation = openCourses.some((course) => activeParticipants.some((participant) =>
        !canonicalTrainingSheetForParticipant(allSheets, course.id, participant.id)?.validatedTargetCount,
      ));
      if (missingValidation) {
        throw new Error("Avant de clôturer l'entraînement individuel Open, le marqueur doit valider le nombre final de cibles sur chaque feuille.");
      }
    }
    const now = new Date().toISOString();
    const updated: Activity = {
      ...current,
      status: "completed",
      closureHistory: [...(current.closureHistory ?? []), { completedAt: now }],
      updatedAt: now,
    };
    await requestToPromise(store.put(updated));
    return updated;
  });
}

export async function addArcherToActivity(
  activityId: string,
  archerId: string,
): Promise<ActivityParticipant> {
  await ensureActivityDataReady();
  const archer = (await listAvailableArchers()).find((item) => item.id === archerId);
  if (!archer) throw new Error("Cet archer n'est pas présent dans l'annuaire actif.");

  return withAppTransaction(["activities", "activityParticipants"], "readwrite", async (transaction) => {
    const activity = await requestToPromise(transaction.objectStore("activities").get(activityId)) as Activity | undefined;
    if (!activity) throw new Error("Activité introuvable.");
    const isCompetition = activity.type === "competition" || activity.type === "friendly_competition";
    if (activity.type !== "collective_training" && !isCompetition) {
      throw new Error("L'ajout de participants est réservé aux entraînements collectifs et aux compétitions.");
    }
    if (activity.status === "completed" || activity.status === "cancelled" || (isCompetition && activity.status === "in_progress")) {
      throw new Error(isCompetition
        ? "La compétition a commencé ou est clôturée ; aucun compétiteur ne peut être ajouté."
        : "Cet entraînement est clôturé ; aucun participant ne peut être ajouté.");
    }
    if (isCompetition && (!Number.isFinite(new Date(activity.startsAt).getTime()) || Date.now() >= new Date(activity.startsAt).getTime())) {
      throw new Error("La liste des compétiteurs est verrouillée à partir de l'heure de début de la compétition.");
    }

    const store = transaction.objectStore("activityParticipants");
    const existing = await requestToPromise(store.index("activityId").getAll(activityId)) as ActivityParticipant[];
    const existingParticipant = existing.find((item) => item.archerProfileId === archerId);
    if (existingParticipant) {
      if (existingParticipant.status === "withdrawn") {
        const restored: ActivityParticipant = {
          ...existingParticipant,
          status: isCompetition ? "registered" : "present",
          arrivedAt: isCompetition ? undefined : new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        await requestToPromise(store.put(restored));
        return restored;
      }
      throw new Error(isCompetition
        ? "Cet archer est déjà inscrit à cette compétition."
        : "Cet archer participe déjà à cet entraînement.");
    }

    const now = new Date().toISOString();
    const participant: ActivityParticipant = {
      id: crypto.randomUUID(),
      activityId,
      archerProfileId: archer.id,
      identitySnapshot: identityFromArcher(archer),
      status: isCompetition ? "registered" : "present",
      arrivedAt: isCompetition ? undefined : now,
      createdAt: now,
      updatedAt: now,
    };
    await requestToPromise(store.add(participant));
    return participant;
  });
}

export async function addVisitorToActivity(
  activityId: string,
  input: CreateVisitorInput,
): Promise<ActivityParticipant> {
  await ensureActivityDataReady();
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  if (!firstName || !lastName) throw new Error("Le prénom et le nom du visiteur sont obligatoires.");

  return withAppTransaction(["activities", "activityParticipants"], "readwrite", async (transaction) => {
    const activity = await requestToPromise(transaction.objectStore("activities").get(activityId)) as Activity | undefined;
    if (!activity) throw new Error("Entraînement introuvable.");
    if (activity.type !== "collective_training") {
      throw new Error("Les visiteurs peuvent être ajoutés aux entraînements collectifs.");
    }
    if (activity.status === "completed" || activity.status === "cancelled") {
      throw new Error("Cet entraînement est clôturé ; aucun participant ne peut être ajouté.");
    }

    const now = new Date().toISOString();
    const identity: ActivityParticipantVisitorIdentity = {
      firstName,
      lastName,
    };
    const participant: ActivityParticipant = {
      id: crypto.randomUUID(),
      activityId,
      visitorIdentity: identity,
      identitySnapshot: { ...identity },
      status: "present",
      arrivedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    await requestToPromise(transaction.objectStore("activityParticipants").add(participant));
    return participant;
  });
}

/**
 * Supprime les données temporaires d'un visiteur après la clôture d'un
 * entraînement collectif. Les fiches et tirs des autres participants restent
 * inchangés. À appeler après avoir transmis la feuille si le visiteur l'a
 * demandée.
 */
export async function deleteVisitorParticipationData(
  activityId: string,
  participantId: string,
): Promise<void> {
  await ensureActivityDataReady();
  return withAppTransaction(
    ["activities", "activityParticipants", "scoreSheets", "shotRecords"],
    "readwrite",
    async (transaction) => {
      const activity = await requestToPromise(
        transaction.objectStore("activities").get(activityId),
      ) as Activity | undefined;
      if (!activity || activity.id !== activityId) throw new Error("Entraînement introuvable.");
      if (activity.type !== "collective_training" || activity.status !== "completed") {
        throw new Error("Les données d'un visiteur ne peuvent être supprimées qu'après la clôture d'un entraînement collectif.");
      }
      const participants = transaction.objectStore("activityParticipants");
      const participant = await requestToPromise(participants.get(participantId)) as ActivityParticipant | undefined;
      if (!participant || participant.activityId !== activityId) throw new Error("Visiteur introuvable dans cet entraînement.");
      if (participant.archerProfileId || !participant.visitorIdentity) {
        throw new Error("Cette opération est réservée aux visiteurs sans fiche permanente.");
      }
      const sheets = await requestToPromise(
        transaction.objectStore("scoreSheets").index("activityParticipantId").getAll(participantId),
      ) as ScoreSheet[];
      const shotStore = transaction.objectStore("shotRecords");
      const sheetStore = transaction.objectStore("scoreSheets");
      for (const sheet of sheets) {
        const shots = await requestToPromise(shotStore.index("scoreSheetId").getAll(sheet.id)) as ShotRecord[];
        for (const shot of shots) await requestToPromise(shotStore.delete(shot.id));
        await requestToPromise(sheetStore.delete(sheet.id));
      }
      await requestToPromise(participants.delete(participantId));
    },
  );
}

export type ArcherTrainingActivitySummary = {
  activity: Activity;
  participant: ActivityParticipant;
  scoreSheetCount: number;
};

/** Séances d'entraînement auxquelles l'archer est personnellement rattaché. */
export async function listTrainingActivitiesForArcher(archerProfileId: string): Promise<ArcherTrainingActivitySummary[]> {
  if (!archerProfileId.trim()) return [];
  return withAppTransaction(["activities", "activityParticipants", "scoreSheets"], "readonly", async (tx) => {
    const [activities, participants, sheets] = await Promise.all([
      requestToPromise(tx.objectStore("activities").getAll()) as Promise<Activity[]>,
      requestToPromise(tx.objectStore("activityParticipants").index("archerProfileId").getAll(archerProfileId)) as Promise<ActivityParticipant[]>,
      requestToPromise(tx.objectStore("scoreSheets").index("archerProfileId").getAll(archerProfileId)) as Promise<ScoreSheet[]>,
    ]);
    const trainingTypes = ["individual_training", "collective_training", "open_training"];
    const activityById = new Map(activities.filter((item) => trainingTypes.includes(item.type)).map((item) => [item.id, item]));
    return participants.flatMap((participant) => {
      const activity = activityById.get(participant.activityId);
      if (!activity || participant.archerProfileId !== archerProfileId) return [];
      return [{
        activity,
        participant,
        scoreSheetCount: sheets.filter((sheet) => sheet.activityId === activity.id
          && sheet.activityParticipantId === participant.id && sheet.archerProfileId === archerProfileId).length,
      }];
    }).sort((a, b) => b.activity.startsAt.localeCompare(a.activity.startsAt));
  });
}

/**
 * Supprime les données d'entraînement visibles dans le compte de l'archer.
 * En collectif, seule sa participation et ses feuilles disparaissent.
 * En individuel, la séance entière est supprimée lorsqu'elle ne contient que
 * cet archer ; les autres participants éventuels restent toujours protégés.
 */
export async function deleteTrainingActivityForArcher(archerProfileId: string, activityId: string): Promise<{ deletedWholeActivity: boolean }> {
  if (!archerProfileId.trim() || !activityId.trim()) throw new Error("L'archer et la séance sont obligatoires.");
  return withAppTransaction(
    [
      "activities", "activityParticipants", "activityCourses", "activityCourseSnapshots",
      "activityTargets", "activityTargetComponents", "activityTargetPositions",
      "activityTargetComponentPositions", "activityTargetShootingConfigurations",
      "activityRulesetSnapshots", "scoreSheets", "shotRecords", "personalActivityRecords",
      "activityEquipmentDeclarations",
    ],
    "readwrite",
    async (tx) => {
      const activityStore = tx.objectStore("activities");
      const activity = await requestToPromise(activityStore.get(activityId)) as Activity | undefined;
      if (!activity || !["individual_training", "collective_training", "open_training"].includes(activity.type)) {
        throw new Error("Cette séance d'entraînement est introuvable.");
      }
      const participantStore = tx.objectStore("activityParticipants");
      const allParticipants = await requestToPromise(participantStore.index("activityId").getAll(activityId)) as ActivityParticipant[];
      const participant = allParticipants.find((item) => item.archerProfileId === archerProfileId);
      if (!participant) throw new Error("Cette séance n'appartient pas au compte de cet archer.");
      const participantIds = new Set([participant.id]);
      const wholeActivity = activity.type === "individual_training" && allParticipants.length === 1;
      const sheetStore = tx.objectStore("scoreSheets");
      const allSheets = await requestToPromise(sheetStore.index("activityId").getAll(activityId)) as ScoreSheet[];
      const ownedSheets = allSheets.filter((sheet) => participantIds.has(sheet.activityParticipantId ?? "")
        && sheet.archerProfileId === archerProfileId);
      const shotStore = tx.objectStore("shotRecords");
      for (const sheet of ownedSheets) {
        const shots = await requestToPromise(shotStore.index("scoreSheetId").getAll(sheet.id)) as ShotRecord[];
        for (const shot of shots) await requestToPromise(shotStore.delete(shot.id));
        await requestToPromise(sheetStore.delete(sheet.id));
      }
      const personalStore = tx.objectStore("personalActivityRecords");
      const personalCopies = await requestToPromise(personalStore.index("archerProfileId").getAll(archerProfileId)) as PersonalActivityRecord[];
      for (const copy of personalCopies) {
        if (copy.activityId === activityId || ownedSheets.some((sheet) => sheet.id === copy.sourceScoreSheetId)) {
          await requestToPromise(personalStore.delete(copy.id));
        }
      }
      await requestToPromise(participantStore.delete(participant.id));

      if (!wholeActivity) return { deletedWholeActivity: false };

      const [courses, courseSnapshots, targets, equipmentDeclarations] = await Promise.all([
        requestToPromise(tx.objectStore("activityCourses").index("activityId").getAll(activityId)) as Promise<ActivityCourse[]>,
        requestToPromise(tx.objectStore("activityCourseSnapshots").index("activityId").getAll(activityId)) as Promise<import("@/lib/models").ActivityCourseSnapshot[]>,
        requestToPromise(tx.objectStore("activityTargets").index("activityId").getAll(activityId)) as Promise<import("@/lib/models").ActivityTarget[]>,
        requestToPromise(tx.objectStore("activityEquipmentDeclarations").index("activityId").getAll(activityId)) as Promise<import("@/lib/models").ActivityEquipmentDeclaration[]>,
      ]);
      const courseIds = new Set(courses.map((item) => item.id));
      const targetIds = new Set(targets.map((item) => item.id));
      const components = await requestToPromise(tx.objectStore("activityTargetComponents").getAll()) as import("@/lib/models").ActivityTargetComponent[];
      const ownedComponents = components.filter((item) => targetIds.has(item.activityTargetId));
      const componentIds = new Set(ownedComponents.map((item) => item.id));
      const positions = await requestToPromise(tx.objectStore("activityTargetPositions").getAll()) as import("@/lib/models").ActivityTargetPosition[];
      const componentPositions = await requestToPromise(tx.objectStore("activityTargetComponentPositions").getAll()) as import("@/lib/models").ActivityTargetComponentPosition[];
      const shootingConfigurations = await requestToPromise(tx.objectStore("activityTargetShootingConfigurations").getAll()) as import("@/lib/models").ActivityTargetShootingConfiguration[];
      const rulesetSnapshots = await requestToPromise(tx.objectStore("activityRulesetSnapshots").getAll()) as import("@/lib/models").ActivityRulesetSnapshot[];
      for (const item of courses) await requestToPromise(tx.objectStore("activityCourses").delete(item.id));
      for (const item of courseSnapshots) await requestToPromise(tx.objectStore("activityCourseSnapshots").delete(item.id));
      for (const item of rulesetSnapshots.filter((item) => courseIds.has(item.courseId))) await requestToPromise(tx.objectStore("activityRulesetSnapshots").delete(item.id));
      for (const item of targets) await requestToPromise(tx.objectStore("activityTargets").delete(item.id));
      for (const item of ownedComponents) await requestToPromise(tx.objectStore("activityTargetComponents").delete(item.id));
      for (const item of positions.filter((position) => targetIds.has(position.activityTargetId))) await requestToPromise(tx.objectStore("activityTargetPositions").delete(item.id));
      for (const item of componentPositions.filter((position) => componentIds.has(position.targetComponentId))) await requestToPromise(tx.objectStore("activityTargetComponentPositions").delete(item.id));
      for (const item of shootingConfigurations.filter((configuration) => targetIds.has(configuration.activityTargetId))) await requestToPromise(tx.objectStore("activityTargetShootingConfigurations").delete(item.id));
      for (const item of equipmentDeclarations) await requestToPromise(tx.objectStore("activityEquipmentDeclarations").delete(item.id));
      await requestToPromise(activityStore.delete(activityId));
      return { deletedWholeActivity: true };
    },
  );
}


/**
 * Suppression complète d'une séance d'entraînement depuis la gestion générale
 * des Activités. Cette action retire la séance commune et toutes les participations.
 * Les activités de compétition ne sont jamais supprimables par cette fonction.
 */
export async function deleteTrainingActivity(activityId: string): Promise<void> {
  if (!activityId.trim()) throw new Error("La séance à supprimer est obligatoire.");
  return withAppTransaction(
    ["activities", "activityParticipants", "activityCourses", "activityCourseSnapshots",
      "activityTargets", "activityTargetComponents", "activityTargetPositions",
      "activityTargetComponentPositions", "activityTargetShootingConfigurations",
      "activityRulesetSnapshots", "scoreSheets", "shotRecords", "personalActivityRecords",
      "activityEquipmentDeclarations", "scoreSheetReceipts", "scoreSheetReceiptResolutions"],
    "readwrite",
    async (tx) => {
      const activityStore = tx.objectStore("activities");
      const activity = await requestToPromise(activityStore.get(activityId)) as Activity | undefined;
      if (!activity || !["individual_training", "collective_training", "open_training"].includes(activity.type)) {
        throw new Error("Cette séance d'entraînement est introuvable ou ne peut pas être supprimée ici.");
      }
      const [participants, courses, courseSnapshots, targets, equipmentDeclarations, sheets] = await Promise.all([
        requestToPromise(tx.objectStore("activityParticipants").index("activityId").getAll(activityId)) as Promise<ActivityParticipant[]>,
        requestToPromise(tx.objectStore("activityCourses").index("activityId").getAll(activityId)) as Promise<ActivityCourse[]>,
        requestToPromise(tx.objectStore("activityCourseSnapshots").index("activityId").getAll(activityId)) as Promise<import("@/lib/models").ActivityCourseSnapshot[]>,
        requestToPromise(tx.objectStore("activityTargets").index("activityId").getAll(activityId)) as Promise<import("@/lib/models").ActivityTarget[]>,
        requestToPromise(tx.objectStore("activityEquipmentDeclarations").index("activityId").getAll(activityId)) as Promise<import("@/lib/models").ActivityEquipmentDeclaration[]>,
        requestToPromise(tx.objectStore("scoreSheets").index("activityId").getAll(activityId)) as Promise<ScoreSheet[]>,
      ]);
      const sheetIds = new Set(sheets.map((sheet) => sheet.id));
      const shotStore = tx.objectStore("shotRecords");
      for (const sheet of sheets) {
        const shots = await requestToPromise(shotStore.index("scoreSheetId").getAll(sheet.id)) as ShotRecord[];
        for (const shot of shots) await requestToPromise(shotStore.delete(shot.id));
      }
      const receipts = await requestToPromise(tx.objectStore("scoreSheetReceipts").getAll()) as Array<{ id: string; scoreSheetId: string }>;
      const receiptIds = new Set(receipts.filter((receipt) => sheetIds.has(receipt.scoreSheetId)).map((receipt) => receipt.id));
      for (const receipt of receipts) if (receiptIds.has(receipt.id)) await requestToPromise(tx.objectStore("scoreSheetReceipts").delete(receipt.id));
      const resolutions = await requestToPromise(tx.objectStore("scoreSheetReceiptResolutions").getAll()) as Array<{ id: string; selectedReceiptId?: string }>;
      for (const resolution of resolutions) if (resolution.selectedReceiptId && receiptIds.has(resolution.selectedReceiptId)) {
        await requestToPromise(tx.objectStore("scoreSheetReceiptResolutions").delete(resolution.id));
      }
      for (const sheet of sheets) await requestToPromise(tx.objectStore("scoreSheets").delete(sheet.id));
      const personalRecords = await requestToPromise(tx.objectStore("personalActivityRecords").getAll()) as PersonalActivityRecord[];
      for (const record of personalRecords) if (record.activityId === activityId || (record.sourceScoreSheetId && sheetIds.has(record.sourceScoreSheetId))) {
        await requestToPromise(tx.objectStore("personalActivityRecords").delete(record.id));
      }
      for (const participant of participants) await requestToPromise(tx.objectStore("activityParticipants").delete(participant.id));
      const courseIds = new Set(courses.map((course) => course.id));
      const targetIds = new Set(targets.map((target) => target.id));
      const components = await requestToPromise(tx.objectStore("activityTargetComponents").getAll()) as import("@/lib/models").ActivityTargetComponent[];
      const ownedComponents = components.filter((component) => targetIds.has(component.activityTargetId));
      const componentIds = new Set(ownedComponents.map((component) => component.id));
      const positions = await requestToPromise(tx.objectStore("activityTargetPositions").getAll()) as import("@/lib/models").ActivityTargetPosition[];
      const componentPositions = await requestToPromise(tx.objectStore("activityTargetComponentPositions").getAll()) as import("@/lib/models").ActivityTargetComponentPosition[];
      const shootingConfigurations = await requestToPromise(tx.objectStore("activityTargetShootingConfigurations").getAll()) as import("@/lib/models").ActivityTargetShootingConfiguration[];
      const rulesetSnapshots = await requestToPromise(tx.objectStore("activityRulesetSnapshots").getAll()) as import("@/lib/models").ActivityRulesetSnapshot[];
      for (const course of courses) await requestToPromise(tx.objectStore("activityCourses").delete(course.id));
      for (const snapshot of courseSnapshots) await requestToPromise(tx.objectStore("activityCourseSnapshots").delete(snapshot.id));
      for (const snapshot of rulesetSnapshots) if (courseIds.has(snapshot.courseId)) await requestToPromise(tx.objectStore("activityRulesetSnapshots").delete(snapshot.id));
      for (const target of targets) await requestToPromise(tx.objectStore("activityTargets").delete(target.id));
      for (const component of ownedComponents) await requestToPromise(tx.objectStore("activityTargetComponents").delete(component.id));
      for (const position of positions) if (targetIds.has(position.activityTargetId)) await requestToPromise(tx.objectStore("activityTargetPositions").delete(position.id));
      for (const position of componentPositions) if (componentIds.has(position.targetComponentId)) await requestToPromise(tx.objectStore("activityTargetComponentPositions").delete(position.id));
      for (const configuration of shootingConfigurations) if (targetIds.has(configuration.activityTargetId)) await requestToPromise(tx.objectStore("activityTargetShootingConfigurations").delete(configuration.id));
      for (const declaration of equipmentDeclarations) await requestToPromise(tx.objectStore("activityEquipmentDeclarations").delete(declaration.id));
      await requestToPromise(activityStore.delete(activityId));
    },
  );
}

export type CompetitionRegistrationOption = {
  organizationId: string;
  organizationName: string;
  licenseNumbers: string[];
};

/** Clubs et licences actifs que l'archer peut déclarer pour cette compétition. */
export async function getCompetitionRegistrationOptions(
  activityId: string,
  participantId: string,
): Promise<CompetitionRegistrationOption[]> {
  await ensureActivityDataReady();
  return withAppTransaction(
    ["activities", "activityParticipants", "memberships", "licenses", "organizations", "scoreSheets", "officialScores", "manualPelotonScoreSheets"],
    "readonly",
    async (transaction) => {
      const [activity, participant] = await Promise.all([
        requestToPromise(transaction.objectStore("activities").get(activityId)) as Promise<Activity | undefined>,
        requestToPromise(transaction.objectStore("activityParticipants").get(participantId)) as Promise<ActivityParticipant | undefined>,
      ]);
      if (!activity || !participant || participant.activityId !== activityId) {
        throw new Error("Compétition ou participant introuvable.");
      }
      if (activity.type !== "competition" && activity.type !== "friendly_competition") {
        throw new Error("Ces options sont réservées aux compétitions.");
      }
      if (!participant.archerProfileId) return [];
      const activityDate = getLocalCalendarDate(activity.startsAt);
      if (!activityDate) throw new Error("La date de la compétition est invalide.");
      const memberships = await requestToPromise(
        transaction.objectStore("memberships").index("archerProfileId").getAll(participant.archerProfileId),
      ) as Membership[];
      const options: CompetitionRegistrationOption[] = [];
      for (const membership of memberships) {
        if (membership.status !== "active" || (membership.startDate && membership.startDate > activityDate) || (membership.endDate && membership.endDate < activityDate)) continue;
        const [organization, licenses] = await Promise.all([
          requestToPromise(transaction.objectStore("organizations").get(membership.organizationId)) as Promise<Organization | undefined>,
          requestToPromise(transaction.objectStore("licenses").index("membershipId").getAll(membership.id)) as Promise<License[]>,
        ]);
        if (!organization?.isActive) continue;
        const licenseNumbers = [...new Set(licenses
          .filter((license) => license.status === "active" && (!license.startDate || license.startDate <= activityDate) && (!license.endDate || license.endDate >= activityDate))
          .map((license) => license.number.trim())
          .filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
        if (licenseNumbers.length) options.push({ organizationId: organization.id, organizationName: organization.name, licenseNumbers });
      }
      return options.sort((a, b) => a.organizationName.localeCompare(b.organizationName, "fr"));
    },
  );
}

export type UpdateCompetitionRegistrationInput = {
  organizationId: string;
  licenseNumber: string;
  updatedByPersonId?: string;
};

/**
 * Enregistre ou corrige les données de club et de licence déclarées à
 * l'inscription. Cette opération est réservée à l'organisateur avant le début
 * effectif de la compétition.
 */
export async function updateCompetitionParticipantRegistration(
  activityId: string,
  participantId: string,
  input: UpdateCompetitionRegistrationInput,
): Promise<ActivityParticipant> {
  await ensureActivityDataReady();
  const organizationId = input.organizationId.trim();
  const licenseNumber = input.licenseNumber.trim();
  if (!organizationId || !licenseNumber) {
    throw new Error("Le club d'affiliation et le numéro de licence sont obligatoires.");
  }

  return withAppTransaction(
    ["activities", "activityParticipants", "memberships", "licenses", "organizations", "scoreSheets", "officialScores", "manualPelotonScoreSheets"],
    "readwrite",
    async (transaction) => {
      const [activity, participant, organization] = await Promise.all([
        requestToPromise(transaction.objectStore("activities").get(activityId)) as Promise<Activity | undefined>,
        requestToPromise(transaction.objectStore("activityParticipants").get(participantId)) as Promise<ActivityParticipant | undefined>,
        requestToPromise(transaction.objectStore("organizations").get(organizationId)) as Promise<Organization | undefined>,
      ]);
      if (!activity || !participant || participant.activityId !== activityId) {
        throw new Error("Compétition ou participant introuvable.");
      }
      if (activity.type !== "competition" && activity.type !== "friendly_competition") {
        throw new Error("Ces informations d'inscription sont réservées aux compétitions.");
      }
      const startsAt = new Date(activity.startsAt).getTime();
      if (activity.status === "in_progress" || activity.status === "completed" || activity.status === "cancelled" || !Number.isFinite(startsAt) || Date.now() >= startsAt) {
        throw new Error("Les informations d'inscription sont verrouillées : la compétition a commencé.");
      }
      if (!participant.archerProfileId) {
        throw new Error("Un profil d'archer est nécessaire pour vérifier le club et la licence.");
      }
      if (participant.status === "withdrawn") {
        throw new Error("Un participant retiré ne peut pas modifier son inscription.");
      }
      if (!organization || !organization.isActive) {
        throw new Error("Le club sélectionné n'existe pas ou n'est plus actif.");
      }

      const activityDate = getLocalCalendarDate(activity.startsAt);
      if (!activityDate) throw new Error("La date de la compétition est invalide.");
      const memberships = await requestToPromise(
        transaction.objectStore("memberships").index("archerProfileId").getAll(participant.archerProfileId),
      ) as Membership[];
      const membership = memberships.find((item) =>
        item.organizationId === organizationId &&
        item.status === "active" &&
        (!item.startDate || item.startDate <= activityDate) &&
        (!item.endDate || item.endDate >= activityDate)
      );
      if (!membership) {
        throw new Error("L'archer ne possède pas d'affiliation active à ce club à la date de la compétition.");
      }
      const licenses = await requestToPromise(
        transaction.objectStore("licenses").index("membershipId").getAll(membership.id),
      ) as License[];
      const license = licenses.find((item) =>
        item.number.trim() === licenseNumber &&
        item.status === "active" &&
        (!item.startDate || item.startDate <= activityDate) &&
        (!item.endDate || item.endDate >= activityDate)
      );
      if (!license) {
        throw new Error("Ce numéro de licence n'est pas actif pour le club et la date de la compétition.");
      }

      const now = new Date().toISOString();
      const snapshot: CompetitionRegistrationSnapshot = {
        organizationId: organization.id,
        organizationName: participant.competitionRegistrationSnapshot?.organizationId === organization.id
          ? participant.competitionRegistrationSnapshot.organizationName
          : organization.name,
        licenseNumber,
        recordedAt: participant.competitionRegistrationSnapshot?.recordedAt ?? now,
        lastUpdatedAt: participant.competitionRegistrationSnapshot ? now : undefined,
        lastUpdatedByPersonId: input.updatedByPersonId ?? participant.competitionRegistrationSnapshot?.lastUpdatedByPersonId,
      };
      const updated: ActivityParticipant = {
        ...participant,
        competitionRegistrationSnapshot: snapshot,
        updatedAt: now,
      };
      await requestToPromise(transaction.objectStore("activityParticipants").put(updated));

      // Une correction avant le départ doit aussi actualiser les en-têtes déjà générés.
      const frozenSnapshot = { ...snapshot };
      const scoreSheets = await requestToPromise(
        transaction.objectStore("scoreSheets").index("activityParticipantId").getAll(participant.id),
      ) as ScoreSheet[];
      for (const sheet of scoreSheets) {
        if (sheet.activityId === activityId) {
          await requestToPromise(transaction.objectStore("scoreSheets").put({
            ...sheet,
            competitionRegistrationSnapshot: frozenSnapshot,
            updatedAt: now,
          }));
        }
      }

      const officialScores = await requestToPromise(
        transaction.objectStore("officialScores").index("activityId").getAll(activityId),
      ) as OfficialScore[];
      for (const official of officialScores) {
        if (official.activityParticipantId === participantId) {
          await requestToPromise(transaction.objectStore("officialScores").put({
            ...official,
            competitionRegistrationSnapshot: frozenSnapshot,
            updatedAt: now,
          }));
        }
      }

      const manualSheets = await requestToPromise(
        transaction.objectStore("manualPelotonScoreSheets").index("activityId").getAll(activityId),
      ) as ManualPelotonScoreSheet[];
      for (const manualSheet of manualSheets) {
        const hasParticipant = manualSheet.rows.some((row) => row.activityParticipantId === participantId);
        if (hasParticipant) {
          await requestToPromise(transaction.objectStore("manualPelotonScoreSheets").put({
            ...manualSheet,
            rows: manualSheet.rows.map((row) => row.activityParticipantId === participantId
              ? { ...row, competitionRegistrationSnapshot: frozenSnapshot }
              : row),
            updatedAt: now,
          }));
        }
      }
      return updated;
    },
  );
}

export async function updateActivityParticipantStatus(
  activityId: string,
  participantId: string,
  status: ActivityParticipantStatus,
): Promise<ActivityParticipant> {
  await ensureActivityDataReady();
  return withAppTransaction(["activities", "activityParticipants"], "readwrite", async (transaction) => {
    const activity = await requestToPromise(transaction.objectStore("activities").get(activityId)) as Activity | undefined;
    if (!activity || activity.id !== activityId) throw new Error("Entraînement introuvable.");
    if (!["individual_training", "collective_training", "open_training"].includes(activity.type)) {
      throw new Error("Le statut de participation ne peut être modifié que pour un entraînement.");
    }
    if (activity.status === "completed" || activity.status === "cancelled") {
      throw new Error("Cet entraînement est clôturé ; les statuts des participants sont verrouillés.");
    }
    const store = transaction.objectStore("activityParticipants");
    const current = await requestToPromise(store.get(participantId)) as ActivityParticipant | undefined;
    if (!current || current.activityId !== activityId) {
      throw new Error("Participant introuvable dans cet entraînement.");
    }
    const now = new Date().toISOString();
    const updated: ActivityParticipant = {
      ...current,
      status,
      arrivedAt: status === "present" ? (current.status === "present" ? current.arrivedAt ?? now : now) : current.arrivedAt,
      updatedAt: now,
    };
    await requestToPromise(store.put(updated));
    return updated;
  });
}

export function getParticipantIdentity(
  participant: ActivityParticipant,
  archerOptions: readonly AvailableArcher[] = [],
): ActivityParticipantIdentitySnapshot | undefined {
  if (participant.identitySnapshot) return participant.identitySnapshot;
  if (participant.visitorIdentity) return participant.visitorIdentity;
  if (participant.archerProfileId) {
    const archer = archerOptions.find((item) => item.id === participant.archerProfileId);
    if (archer) return identityFromArcher(archer);
  }
  return undefined;
}
