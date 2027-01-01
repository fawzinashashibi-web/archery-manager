type RpcClient = {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{
    data: unknown;
    error: { message: string; code?: string } | null;
  }>;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface LocalOrganizationMemberRecord {
  recordId: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  joinedOn: string;
  linkedAccountId: string | null;
  isEffective: boolean;
}

export class LocalOrganizationMemberRecordError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "LocalOrganizationMemberRecordError";
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

async function call(client: RpcClient, name: string, args: Record<string, unknown>): Promise<unknown> {
  const result = await client.rpc(name, args);
  if (result.error) throw new LocalOrganizationMemberRecordError(result.error.message, result.error.code);
  return result.data;
}

function validateDate(value: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new LocalOrganizationMemberRecordError("La date d’effet est invalide.");
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new LocalOrganizationMemberRecordError("La date d’effet est invalide.");
  }
}

export async function listLocalOrganizationMemberRecords(
  client: RpcClient,
  organizationId: string,
): Promise<LocalOrganizationMemberRecord[]> {
  if (!UUID.test(organizationId)) throw new LocalOrganizationMemberRecordError("Identifiant d’Organisation invalide.");
  const result = await call(client, "list_organization_local_member_records", {
    p_organization_id: organizationId,
  });
  if (!Array.isArray(result)) throw new LocalOrganizationMemberRecordError("La liste des fiches locales est invalide.");
  return result.map((item): LocalOrganizationMemberRecord => {
    if (!isRecord(item) ||
      typeof item.record_id !== "string" || !UUID.test(item.record_id) ||
      typeof item.first_name !== "string" || typeof item.last_name !== "string" ||
      !(item.email === null || typeof item.email === "string") ||
      !(item.phone === null || typeof item.phone === "string") ||
      typeof item.joined_on !== "string" ||
      !(item.linked_account_id === null || (typeof item.linked_account_id === "string" && UUID.test(item.linked_account_id))) ||
      typeof item.is_effective !== "boolean") {
      throw new LocalOrganizationMemberRecordError("Une fiche locale contient des données invalides.");
    }
    return {
      recordId: item.record_id,
      firstName: item.first_name,
      lastName: item.last_name,
      email: item.email,
      phone: item.phone,
      joinedOn: item.joined_on,
      linkedAccountId: item.linked_account_id,
      isEffective: item.is_effective,
    };
  });
}

export async function createLocalOrganizationMemberRecord(
  client: RpcClient,
  input: {
    organizationId: string;
    firstName: string;
    lastName: string;
    email?: string | null;
    phone?: string | null;
    joinedOn: string;
    decidedOn: string;
    competentBody: string;
    sourceReference?: string | null;
  },
): Promise<string> {
  if (!UUID.test(input.organizationId)) throw new LocalOrganizationMemberRecordError("Identifiant d’Organisation invalide.");
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  const email = input.email?.trim() || null;
  const phone = input.phone?.trim() || null;
  const competentBody = input.competentBody.trim();
  const sourceReference = input.sourceReference?.trim() || null;
  if (!firstName || firstName.length > 120 || !lastName || lastName.length > 120) {
    throw new LocalOrganizationMemberRecordError("Les prénom et nom sont obligatoires (120 caractères maximum).");
  }
  if (email && email.length > 320) throw new LocalOrganizationMemberRecordError("L’adresse e-mail est trop longue.");
  if (phone && phone.length > 40) throw new LocalOrganizationMemberRecordError("Le numéro de téléphone est trop long.");
  validateDate(input.joinedOn);
  validateDate(input.decidedOn);
  if (input.decidedOn > input.joinedOn) {
    throw new LocalOrganizationMemberRecordError("La décision d’admission ne peut pas être postérieure à la date d’effet.");
  }
  if (competentBody.length < 2 || competentBody.length > 160) {
    throw new LocalOrganizationMemberRecordError("L’instance compétente doit être précisée (2 à 160 caractères).");
  }
  if (sourceReference && sourceReference.length > 500) {
    throw new LocalOrganizationMemberRecordError("La référence de décision ne peut pas dépasser 500 caractères.");
  }
  const result = await call(client, "create_organization_local_member_record_with_decision", {
    p_organization_id: input.organizationId,
    p_first_name: firstName,
    p_last_name: lastName,
    p_email: email,
    p_phone: phone,
    p_joined_on: input.joinedOn,
    p_decided_on: input.decidedOn,
    p_competent_body: competentBody,
    p_source_reference: sourceReference,
  });
  if (typeof result !== "string" || !UUID.test(result)) {
    throw new LocalOrganizationMemberRecordError("La création de la fiche locale n’a pas retourné d’identifiant valide.");
  }
  return result;
}

