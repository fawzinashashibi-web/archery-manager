import type { CompetitionScoreDispute, CompetitionScoreDisputeEvent, CompetitionScoreDisputeStatus, OfficialScore, ScoreSheet, ScoreWorkflowNotification } from "@/lib/models";
import { requestToPromise, withAppTransaction } from "@/lib/data/indexed-db";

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

export async function listScoreDisputes(officialScoreId: string): Promise<CompetitionScoreDispute[]> {
  return withAppTransaction(["competitionScoreDisputes"], "readonly", (tx) => requestToPromise(tx.objectStore("competitionScoreDisputes").index("officialScoreId").getAll(officialScoreId)) as Promise<CompetitionScoreDispute[]>);
}

export async function createScoreDispute(input: { officialScoreId: string; shotRecordId?: string; filedByPersonId: string; reason: string }): Promise<CompetitionScoreDispute> {
  if (!input.reason.trim()) throw new Error("Le motif de contestation est obligatoire.");
  if (!input.filedByPersonId.trim()) throw new Error("L'auteur de la contestation est obligatoire.");
  return withAppTransaction(["officialScores", "competitionScoreDisputes", "competitionScoreDisputeEvents", "shotRecords", "scoreSheets", "scoreWorkflowNotifications"], "readwrite", async (tx) => {
    const official = await requestToPromise(tx.objectStore("officialScores").get(input.officialScoreId)) as OfficialScore | undefined;
    if (!official) throw new Error("Résultat officiel introuvable.");
    if (official.pendingResolution) throw new Error("La validation de la résolution en cours doit être terminée avant d'ouvrir un autre litige.");
    if (input.shotRecordId) {
      const shot = await requestToPromise(tx.objectStore("shotRecords").get(input.shotRecordId)) as import("@/lib/models").ShotRecord | undefined;
      if (!shot || !official.sourceScoreSheetIds.includes(shot.scoreSheetId)) throw new Error("La flèche ne fait pas partie des saisies de ce résultat officiel.");
    }
    const now = new Date().toISOString();
    const dispute: CompetitionScoreDispute = {
      id: createCompatibleId(), officialScoreId: official.id, previousOfficialStatus: official.status === "disputed" ? official.statusBeforeDispute ?? "received" : official.status, shotRecordId: input.shotRecordId,
      filedByPersonId: input.filedByPersonId, reason: input.reason.trim(), status: "open", filedAt: now, createdAt: now,
    };
    const event: CompetitionScoreDisputeEvent = {
      id: createCompatibleId(), disputeId: dispute.id, officialScoreId: official.id,
      toStatus: "open", actorPersonId: input.filedByPersonId, note: dispute.reason, occurredAt: now,
    };
    await requestToPromise(tx.objectStore("competitionScoreDisputes").add(dispute));
    await requestToPromise(tx.objectStore("competitionScoreDisputeEvents").add(event));
    await requestToPromise(tx.objectStore("officialScores").put({ ...official, statusBeforeDispute: official.status === "disputed" ? official.statusBeforeDispute ?? "received" : official.status, status: "disputed", pendingResolution: undefined, updatedAt: now }));
    for (const sheetId of official.sourceScoreSheetIds) {
      const sheet = await requestToPromise(tx.objectStore("scoreSheets").get(sheetId)) as ScoreSheet | undefined;
      if (sheet?.recordedByPersonId) await requestToPromise(tx.objectStore("scoreWorkflowNotifications").add({ id: createCompatibleId(), officialScoreId: official.id, disputeId: dispute.id, scoreSheetId: sheet.id, recipientPersonId: sheet.recordedByPersonId, type: "divergence_opened", payload: { message: dispute.reason }, createdAt: now } satisfies ScoreWorkflowNotification));
    }
    return dispute;
  });
}

