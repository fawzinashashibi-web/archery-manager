import Link from "next/link";
import { Suspense } from "react";
import { getCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { getVerifiedMembershipApplicationTarget } from "@/lib/v2/organizations/membership-application-target-service";
import { submitMembershipApplicationAction } from "./actions";

async function ApplicationTargetContent({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ erreur?: string }>;
}) {
  const account = await getCurrentAccount();
  const { organizationId } = await params;
  const { erreur } = await searchParams;
  const nextPath = `/v2/adhesion/${organizationId}`;
  const supabase = await createClient();
  let target = null;

  try {
    target = await getVerifiedMembershipApplicationTarget(supabase, organizationId);
  } catch {
    target = null;
  }

  if (!target) {
    return (
      <section className="v2-auth-card">
        <Link className="v2-auth-brand" href="/v2">← Archery Manager</Link>
        <h1>Lien d’adhésion indisponible</h1>
        <p className="v2-auth-intro">Cette Organisation n’est pas accessible pour une nouvelle candidature. Le lien peut être incorrect ou l’Organisation ne pas être vérifiée.</p>
      </section>
    );
  }

  if (!account) {
    return (
      <section className="v2-auth-card">
        <Link className="v2-auth-brand" href="/v2">← Archery Manager</Link>
        <p className="v2-eyebrow">CANDIDATURE D’ADHÉSION</p>
        <h1>Rejoindre {target.organizationName}</h1>
        <p className="v2-auth-intro">Vous pouvez créer librement votre compte Archer, sans attendre l’accord de cette Organisation. La demande d’adhésion est une démarche séparée : elle sera transmise à l’Organisation une fois connecté.</p>
        <div className="v2-auth-form">
          <Link className="v2-primary-action" href={`/v2/inscription?next=${encodeURIComponent(nextPath)}`}>Créer mon compte Archer <span aria-hidden="true">→</span></Link>
          <p className="v2-auth-switch"><Link href={`/v2/connexion?next=${encodeURIComponent(nextPath)}`}>J’ai déjà un compte : me connecter</Link></p>
        </div>
      </section>
    );
  }

  if (account.status !== "active") {
    return (
      <section className="v2-auth-card">
        <Link className="v2-auth-brand" href="/v2/compte">← Mon compte</Link>
        <h1>Déposer une demande d’adhésion</h1>
        <p className="v2-auth-error">Un compte personnel actif est nécessaire pour déposer une candidature.</p>
      </section>
    );
  }

  return (
    <section className="v2-auth-card">
      <Link className="v2-auth-brand" href="/v2/compte/adhesions">← Mes demandes d’adhésion</Link>
      <p className="v2-eyebrow">CANDIDATURE D’ADHÉSION</p>
      <h1>Rejoindre {target.organizationName}</h1>
      <p className="v2-auth-intro">Votre compte Archer est indépendant de cette démarche. Votre demande sera transmise à l’Organisation ; elle ne vaut pas admission, qui dépend d’une décision de l’instance compétente.</p>
      {erreur === "depot" ? <p className="v2-auth-error" role="alert">La demande n’a pas pu être déposée. Vérifiez que vous n’êtes pas déjà membre et qu’aucune autre candidature n’est en attente.</p> : null}
      <form action={submitMembershipApplicationAction} className="v2-auth-form">
        <input type="hidden" name="organization_id" value={target.organizationId} />
        <p>En déposant cette demande, vous autorisez l’Organisation à prendre connaissance de votre identité de compte et de votre adresse e-mail afin de traiter votre candidature.</p>
        <button type="submit">Envoyer ma demande d’adhésion</button>
      </form>
    </section>
  );
}

export default function MembershipApplicationTargetPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ erreur?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement de l’Organisation…</section>}>
        <ApplicationTargetContent params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