export async function updateLocalOrganizationMemberRecord(
  client: RpcClient,
  input: {
    organizationId: string;
    recordId: string;
    firstName: string;
    lastName: string;
    email?: string | null;
    phone?: string | null;
  },
): Promise<void> {
  if (!UUID.test(input.organizationId) || !UUID.test(input.recordId)) {
    throw new LocalOrganizationMemberRecordError("Identifiant de fiche locale invalide.");
  }
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  const email = input.email?.trim() || null;
  const phone = input.phone?.trim() || null;
  if (!firstName || firstName.length > 120 || !lastName || lastName.length > 120) {
    throw new LocalOrganizationMemberRecordError("Les prénom et nom sont obligatoires (120 caractères maximum).");
  }
  if (email && email.length > 320) throw new LocalOrganizationMemberRecordError("L’adresse e-mail est trop longue.");
  if (phone && phone.length > 40) throw new LocalOrganizationMemberRecordError("Le numéro de téléphone est trop long.");
  const result = await call(client, "update_organization_local_member_record", {
    p_organization_id: input.organizationId,
    p_record_id: input.recordId,
    p_first_name: firstName,
    p_last_name: lastName,
    p_email: email,
    p_phone: phone,
  });
  if (result !== true) {
    throw new LocalOrganizationMemberRecordError("La modification de la fiche locale n’a pas été confirmée.");
  }
}

export interface LocalOrganizationFormerMember {
  recordId: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  lastJoinedOn: string;
  lastEndedOn: string;
}

export async function listLocalOrganizationFormerMembers(
  client: RpcClient,
  organizationId: string,
): Promise<LocalOrganizationFormerMember[]> {
  if (!UUID.test(organizationId)) throw new LocalOrganizationMemberRecordError("Identifiant d’Organisation invalide.");
  const result = await call(client, "list_organization_local_member_record_history", {
    p_organization_id: organizationId,
  });
  if (!Array.isArray(result)) throw new LocalOrganizationMemberRecordError("L’historique des fiches locales est invalide.");
  return result.map((item): LocalOrganizationFormerMember => {
    if (!isRecord(item) ||
      typeof item.record_id !== "string" || !UUID.test(item.record_id) ||
      typeof item.first_name !== "string" || typeof item.last_name !== "string" ||
      !(item.email === null || typeof item.email === "string") ||
      !(item.phone === null || typeof item.phone === "string") ||
      typeof item.last_joined_on !== "string" || typeof item.last_ended_on !== "string") {
      throw new LocalOrganizationMemberRecordError("L’historique contient des données invalides.");
    }
    return {
      recordId: item.record_id,
      firstName: item.first_name,
      lastName: item.last_name,
      email: item.email,
      phone: item.phone,
      lastJoinedOn: item.last_joined_on,
      lastEndedOn: item.last_ended_on,
    };
  });
}

