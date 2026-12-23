import type {
  Activity,
  ActivityCourse,
  ActivityCourseSnapshot,
  ActivityParticipant,
  ActivityRulesetSnapshot,
  ActivityTarget,
  ActivityTargetComponent,
  ActivityTargetComponentPosition,
  ActivityTargetPosition,
  ActivityTargetShootingConfiguration,
  AdmissionCriterion,
  ArcherProfile,
  ArrowSet,
  ArrowSpeedMeasurement,
  Bow,
  ActivityEquipmentDeclaration,
  Federation,
  Group,
  License,
  MediaAsset,
  Peloton,
  PelotonAssignment,
  PelotonRoleAssignment,
  ManualPelotonScoreSheet,
  Membership,
  Organization,
  OrganizationFederationAffiliation,
  OfficialScore,
  ArcherCompetitionRecordRemoval,
  PersonalActivityRecord,
  Person,
  Ruleset,
  RulesetCategory,
  RulesetEquipmentRule,
  ScoreSheet,
  ScoreSheetReceipt,
  ScoreSheetReceiptResolution,
  ScoreWorkflowNotification,
  CompetitionScoreCorrection,
  CompetitionScoreDispute,
  CompetitionScoreDisputeEvent,
  ScoringRule,
  ShootingFormat,
  ShotRecord,
  TargetConfiguration,
  TargetType,
  TargetZone,
} from "@/lib/models";

export type LegacyCollectionRecord = {
  /** Clé historique localStorage, utilisée comme clé primaire. */
  key: string;
  rawValue: string;
  value: unknown;
  capturedAt: string;
  parseError?: string;
};

export type DatabaseMetadataRecord = {
  key: string;
  value: unknown;
  updatedAt: string;
};

/**
 * Correspondance entre chaque object store IndexedDB et son type métier.
 * Les données V1 sont séparées par domaine ; legacyCollections sert
 * uniquement à conserver les anciennes données localStorage pendant
 * la transition vers les repositories typés.
 */
export type AppStoreMap = {
  activities: Activity;
  activityParticipants: ActivityParticipant;
  activityCourses: ActivityCourse;
  activityCourseSnapshots: ActivityCourseSnapshot;
  activityTargets: ActivityTarget;
  activityTargetComponents: ActivityTargetComponent;
  activityTargetPositions: ActivityTargetPosition;
  activityTargetComponentPositions: ActivityTargetComponentPosition;
  activityTargetShootingConfigurations: ActivityTargetShootingConfiguration;
  activityRulesetSnapshots: ActivityRulesetSnapshot;
  scoreSheets: ScoreSheet;
  personalActivityRecords: PersonalActivityRecord;
  shotRecords: ShotRecord;
  officialScores: OfficialScore;
  archerCompetitionRecordRemovals: ArcherCompetitionRecordRemoval;
  scoreSheetReceipts: ScoreSheetReceipt;
  scoreSheetReceiptResolutions: ScoreSheetReceiptResolution;
  scoreWorkflowNotifications: ScoreWorkflowNotification;
  pelotons: Peloton;
  pelotonAssignments: PelotonAssignment;
  pelotonRoleAssignments: PelotonRoleAssignment;
  manualPelotonScoreSheets: ManualPelotonScoreSheet;
  competitionScoreCorrections: CompetitionScoreCorrection;
  competitionScoreDisputes: CompetitionScoreDispute;
  competitionScoreDisputeEvents: CompetitionScoreDisputeEvent;

  people: Person;
  archerProfiles: ArcherProfile;
  organizations: Organization;
  federations: Federation;
  memberships: Membership;
  licenses: License;
  organizationFederationAffiliations: OrganizationFederationAffiliation;
  groups: Group;

  bows: Bow;
  arrowSets: ArrowSet;
  arrowSpeedMeasurements: ArrowSpeedMeasurement;
  activityEquipmentDeclarations: ActivityEquipmentDeclaration;

  rulesets: Ruleset;
  rulesetCategories: RulesetCategory;
  rulesetEquipmentRules: RulesetEquipmentRule;
  scoringRules: ScoringRule;
  shootingFormats: ShootingFormat;
  targetTypes: TargetType;
  targetConfigurations: TargetConfiguration;
  targetZones: TargetZone;
  activityAdmissionCriteria: AdmissionCriterion;

  mediaAssets: MediaAsset;
  legacyCollections: LegacyCollectionRecord;
  metadata: DatabaseMetadataRecord;
};

