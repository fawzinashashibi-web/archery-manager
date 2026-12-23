import { redirect } from "next/navigation";

/**
 * L'ancien formulaire créait les feuilles directement dans localStorage.
 * Le flux V1 passe désormais par les activités, leurs parcours et leurs
 * participants, puis crée les feuilles via les services IndexedDB.
 */
export default function LegacyNewTrainingScoreSheetPage() {
  redirect("/activites");
}
