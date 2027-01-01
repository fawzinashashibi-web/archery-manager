import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { listMyIssuedOrganizationDocuments } from "@/lib/v2/organizations/organization-document-service";

const BUCKET = "organization-documents";
const dateLabel = (value: string) => new Date(value).toLocaleString("fr-FR");
const sizeLabel = (value: number) => value < 1024 * 1024
  ? `${Math.max(1, Math.round(value / 1024))} Ko`
  : `${(value / (1024 * 1024)).toFixed(1)} Mo`;

function ArcherNav() {
  return <nav className="v2-org-card" aria-label="Navigation de l’espace Archer">
    <h2>Mon espace Archer</h2>
    <ul className="v2-org-list">
      <li><Link href="/v2/archer">Accueil de mon espace Archer</Link></li>
      <li><Link href="/v2/archer/identite">Identité</Link></li>
      <li><Link href="/v2/archer/confidentialite">Confidentialité de mon profil</Link></li>
      <li><Link href="/v2/archer/affiliations">Mes affiliations et licences fédérales</Link></li>
      <li><Link href="/v2/archer/materiel">Mon matériel</Link></li>
      <li><Link href="/v2/archer/documents">Mes documents personnels</Link></li>
      <li><Link href="/v2/archer/activites">Activités</Link></li>
    </ul>
  </nav>;
}

async function Content() {
  await connection();
  await requireCurrentAccount();
  const supabase = await createClient();
  const documents = await listMyIssuedOrganizationDocuments(supabase);
  const links = await Promise.all(documents.map(async (document) => {
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(document.storagePath, 60);
    return [document.documentId, data?.signedUrl ?? null] as const;
  }));
  const signedUrls = new Map(links);
  return <section className="v2-auth-card v2-account-card">
    <ArcherNav />
    <p className="v2-eyebrow">ESPACE ARCHER · DOCUMENTS PERSONNELS</p>
    <h1>Mes documents</h1>
    <p className="v2-auth-intro">Les documents qui vous ont été délivrés par une Organisation sont conservés dans votre espace personnel. Votre départ de l’Organisation ne les retire pas de cette rubrique.</p>
    {documents.length === 0 ? <div className="v2-org-empty"><h2>Aucun document délivré</h2><p>Les documents personnels remis par vos Organisations apparaîtront ici.</p></div> : (
      <div className="v2-org-list">
        {documents.map((document) => (
          <article className="v2-org-card" key={document.documentId}>
            <p className="v2-eyebrow">{document.organizationName}</p>
            <h2>{document.title}</h2>
            {document.description ? <p>{document.description}</p> : null}
            <p className="v2-auth-legal">{document.originalFilename} · {sizeLabel(document.byteSize)} · Délivré le {dateLabel(document.issuedAt)}</p>
            {signedUrls.get(document.documentId)
              ? <a className="v2-org-edit-link" href={signedUrls.get(document.documentId)!} target="_blank" rel="noreferrer">Consulter / télécharger →</a>
              : <p className="v2-auth-legal">Lien de consultation temporairement indisponible.</p>}
          </article>
        ))}
      </div>
    )}
    <Link className="v2-auth-brand" href="/v2/archer">← Retour à mon espace Archer</Link>
  </section>;
}

export default function ArcherDocumentsPage() {
  return <main className="v2-shell v2-auth-shell">
    <Suspense fallback={<section className="v2-auth-card">Chargement de vos documents…</section>}>
      <Content />
    </Suspense>
  </main>;
}