export type AppStoreName = keyof AppStoreMap;
export type AppStoreRecord<K extends AppStoreName> = AppStoreMap[K];
export type EntityStoreName = Exclude<AppStoreName, "legacyCollections" | "metadata">;

export type StoreIndexDefinition = {
  name: string;
  keyPath: string | string[];
  options?: IDBIndexParameters;
};

export const APP_STORE_NAMES = [
  "activities",
  "activityParticipants",
  "activityCourses",
  "activityCourseSnapshots",
  "activityTargets",
  "activityTargetComponents",
  "activityTargetPositions",
  "activityTargetComponentPositions",
  "activityTargetShootingConfigurations",
  "activityRulesetSnapshots",
  "scoreSheets",
  "personalActivityRecords",
  "shotRecords",
  "officialScores",
  "archerCompetitionRecordRemovals",
  "scoreSheetReceipts",
  "scoreSheetReceiptResolutions",
  "scoreWorkflowNotifications",
  "pelotons",
  "pelotonAssignments",
  "pelotonRoleAssignments",
  "manualPelotonScoreSheets",
  "competitionScoreCorrections",
  "competitionScoreDisputes",
  "competitionScoreDisputeEvents",
  "people",
  "archerProfiles",
  "organizations",
  "federations",
  "memberships",
  "licenses",
  "organizationFederationAffiliations",
  "groups",
  "bows",
  "arrowSets",
  "arrowSpeedMeasurements",
  "activityEquipmentDeclarations",
  "rulesets",
  "rulesetCategories",
  "rulesetEquipmentRules",
  "scoringRules",
  "shootingFormats",
  "targetTypes",
  "targetConfigurations",
  "targetZones",
  "activityAdmissionCriteria",
  "mediaAssets",
  "legacyCollections",
  "metadata",
] as const satisfies readonly AppStoreName[];

export const APP_STORE_KEY_PATHS: Partial<Record<AppStoreName, string>> = {
  legacyCollections: "key",
  metadata: "key",
};

