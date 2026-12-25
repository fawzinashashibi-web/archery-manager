/**
 * Editable statutory board composition.
 *
 * This model is deliberately independent from Archery Manager application
 * responsibilities. It stores the organization's statutory offices only.
 */
export interface StatutoryOffice {
  /** Stable identifier within the composition; custom identifiers are UUID-like slugs. */
  id: string;
  label: string;
  holderAccountId: string | null;
  source: "template" | "custom";
}

export interface StatutoryBoardComposition {
  schemaVersion: 1;
  offices: StatutoryOffice[];
}

export const DEFAULT_STATUTORY_OFFICES: ReadonlyArray<
  Pick<StatutoryOffice, "id" | "label">
> = [
  { id: "president", label: "Président" },
  { id: "vice-president", label: "Vice-président" },
  { id: "secretary", label: "Secrétaire" },
  { id: "secretary-adjunct", label: "Secrétaire adjoint" },
  { id: "treasurer", label: "Trésorier" },
  { id: "treasurer-adjunct", label: "Trésorier adjoint" },
];

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_OFFICES = 40;
const MAX_LABEL_LENGTH = 100;

export class StatutoryBoardCompositionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StatutoryBoardCompositionError";
  }
}

/** Creates a fresh, editable copy of the suggested standard composition. */
export function createDefaultStatutoryBoardComposition(): StatutoryBoardComposition {
  return {
    schemaVersion: 1,
    offices: DEFAULT_STATUTORY_OFFICES.map((office) => ({
      ...office,
      holderAccountId: null,
      source: "template" as const,
    })),
  };
}

/** Adds a custom statutory office without changing application permissions. */
export function addCustomStatutoryOffice(
  composition: StatutoryBoardComposition,
  input: { id: string; label: string },
): StatutoryBoardComposition {
  validateStatutoryBoardComposition(composition);
  const id = input.id.trim().toLowerCase();
  const label = input.label.trim();
  if (!ID_PATTERN.test(id) || id.length > 60) {
    throw new StatutoryBoardCompositionError("L'identifiant de la fonction est invalide.");
  }
  if (label.length < 2 || label.length > MAX_LABEL_LENGTH) {
    throw new StatutoryBoardCompositionError("Le nom de la fonction doit contenir de 2 à 100 caractères.");
  }
  if (composition.offices.some((office) => office.id === id)) {
    throw new StatutoryBoardCompositionError("Cette fonction existe déjà dans la composition.");
  }
  if (composition.offices.length >= MAX_OFFICES) {
    throw new StatutoryBoardCompositionError("Une composition ne peut pas dépasser 40 fonctions.");
  }
  return {
    schemaVersion: 1,
    offices: [...composition.offices, {
      id,
      label,
      holderAccountId: null,
      source: "custom",
    }],
  };
}

/** Renames a statutory office while preserving its stable identifier and holder. */
export function renameStatutoryOffice(
  composition: StatutoryBoardComposition,
  officeId: string,
  label: string,
): StatutoryBoardComposition {
  validateStatutoryBoardComposition(composition);
  const normalizedLabel = label.trim();
  if (normalizedLabel.length < 2 || normalizedLabel.length > MAX_LABEL_LENGTH) {
    throw new StatutoryBoardCompositionError("Le nom de la fonction doit contenir de 2 à 100 caractères.");
  }
  if (!composition.offices.some((office) => office.id === officeId)) {
    throw new StatutoryBoardCompositionError("Fonction statutaire introuvable.");
  }
  return {
    schemaVersion: 1,
    offices: composition.offices.map((office) =>
      office.id === officeId ? { ...office, label: normalizedLabel } : office,
    ),
  };
}

/** Removes a statutory office; the President entry cannot be removed. */
export function removeStatutoryOffice(
  composition: StatutoryBoardComposition,
  officeId: string,
): StatutoryBoardComposition {
  validateStatutoryBoardComposition(composition);
  if (officeId === "president") {
    throw new StatutoryBoardCompositionError("La fonction de Président est obligatoire dans Archery Manager.");
  }
  if (!composition.offices.some((office) => office.id === officeId)) {
    throw new StatutoryBoardCompositionError("Fonction statutaire introuvable.");
  }
  return {
    schemaVersion: 1,
    offices: composition.offices.filter((office) => office.id !== officeId),
  };
}

/** Assigns or clears the person holding a statutory office. */
export function assignStatutoryOfficeHolder(
  composition: StatutoryBoardComposition,
  officeId: string,
  accountId: string | null,
): StatutoryBoardComposition {
  validateStatutoryBoardComposition(composition);
  if (accountId !== null && !UUID_PATTERN.test(accountId)) {
    throw new StatutoryBoardCompositionError("Le compte désigné doit avoir un identifiant valide.");
  }
  if (!composition.offices.some((office) => office.id === officeId)) {
    throw new StatutoryBoardCompositionError("Fonction statutaire introuvable.");
  }
  return {
    schemaVersion: 1,
    offices: composition.offices.map((office) =>
      office.id === officeId ? { ...office, holderAccountId: accountId } : office,
    ),
  };
}

/** Validates untrusted JSON before it is saved or independently confirmed. */
export function validateStatutoryBoardComposition(
  value: unknown,
): asserts value is StatutoryBoardComposition {
  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    (value as Record<string, unknown>).schemaVersion !== 1 ||
    !Array.isArray((value as Record<string, unknown>).offices)
  ) {
    throw new StatutoryBoardCompositionError("La composition statutaire est invalide.");
  }

  const offices = (value as { offices: unknown[] }).offices;
  if (offices.length === 0 || offices.length > MAX_OFFICES) {
    throw new StatutoryBoardCompositionError("La composition doit contenir entre 1 et 40 fonctions.");
  }

  const ids = new Set<string>();
  let hasPresident = false;
  for (const candidate of offices) {
    if (candidate === null || typeof candidate !== "object" || Array.isArray(candidate)) {
      throw new StatutoryBoardCompositionError("Une fonction statutaire est invalide.");
    }
    const office = candidate as Record<string, unknown>;
    if (
      typeof office.id !== "string" ||
      !ID_PATTERN.test(office.id) ||
      typeof office.label !== "string" ||
      office.label.trim().length < 2 ||
      office.label.length > MAX_LABEL_LENGTH ||
      !(office.holderAccountId === null ||
        (typeof office.holderAccountId === "string" && UUID_PATTERN.test(office.holderAccountId))) ||
      !["template", "custom"].includes(String(office.source)) ||
      ids.has(office.id)
    ) {
      throw new StatutoryBoardCompositionError("Une fonction statutaire contient des données invalides ou un identifiant en double.");
    }
    ids.add(office.id);
    if (office.id === "president") hasPresident = true;
  }
  if (!hasPresident) {
    throw new StatutoryBoardCompositionError("La fonction de Président doit figurer dans la composition.");
  }
}
