import type { ActivityRulesetSnapshot, ActivityTargetComponentPosition, ActivityTargetShootingConfiguration, Ruleset, ShootingFormat } from "@/lib/models";

/**
 * A friendly regulation is independent from the federation that owns a scoring
 * reference: every active shooting format can be selected. A federal regulation
 * keeps the format list restricted to that federation.
 */
export function filterShootingFormatsForRegulation(
  formats: readonly ShootingFormat[],
  rulesets: readonly Ruleset[],
  regulationId: string,
  selectedFormatId?: string,
): ShootingFormat[] {
  return formats.filter((format) => {
    if (!format.isActive && format.id !== selectedFormatId) return false;
    const owner = rulesets.find((ruleset) => ruleset.id === format.rulesetId);
    if (!owner || (owner.status !== "active" && owner.id !== rulesets.find((item) => item.id === format.rulesetId)?.id)) return false;
    return regulationId === "amical" || Boolean(regulationId && owner.federationId === regulationId);
  });
}

/** Resolves the arrow quota for one scoring component in the target's scoring sequence. */
type ShootingFormatMetadata = {
  code?: string;
  name?: string;
  arrowsPerShootingUnit: number;
  additionalRules?: Record<string, unknown>;
};

function isAnimalRoundFormat(format: ShootingFormatMetadata): boolean {
  return format.code === "IFAA_ANIMAL_ROUND" || format.name === "IFAA Animal Round" || format.name === "Animal Round";
}

function isTwoShootFormat(format: ShootingFormatMetadata): boolean {
  return format.code === "TWO_SHOOT" || format.code === "TWO_SHOOT_FFTL" || format.code === "TWO_SHOOT_FFTA"
    || format.name?.startsWith("Two-shoot") === true;
}

export function resolveShootingUnitArrowLimit(
  format: ShootingFormatMetadata | undefined,
  unitCount: number,
  override?: number,
): number {
  if (override !== undefined) return override;
  if (!format) return 0;
  const distribution = format.additionalRules?.shootingUnitArrowDistribution;
  if (distribution && typeof distribution === "object") {
    const values = distribution as Record<string, unknown>;
    const configured = unitCount <= 1 ? values.singleUnit : values.multipleUnits;
    if (typeof configured === "number" && Number.isInteger(configured) && configured > 0) return configured;
  }
  // Compatibility with immutable snapshots created before distribution metadata was added.
  if (isAnimalRoundFormat(format)) return unitCount <= 1 ? 3 : 1;
  if (isTwoShootFormat(format)) return unitCount <= 1 ? 2 : 1;
  return format.arrowsPerShootingUnit;
}

/** Converts a component-local arrow number into its rank in the target-wide scoring sequence. */
export function resolveSequenceArrowNumber(
  units: readonly { arrowsAllowed: number }[],
  unitIndex: number,
  shotNumber: number,
): number {
  if (unitIndex < 0 || unitIndex >= units.length) return shotNumber;
  return units.slice(0, unitIndex).reduce((total, unit) => total + unit.arrowsAllowed, 0) + shotNumber;
}

/** Maximum number of scoring components; legacy maxShootingUnits remains a fallback. */
export function resolveMaximumShootingUnits(format: ShootingFormatMetadata): number {
  const configured = format.additionalRules?.maxComponents ?? format.additionalRules?.maxShootingUnits;
  if (typeof configured === "number" && Number.isInteger(configured) && configured > 0) return configured;
  if (isAnimalRoundFormat(format)) return 3;
  if (isTwoShootFormat(format)) return 2;
  return Number.MAX_SAFE_INTEGER;
}

export function resolveMaximumTotalArrows(format: ShootingFormatMetadata): number | undefined {
  const configured = format.additionalRules?.maxTotalArrows;
  if (typeof configured === "number" && Number.isInteger(configured) && configured > 0) return configured;
  if (isAnimalRoundFormat(format)) return 3;
  if (isTwoShootFormat(format)) return 2;
  return undefined;
}

/** Selects only the format explicitly frozen on a score sheet; never guesses from array order. */
export function selectShootingFormat<T extends { id: string }>(formats: readonly T[], shootingFormatId?: string): T | undefined {
  if (!shootingFormatId) return undefined;
  return formats.find((format) => format.id === shootingFormatId);
}