export const APP_STORE_INDEXES: Partial<Record<AppStoreName, readonly StoreIndexDefinition[]>> = {
  activities: [
    { name: "organizationId", keyPath: "organizationId" },
    { name: "type", keyPath: "type" },
    { name: "status", keyPath: "status" },
    { name: "startsAt", keyPath: "startsAt" },
  ],
  activityParticipants: [
    { name: "activityId", keyPath: "activityId" },
    { name: "archerProfileId", keyPath: "archerProfileId" },
    { name: "status", keyPath: "status" },
  ],
  activityCourses: [
    { name: "activityId", keyPath: "activityId" },
    { name: "order", keyPath: "order" },
  ],
  activityCourseSnapshots: [
    { name: "courseId", keyPath: "courseId" },
    { name: "activityId", keyPath: "activityId" },
    { name: "capturedAt", keyPath: "capturedAt" },
  ],
  activityTargets: [
    { name: "activityId", keyPath: "activityId" },
    { name: "courseId", keyPath: "courseId" },
    { name: "number", keyPath: "number" },
  ],
  activityTargetComponents: [
    { name: "activityTargetId", keyPath: "activityTargetId" },
    { name: "targetTypeId", keyPath: "targetTypeId" },
  ],
  activityTargetPositions: [
    { name: "activityTargetId", keyPath: "activityTargetId" },
  ],
  activityTargetComponentPositions: [
    { name: "targetComponentId", keyPath: "targetComponentId" },
    { name: "targetPositionId", keyPath: "targetPositionId" },
  ],
  activityTargetShootingConfigurations: [
    { name: "activityTargetId", keyPath: "activityTargetId" },
    { name: "shootingFormatId", keyPath: "shootingFormatId" },
  ],
  activityRulesetSnapshots: [
    { name: "courseId", keyPath: "courseId" },
    { name: "rulesetId", keyPath: "rulesetId" },
  ],
  scoreSheets: [
    { name: "activityId", keyPath: "activityId" },
    { name: "courseId", keyPath: "courseId" },
    { name: "archerProfileId", keyPath: "archerProfileId" },
    { name: "activityParticipantId", keyPath: "activityParticipantId" },
    { name: "status", keyPath: "status" },
    { name: "recordedByPersonId", keyPath: "recordedByPersonId" },
    { name: "markingRole", keyPath: "markingRole" },
    { name: "entryKey", keyPath: "entryKey", options: { unique: true } },
    { name: "correctionRoundId", keyPath: "correctionRoundId" },
  ],
  personalActivityRecords: [
    { name: "archerProfileId", keyPath: "archerProfileId" },
    { name: "sourceScoreSheetId", keyPath: "sourceScoreSheetId", options: { unique: true } },
    { name: "activityStartsAt", keyPath: "activityStartsAt" },
  ],
  shotRecords: [
    { name: "scoreSheetId", keyPath: "scoreSheetId" },
    { name: "targetId", keyPath: "targetId" },
    { name: "targetComponentId", keyPath: "targetComponentId" },
    { name: "targetPositionId", keyPath: "targetPositionId" },
  ],
  officialScores: [
    { name: "participantCourseKey", keyPath: "participantCourseKey", options: { unique: true } },
    { name: "archerProfileId", keyPath: "archerProfileId" },
    { name: "activityId", keyPath: "activityId" },
    { name: "courseId", keyPath: "courseId" },
    { name: "activityParticipantId", keyPath: "activityParticipantId" },
    { name: "status", keyPath: "status" },
  ],
  archerCompetitionRecordRemovals: [
    { name: "archerProfileId", keyPath: "archerProfileId" },
    { name: "officialScoreId", keyPath: "officialScoreId" },
    { name: "activityId", keyPath: "activityId" },
  ],
  scoreSheetReceipts: [
    { name: "requestId", keyPath: "requestId", options: { unique: true } },
    { name: "officialScoreId", keyPath: "officialScoreId" },
    { name: "scoreSheetId", keyPath: "scoreSheetId" },
    { name: "receivedAt", keyPath: "receivedAt" },
  ],
  scoreSheetReceiptResolutions: [
    { name: "officialScoreId", keyPath: "officialScoreId" },
    { name: "selectedReceiptId", keyPath: "selectedReceiptId" },
    { name: "resolvedAt", keyPath: "resolvedAt" },
  ],
  scoreWorkflowNotifications: [
    { name: "officialScoreId", keyPath: "officialScoreId" },
    { name: "recipientPersonId", keyPath: "recipientPersonId" },
    { name: "createdAt", keyPath: "createdAt" },
  ],
  pelotons: [
    { name: "activityId", keyPath: "activityId" },
    { name: "status", keyPath: "status" },
  ],
  pelotonAssignments: [
    { name: "activityId", keyPath: "activityId" },
    { name: "pelotonId", keyPath: "pelotonId" },
    { name: "activityParticipantId", keyPath: "activityParticipantId" },
    { name: "activeParticipant", keyPath: ["activityParticipantId", "leftAt"], options: { unique: true } },
  ],
  pelotonRoleAssignments: [
    { name: "pelotonId", keyPath: "pelotonId" },
    { name: "activityParticipantId", keyPath: "activityParticipantId" },
    { name: "role", keyPath: "role" },
  ],
  manualPelotonScoreSheets: [
    { name: "entryKey", keyPath: "entryKey", options: { unique: true } },
    { name: "activityId", keyPath: "activityId" },
    { name: "pelotonId", keyPath: "pelotonId" },
    { name: "courseId", keyPath: "courseId" },
    { name: "status", keyPath: "status" },
  ],
  competitionScoreCorrections: [
    { name: "officialScoreId", keyPath: "officialScoreId" },
    { name: "scoreSheetId", keyPath: "scoreSheetId" },
    { name: "shotRecordId", keyPath: "shotRecordId" },
    { name: "correctedAt", keyPath: "correctedAt" },
  ],
  competitionScoreDisputes: [
    { name: "officialScoreId", keyPath: "officialScoreId" },
    { name: "status", keyPath: "status" },
    { name: "filedAt", keyPath: "filedAt" },
  ],
  competitionScoreDisputeEvents: [
    { name: "disputeId", keyPath: "disputeId" },
    { name: "officialScoreId", keyPath: "officialScoreId" },
    { name: "occurredAt", keyPath: "occurredAt" },
  ],
  people: [
    { name: "firstName", keyPath: "firstName" },
    { name: "lastName", keyPath: "lastName" },
  ],
  archerProfiles: [
    { name: "personId", keyPath: "personId" },
    { name: "status", keyPath: "status" },
  ],
  organizations: [
    { name: "countryCode", keyPath: "countryCode" },
    { name: "isActive", keyPath: "isActive" },
  ],
  federations: [
    { name: "countryCode", keyPath: "countryCode" },
    { name: "abbreviation", keyPath: "abbreviation" },
  ],
  memberships: [
    { name: "archerProfileId", keyPath: "archerProfileId" },
    { name: "organizationId", keyPath: "organizationId" },
    { name: "status", keyPath: "status" },
  ],
  licenses: [
    { name: "membershipId", keyPath: "membershipId" },
    { name: "federationId", keyPath: "federationId" },
    { name: "number", keyPath: "number" },
    { name: "status", keyPath: "status" },
  ],
  organizationFederationAffiliations: [
    { name: "organizationId", keyPath: "organizationId" },
    { name: "federationId", keyPath: "federationId" },
    { name: "status", keyPath: "status" },
  ],
  groups: [
    { name: "organizationId", keyPath: "organizationId" },
    { name: "isActive", keyPath: "isActive" },
  ],
  bows: [{ name: "archerProfileId", keyPath: "archerProfileId" }],
  arrowSets: [{ name: "archerProfileId", keyPath: "archerProfileId" }],
  arrowSpeedMeasurements: [
    { name: "bowId", keyPath: "bowId" },
    { name: "arrowSetId", keyPath: "arrowSetId" },
  ],
  activityEquipmentDeclarations: [
    { name: "activityId", keyPath: "activityId" },
    { name: "archerProfileId", keyPath: "archerProfileId" },
  ],
  rulesets: [
    { name: "type", keyPath: "type" },
    { name: "status", keyPath: "status" },
  ],
  rulesetCategories: [
    { name: "rulesetId", keyPath: "rulesetId" },
    { name: "code", keyPath: "code" },
    { name: "isActive", keyPath: "isActive" },
  ],
  rulesetEquipmentRules: [
    { name: "rulesetId", keyPath: "rulesetId" },
    { name: "categoryId", keyPath: "categoryId" },
    { name: "equipmentTypeId", keyPath: "equipmentTypeId" },
  ],
  scoringRules: [
    { name: "rulesetId", keyPath: "rulesetId" },
    { name: "categoryId", keyPath: "categoryId" },
    { name: "targetTypeId", keyPath: "targetTypeId" },
    { name: "targetZoneId", keyPath: "targetZoneId" },
  ],
  shootingFormats: [
    { name: "rulesetId", keyPath: "rulesetId" },
    { name: "code", keyPath: "code" },
    { name: "isActive", keyPath: "isActive" },
  ],
  targetTypes: [
    { name: "code", keyPath: "code" },
    { name: "category", keyPath: "category" },
    { name: "rulesetId", keyPath: "rulesetId" },
  ],
  targetConfigurations: [
    { name: "targetTypeId", keyPath: "targetTypeId" },
    { name: "code", keyPath: "code" },
    { name: "isActive", keyPath: "isActive" },
  ],
  targetZones: [
    { name: "targetTypeId", keyPath: "targetTypeId" },
    { name: "code", keyPath: "code" },
  ],
  activityAdmissionCriteria: [
    { name: "activityId", keyPath: "activityId" },
    { name: "type", keyPath: "type" },
    { name: "isActive", keyPath: "isActive" },
  ],
  mediaAssets: [{ name: "createdAt", keyPath: "createdAt" }],
};
