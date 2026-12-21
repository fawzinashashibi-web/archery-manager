import type { ActivityRulesetSnapshot, ActivityTargetComponentPosition, ActivityTargetShootingConfiguration, ShootingFormat } from "@/lib/models";

export type ResolvedShootingConfiguration = {
  arrowsAllowed?: number;
  stopAfterScoringHit?: boolean;
  scoreAggregation?: "sum" | "highest" | "custom";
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
  return {
    arrowsAllowed: componentPosition?.arrowsAllowed
      ?? targetConfiguration?.arrowsAllowed
      ?? format?.arrowsPerShootingUnit
      ?? rulesValue<number>(rulesetSnapshot, "arrowsPerShootingUnit"),
    stopAfterScoringHit: targetConfiguration?.stopAfterScoringHit
      ?? format?.stopAfterScoringHit
      ?? rulesValue<boolean>(rulesetSnapshot, "stopAfterScoringHit"),
    scoreAggregation: targetConfiguration?.scoreAggregation
      ?? format?.scoreAggregation
      ?? rulesValue<ResolvedShootingConfiguration["scoreAggregation"]>(rulesetSnapshot, "scoreAggregation"),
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