export async function updateScoreDispute(input: { id: string; status: Exclude<CompetitionScoreDisputeStatus, "open">; actorPersonId: string; decision?: string; assignedToPersonId?: string }): Promise<CompetitionScoreDispute> {
  if (!input.actorPersonId.trim()) throw new Error("L'auteur du traitement est obligatoire.");
  if ((input.status === "resolved" || input.status === "rejected") && !input.decision?.trim()) throw new Error("Une décision motivée est obligatoire.");
  return withAppTransaction(["officialScores", "competitionScoreDisputes", "competitionScoreDisputeEvents", "scoreSheetReceipts", "scoreSheetReceiptResolutions"], "readwrite", async (tx) => {
    const disputes = tx.objectStore("competitionScoreDisputes");
    const current = await requestToPromise(disputes.get(input.id)) as CompetitionScoreDispute | undefined;
    if (!current) throw new Error("Contestation introuvable.");
    if (current.status === "resolved" || current.status === "rejected" || current.status === "withdrawn") throw new Error("Cette contestation est déjà clôturée.");
    const isClosing = input.status === "resolved" || input.status === "rejected" || input.status === "withdrawn";
    if (isClosing) {
      const official = await requestToPromise(tx.objectStore("officialScores").get(current.officialScoreId)) as OfficialScore | undefined;
      if (!official || official.status !== "validated") throw new Error("Une contestation ne peut être clôturée qu'après validation du résultat officiel.");
      const [receipts, resolutions] = await Promise.all([
        requestToPromise(tx.objectStore("scoreSheetReceipts").index("officialScoreId").getAll(official.id)) as Promise<import("@/lib/models").ScoreSheetReceipt[]>,
        requestToPromise(tx.objectStore("scoreSheetReceiptResolutions").index("officialScoreId").getAll(official.id)) as Promise<import("@/lib/models").ScoreSheetReceiptResolution[]>,
      ]);
      const resolved = new Set(resolutions.flatMap((item) => item.divergentReceiptIds));
      if (receipts.some((item) => item.disposition === "divergent" && !resolved.has(item.id))) throw new Error("La divergence associée doit être clôturée avec le résultat validé.");
    }
    const now = new Date().toISOString();
    const updated: CompetitionScoreDispute = {
      ...current, status: input.status, assignedToPersonId: input.assignedToPersonId ?? current.assignedToPersonId,
      decision: input.decision?.trim() ?? current.decision,
      resolvedByPersonId: input.status === "resolved" || input.status === "rejected" || input.status === "withdrawn" ? input.actorPersonId : current.resolvedByPersonId,
      resolvedAt: input.status === "resolved" || input.status === "rejected" || input.status === "withdrawn" ? now : current.resolvedAt,
      updatedAt: now,
    };
    const event: CompetitionScoreDisputeEvent = {
      id: createCompatibleId(), disputeId: current.id, officialScoreId: current.officialScoreId,
      fromStatus: current.status, toStatus: input.status, actorPersonId: input.actorPersonId,
      note: input.decision?.trim(), occurredAt: now,
    };
    await requestToPromise(disputes.put(updated));
    await requestToPromise(tx.objectStore("competitionScoreDisputeEvents").add(event));
    if (isClosing) {
      const official = await requestToPromise(tx.objectStore("officialScores").get(current.officialScoreId)) as OfficialScore | undefined;
      const [remaining, receipts, resolutions] = await Promise.all([
        requestToPromise(disputes.index("officialScoreId").getAll(current.officialScoreId)) as Promise<CompetitionScoreDispute[]>,
        requestToPromise(tx.objectStore("scoreSheetReceipts").index("officialScoreId").getAll(current.officialScoreId)) as Promise<import("@/lib/models").ScoreSheetReceipt[]>,
        requestToPromise(tx.objectStore("scoreSheetReceiptResolutions").index("officialScoreId").getAll(current.officialScoreId)) as Promise<import("@/lib/models").ScoreSheetReceiptResolution[]>,
      ]);
      const resolved = new Set(resolutions.flatMap((item) => item.divergentReceiptIds));
      const pendingDivergence = receipts.some((item) => item.disposition === "divergent" && !resolved.has(item.id));
      if (official && official.status !== "validated" && !remaining.some((item) => item.id !== current.id && item.status !== "resolved" && item.status !== "rejected" && item.status !== "withdrawn") && !pendingDivergence) {
        await requestToPromise(tx.objectStore("officialScores").put({ ...official, status: official.statusBeforeDispute ?? (official.status === "disputed" ? "verified" : official.status), statusBeforeDispute: undefined, updatedAt: now }));
      }
    }
    return updated;
  });
}

export async function listScoreDisputeEvents(disputeId: string): Promise<CompetitionScoreDisputeEvent[]> {
  return withAppTransaction(["competitionScoreDisputeEvents"], "readonly", async (tx) => {
    const events = await requestToPromise(tx.objectStore("competitionScoreDisputeEvents").index("disputeId").getAll(disputeId)) as CompetitionScoreDisputeEvent[];
    return events.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  });
}