export async function transitionLocalOrganizationMemberPeriod(
  client: RpcClient,
  input: {
    organizationId: string;
    recordId: string;
    action: "end" | "renew";
    effectiveOn: string;
    decidedOn?: string;
    competentBody?: string;
    sourceReference?: string | null;
  },
): Promise<void> {
  if (!UUID.test(input.organizationId) || !UUID.test(input.recordId)) {
    throw new LocalOrganizationMemberRecordError("Identifiant de fiche locale invalide.");
  }
  if (input.action !== "end" && input.action !== "renew") {
    throw new LocalOrganizationMemberRecordError("Opération sur la période d’adhésion invalide.");
  }
  validateDate(input.effectiveOn);

  let result: unknown;
  if (input.action === "renew") {
    const decidedOn = input.decidedOn ?? "";
    const competentBody = input.competentBody?.trim() ?? "";
    const sourceReference = input.sourceReference?.trim() || null;
    validateDate(decidedOn);
    if (decidedOn > input.effectiveOn) {
      throw new LocalOrganizationMemberRecordError("La décision de réadhésion ne peut pas être postérieure à sa date d’effet.");
    }
    if (competentBody.length < 2 || competentBody.length > 160) {
      throw new LocalOrganizationMemberRecordError("L’instance compétente doit être précisée (2 à 160 caractères).");
    }
    if (sourceReference && sourceReference.length > 500) {
      throw new LocalOrganizationMemberRecordError("La référence de décision ne peut pas dépasser 500 caractères.");
    }
    result = await call(client, "renew_organization_local_member_period_with_decision", {
      p_organization_id: input.organizationId,
      p_record_id: input.recordId,
      p_effective_on: input.effectiveOn,
      p_decided_on: decidedOn,
      p_competent_body: competentBody,
      p_source_reference: sourceReference,
    });
  } else {
    result = await call(client, "transition_organization_local_member_period", {
      p_organization_id: input.organizationId,
      p_record_id: input.recordId,
      p_action: "end",
      p_effective_on: input.effectiveOn,
    });
  }
  if (typeof result !== "string" || !UUID.test(result)) {
    throw new LocalOrganizationMemberRecordError("La période d’adhésion n’a pas été enregistrée.");
  }
}

export interface LocalOrganizationMemberPeriodHistoryItem {
  recordId: string;
  firstName: string;
  lastName: string;
  joinedOn: string;
  endedOn: string | null;
  status: "active" | "ended";
  decisionDate: string | null;
  competentBody: string | null;
  decisionReference: string | null;
}

export async function listLocalOrganizationMemberPeriodHistory(
  client: RpcClient,
  organizationId: string,
): Promise<LocalOrganizationMemberPeriodHistoryItem[]> {
  if (!UUID.test(organizationId)) throw new LocalOrganizationMemberRecordError("Identifiant d’Organisation invalide.");
  const result = await call(client, "list_organization_local_member_period_history", {
    p_organization_id: organizationId,
  });
  if (!Array.isArray(result)) throw new LocalOrganizationMemberRecordError("L’historique des périodes locales est invalide.");
  return result.map((item): LocalOrganizationMemberPeriodHistoryItem => {
    if (!isRecord(item) ||
      typeof item.record_id !== "string" || !UUID.test(item.record_id) ||
      typeof item.first_name !== "string" || typeof item.last_name !== "string" ||
      typeof item.joined_on !== "string" ||
      !(item.ended_on === null || typeof item.ended_on === "string") ||
      (item.period_status !== "active" && item.period_status !== "ended") ||
      !(item.decision_date === null || typeof item.decision_date === "string") ||
      !(item.competent_body === null || typeof item.competent_body === "string") ||
      !(item.decision_reference === null || typeof item.decision_reference === "string")) {
      throw new LocalOrganizationMemberRecordError("L’historique des périodes contient des données invalides.");
    }
    return {
      recordId: item.record_id,
      firstName: item.first_name,
      lastName: item.last_name,
      joinedOn: item.joined_on,
      endedOn: item.ended_on,
      status: item.period_status,
      decisionDate: item.decision_date,
      competentBody: item.competent_body,
      decisionReference: item.decision_reference,
    };
  });
}