export function resolveArrowPoints(input: {
  format?: Pick<ShootingFormat, "arrowScoringOverrides">;
  rules: readonly { categoryId: string; targetTypeId: string; targetZoneId?: string; points: number; shotNumber?: number }[];
  categoryId?: string;
  categoryIds?: readonly string[];
  targetTypeId: string;
  targetZoneId: string;
  shotNumber: number;
}): number {
  const override = input.format?.arrowScoringOverrides?.find((item) =>
    item.shotNumber === input.shotNumber && item.targetZoneId === input.targetZoneId
  );
  if (override) return override.points;

  const pointsForCategory = (categoryId: string): number | undefined => {
    const matching = input.rules.filter((rule) =>
      rule.categoryId === categoryId &&
      rule.targetTypeId === input.targetTypeId &&
      rule.targetZoneId === input.targetZoneId
    );
    return matching.find((rule) => rule.shotNumber === input.shotNumber)?.points
      ?? matching.find((rule) => rule.shotNumber === undefined)?.points;
  };

  if (input.categoryId) return pointsForCategory(input.categoryId) ?? 0;

  const categoryIds = [...new Set(input.categoryIds ?? input.rules.map((rule) => rule.categoryId))];
  if (!categoryIds.length) throw new Error("Aucune catégorie de règlement ne permet de résoudre ce score.");
  const values = categoryIds.map(pointsForCategory);
  if (values.some((value) => value === undefined) || new Set(values).size !== 1) {
    throw new Error("Le score dépend de la catégorie : choisissez une catégorie de calcul dans le parcours ou faites préciser le barème avant de valider la feuille.");
  }
  return values[0]!;
}

export type ResolvedShootingConfiguration = {
  arrowsAllowed?: number;
  stopAfterScoringHit?: boolean;
  scoreAggregation?: "sum" | "first_hit";
  spotCounting?: { enabled: boolean; maxPerComponent?: number };
  additionalRules?: Record<string, unknown>;
};

function rulesValue<T>(ruleset: ActivityRulesetSnapshot | undefined, key: string): T | undefined {
  const value = ruleset?.configuration.additionalRules?.[key];
  return value as T | undefined;
}

/** Priority: component-position override, target-local configuration, format, ruleset defaults. */
export function resolveShootingConfiguration(input: {
  targetConfiguration?: ActivityTargetShootingConfiguration;
  componentPosition?: ActivityTargetComponentPosition;
  format?: ShootingFormat;
  rulesetSnapshot?: ActivityRulesetSnapshot;
}): ResolvedShootingConfiguration {
  const { targetConfiguration, componentPosition, format, rulesetSnapshot } = input;
  const ruleSpotCounting = rulesValue<{ enabled?: boolean; maxPerComponent?: number }>(rulesetSnapshot, "spotCounting");
  const configuredAggregation = targetConfiguration?.scoreAggregation
    ?? format?.scoreAggregation
    ?? rulesValue<unknown>(rulesetSnapshot, "scoreAggregation");
  // Seules la somme et la première flèche touchée sont prises en charge.
  // Les anciennes valeurs (highest/custom) sont normalisées vers sum.
  const scoreAggregation: "sum" | "first_hit" = configuredAggregation === "first_hit" ? "first_hit" : "sum";
  return {
    arrowsAllowed: componentPosition?.arrowsAllowed
      ?? targetConfiguration?.arrowsAllowed
      ?? format?.arrowsPerShootingUnit
      ?? rulesValue<number>(rulesetSnapshot, "arrowsPerShootingUnit"),
    stopAfterScoringHit: targetConfiguration?.stopAfterScoringHit
      ?? format?.stopAfterScoringHit
      ?? rulesValue<boolean>(rulesetSnapshot, "stopAfterScoringHit"),
    scoreAggregation,
    spotCounting: targetConfiguration?.spotCounting?.enabled !== undefined || targetConfiguration?.spotCounting?.maxPerComponent !== undefined
      ? { enabled: targetConfiguration.spotCounting.enabled ?? format?.spotCounting.enabled ?? ruleSpotCounting?.enabled ?? false, maxPerComponent: targetConfiguration.spotCounting.maxPerComponent ?? format?.spotCounting.maxPerComponent ?? ruleSpotCounting?.maxPerComponent }
      : format
        ? { enabled: format.spotCounting.enabled, maxPerComponent: format.spotCounting.maxPerComponent ?? ruleSpotCounting?.maxPerComponent }
        : ruleSpotCounting
          ? { enabled: ruleSpotCounting.enabled ?? false, maxPerComponent: ruleSpotCounting.maxPerComponent }
          : undefined,
    additionalRules: {
      ...(rulesetSnapshot?.configuration.additionalRules ?? {}),
      ...(format?.additionalRules ?? {}),
      ...(targetConfiguration?.additionalRules ?? {}),
    },
  };
}
