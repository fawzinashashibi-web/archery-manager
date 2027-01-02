import Link from "next/link";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { listOrganizationDocuments } from "@/lib/v2/organizations/organization-document-service";
import { listOrganizationMembersForPresident } from "@/lib/v2/organizations/member-admin-service";
import { uploadOrganizationDocumentAction, deleteOrganizationInternalDocumentAction } from "./actions";

const BUCKET = "organization-documents";
const dateLabel = (value: string) => new Date(value).toLocaleString("fr-FR");
const sizeLabel = (value: number) => value < 1024 * 1024
  ? `${Math.max(1, Math.round(value / 1024))} Ko`
  : `${(value / (1024 * 1024)).toFixed(1)} Mo`;

async function OrganizationDocumentsContent({ params, searchParams }: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ etat?: string }>;
}) {
  await requireCurrentAccount();
  const { organizationId } = await params;
  const { etat } = await searchParams;
  const supabase = await createClient();
  const documents = await listOrganizationDocuments(supabase, organizationId);
  let members: Awaited<ReturnType<typeof listOrganizationMembersForPresident>> = [];
  try {
    members = await listOrganizationMembersForPresident(supabase, organizationId);
  } catch {
    // Document consultation can be available even when the member list is not.
  }
  const downloadResults = await Promise.all(documents.map(async (document) => {
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(document.storagePath, 60);
    return [document.documentId, data?.signedUrl ?? null] as const;
  }));
  const downloadUrls = new Map(downloadResults);

  return <section className="v2-organizations-content">
    <Link className="v2-auth-brand" href={`/v2/organisations/${organizationId}`}>← Tableau de bord Organisation</Link>
    <p className="v2-eyebrow">ADMINISTRATION · DOCUMENTS</p>
    <h1>Documents de l’Organisation</h1>
    <p className="v2-auth-intro">Les documents internes restent dans l’espace de l’Organisation. Lorsqu’un document est délivré à un archer, une copie personnelle pérenne est conservée dans son espace Archer, même après son départ de l’Organisation. Un document délivré ne peut plus être remplacé ni supprimé par l’Organisation.</p>

    {etat === "ajoute" ? <p className="v2-auth-success" role="status">Le document interne a été ajouté.</p> : null}
    {etat === "emis" ? <p className="v2-auth-success" role="status">Le document a été délivré à l’archer. Son exemplaire personnel est conservé dans son espace Documents.</p> : null}
    {etat === "supprime" ? <p className="v2-auth-success" role="status">Le document interne a été supprimé.</p> : null}
    {etat === "supprime-nettoyage-a-reprendre" ? <p className="v2-auth-success" role="status">Le document interne a bien été retiré de la liste et son accès est coupé. Le fichier privé restant n’a pas pu être nettoyé automatiquement ; il est inaccessible et nécessitera un nettoyage technique différé.</p> : null}
    {etat?.startsWith("erreur") || etat === "fichier-invalide" ? <p className="v2-auth-error" role="alert">L’opération a échoué. Vérifiez le fichier, les droits et les informations saisies. Les documents déjà délivrés ne peuvent pas être supprimés.</p> : null}

    <section className="v2-org-card">
      <h2>Ajouter un document interne</h2>
      <p>Pour les documents de fonctionnement de l’Organisation, non destinés à être remis dans l’espace personnel d’un archer.</p>
      <form action={uploadOrganizationDocumentAction} className="v2-auth-form" encType="multipart/form-data">
        <input type="hidden" name="organization_id" value={organizationId} />
        <input type="hidden" name="scope" value="internal" />
        <label htmlFor="internal-document-title">Titre</label>
        <input id="internal-document-title" name="title" type="text" maxLength={180} required />
        <label htmlFor="internal-document-description">Description (facultative)</label>
        <textarea id="internal-document-description" name="description" maxLength={2000} rows={3} />
        <label htmlFor="internal-document-file">Fichier (PDF, image ou document bureautique, 20 Mo maximum)</label>
        <input id="internal-document-file" name="document_file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.odt,.ods" required />
        <button type="submit">Ajouter le document interne</button>
      </form>
    </section>

    <section className="v2-org-card">
      <h2>Délivrer un document à un archer</h2>
      <p>Le document est conservé dans les documents personnels de son destinataire. Cette délivrance est définitive : l’Organisation ne pourra ni retirer le document ni en modifier le contenu.</p>
      {members.length === 0 ? <p className="v2-auth-legal">Aucun membre Archer actif disponible, ou la liste des membres n’est pas accessible avec vos droits.</p> : (
        <form action={uploadOrganizationDocumentAction} className="v2-auth-form" encType="multipart/form-data">
          <input type="hidden" name="organization_id" value={organizationId} />
          <input type="hidden" name="scope" value="issued_to_archer" />
          <label htmlFor="issued-document-recipient">Archer destinataire</label>
          <select id="issued-document-recipient" name="recipient_account_id" required defaultValue="">
            <option value="" disabled>Choisir un membre actif</option>
            {members.map((member) => <option key={member.accountId} value={member.accountId}>{member.email ?? member.accountId}</option>)}
          </select>
          <label htmlFor="issued-document-title">Titre</label>
          <input id="issued-document-title" name="title" type="text" maxLength={180} required />
          <label htmlFor="issued-document-description">Description (facultative)</label>
          <textarea id="issued-document-description" name="description" maxLength={2000} rows={3} />
          <label htmlFor="issued-document-file">Fichier (PDF, image ou document bureautique, 20 Mo maximum)</label>
          <input id="issued-document-file" name="document_file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.odt,.ods" required />
          <button type="submit">Délivrer et conserver dans l’espace Archer</button>
        </form>
      )}
    </section>

    <section className="v2-org-card">
      <h2>Documents enregistrés ({documents.length})</h2>
      {documents.length === 0 ? <p>Aucun document enregistré pour cette Organisation.</p> : (
        <div className="v2-org-list">
          {documents.map((document) => (
            <article className="v2-org-empty" key={document.documentId}>
              <div className="v2-org-card-top">
                <div>
                  <p className="v2-eyebrow">{document.scope === "internal" ? "DOCUMENT INTERNE" : "DOCUMENT DÉLIVRÉ À UN ARCHER"}</p>
                  <h3>{document.title}</h3>
                  <p>{document.originalFilename} · {sizeLabel(document.byteSize)}</p>
                </div>
                <span className="v2-org-status">{document.scope === "internal" ? "Interne" : "Pérenne"}</span>
              </div>
              {document.description ? <p>{document.description}</p> : null}
              <p className="v2-auth-legal">{document.scope === "issued_to_archer" ? `Délivré le ${document.issuedAt ? dateLabel(document.issuedAt) : "—"} · Destinataire : ${document.recipientAccountId ?? "—"}` : `Ajouté le ${dateLabel(document.createdAt)}`}</p>
              {downloadUrls.get(document.documentId) ? <p><a className="v2-org-edit-link" href={downloadUrls.get(document.documentId)!} target="_blank" rel="noreferrer">Consulter / télécharger →</a></p> : <p className="v2-auth-legal">Lien de consultation temporairement indisponible.</p>}
              {document.scope === "internal" ? (
                <form action={deleteOrganizationInternalDocumentAction} className="v2-auth-form">
                  <input type="hidden" name="organization_id" value={organizationId} />
                  <input type="hidden" name="document_id" value={document.documentId} />
                  <input type="hidden" name="storage_path" value={document.storagePath} />
                  <button className="v2-auth-secondary" type="submit">Supprimer ce document interne</button>
                </form>
              ) : <p className="v2-auth-legal">Document personnel délivré : conservation définitive, non supprimable par l’Organisation.</p>}
            </article>
          ))}
        </div>
      )}
    </section>
    <Link className="v2-auth-brand" href={`/v2/organisations/${organizationId}`}>← Retour à l’Organisation</Link>
  </section>;
}

export default function OrganizationDocumentsPage({ params, searchParams }: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ etat?: string }>;
}) {
  return <main className="v2-shell v2-auth-shell"><Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement des documents…</section>}>
    <OrganizationDocumentsContent params={params} searchParams={searchParams} />
  </Suspense></main>;
}
