import type { CompetitionScoreCorrection, OfficialScore } from "@/lib/models";
import { requestToPromise, withAppTransaction } from "@/lib/data/indexed-db";
import { assertOfficialSourceSheets } from "@/lib/data/score-sheet-service";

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

export type ApplyOfficialScoreCorrectionInput = {
  officialScoreId: string;
  officialScore?: number;
  spotCount?: number;
  reason: string;
  correctedByPersonId: string;
};

export async function listScoreCorrections(officialScoreId: string): Promise<CompetitionScoreCorrection[]> {
  return withAppTransaction(["competitionScoreCorrections"], "readonly", async (tx) => {
    const records = await requestToPromise(tx.objectStore("competitionScoreCorrections").index("officialScoreId").getAll(officialScoreId)) as CompetitionScoreCorrection[];
    return records.sort((a, b) => a.correctedAt.localeCompare(b.correctedAt));
  });
}

/** Enregistre une correction immuable et met à jour la projection officielle atomiquement. */
export async function applyOfficialScoreCorrection(input: ApplyOfficialScoreCorrectionInput): Promise<{ officialScore: OfficialScore; corrections: CompetitionScoreCorrection[] }> {
  const reason = input.reason.trim();
  if (!reason) throw new Error("Le motif de correction est obligatoire.");
  if (!input.correctedByPersonId.trim()) throw new Error("L'auteur de la correction est obligatoire.");
  if (input.officialScore !== undefined && !Number.isFinite(input.officialScore)) throw new Error("Le score officiel est invalide.");
  if (input.spotCount !== undefined && (!Number.isInteger(input.spotCount) || input.spotCount < 0)) throw new Error("Le nombre de spots est invalide.");
  if (input.officialScore === undefined && input.spotCount === undefined) throw new Error("Aucune valeur à corriger n'a été fournie.");
  return withAppTransaction(["officialScores", "competitionScoreCorrections", "competitionScoreDisputes", "scoreSheets", "manualPelotonScoreSheets"], "readwrite", async (tx) => {
    const store = tx.objectStore("officialScores");
    const current = await requestToPromise(store.get(input.officialScoreId)) as OfficialScore | undefined;
    if (!current) throw new Error("Résultat officiel introuvable.");
    await assertOfficialSourceSheets(tx, current);
    if (current.status !== "validated" && current.status !== "received" && current.status !== "corrected" && current.status !== "disputed") throw new Error("Ce résultat ne peut pas être corrigé dans son état actuel.");
    if (current.status === "disputed" && current.pendingResolution) throw new Error("Une procédure de résolution attend déjà la validation de l'organisateur.");
    const now = new Date().toISOString();
    const updated: OfficialScore = {
      ...current,
      officialScore: input.officialScore ?? current.officialScore,
      spotCount: input.spotCount ?? current.spotCount,
      status: current.status === "disputed" ? "disputed" : "corrected",
      ...(current.status === "disputed" ? { pendingResolution: { method: "organizer_correction" as const, score: input.officialScore ?? current.officialScore, spotCount: input.spotCount ?? current.spotCount, sourceScoreSheetIds: current.sourceScoreSheetIds, disputeIds: (await requestToPromise(tx.objectStore("competitionScoreDisputes").index("officialScoreId").getAll(current.id)) as import("@/lib/models").CompetitionScoreDispute[]).filter((item) => item.status !== "resolved" && item.status !== "rejected" && item.status !== "withdrawn").map((item) => item.id), reason, proposedByPersonId: input.correctedByPersonId, proposedAt: now } } : {}),
      updatedAt: now,
    };
    const corrections: CompetitionScoreCorrection[] = [];
    if (input.officialScore !== undefined && input.officialScore !== current.officialScore) corrections.push({
      id: createCompatibleId(), officialScoreId: current.id, field: "officialScore",
      previousValue: String(current.officialScore), newValue: String(updated.officialScore),
      previousSportingScore: current.sportingScore, previousOfficialScore: current.officialScore,
      newOfficialScore: updated.officialScore, previousSpotCount: current.spotCount, newSpotCount: updated.spotCount,
      reason, correctedByPersonId: input.correctedByPersonId, correctedAt: now, createdAt: now,
    });
    if (input.spotCount !== undefined && input.spotCount !== current.spotCount) corrections.push({
      id: createCompatibleId(), officialScoreId: current.id, field: "spotCount",
      previousValue: String(current.spotCount), newValue: String(updated.spotCount),
      previousSportingScore: current.sportingScore, previousOfficialScore: current.officialScore,
      newOfficialScore: updated.officialScore, previousSpotCount: current.spotCount, newSpotCount: updated.spotCount,
      reason, correctedByPersonId: input.correctedByPersonId, correctedAt: now, createdAt: now,
    });
    if (corrections.length === 0) throw new Error("Les nouvelles valeurs sont identiques aux valeurs officielles actuelles.");
    for (const correction of corrections) await requestToPromise(tx.objectStore("competitionScoreCorrections").add(correction));
    await requestToPromise(store.put(updated));
    return { officialScore: updated, corrections };
  });
}
