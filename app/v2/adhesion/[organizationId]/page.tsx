import Link from "next/link";
import { Suspense } from "react";
import { getCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { getVerifiedMembershipApplicationTarget } from "@/lib/v2/organizations/membership-application-target-service";
import { listPublicMembershipOffers } from "@/lib/v2/organizations/membership-offer-service";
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
  let offers: Awaited<ReturnType<typeof listPublicMembershipOffers>> = [];

  try {
    target = await getVerifiedMembershipApplicationTarget(supabase, organizationId);
    if (target) offers = await listPublicMembershipOffers(supabase, organizationId);
  } catch {
    target = null;
    offers = [];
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

  return (
    <section className="v2-auth-card">
      <Link className="v2-auth-brand" href="/v2">← Archery Manager</Link>
      <p className="v2-eyebrow">INSCRIPTION ET COTISATIONS</p>
      <h1>Rejoindre {target.organizationName}</h1>
      <p className="v2-auth-intro">Consultez les formules proposées par l’Organisation avant de déposer une candidature. La création du compte Archer est libre et indépendante ; l’adhésion reste soumise à une décision de l’instance compétente.</p>
      <h2>Formules et cotisations</h2>
      {offers.length ? (
        <div className="v2-org-list">
          {offers.map((offer) => (
            <article className="v2-org-card" key={offer.offerId}>
              <div className="v2-org-card-top">
                <div><h3>{offer.label}</h3><p>{(offer.amountCents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })} · {offer.periodLabel}</p></div>
              </div>
              {offer.description ? <p>{offer.description}</p> : null}
            </article>
          ))}
        </div>
      ) : <p>Aucune formule ni cotisation n’a encore été publiée par cette Organisation. Vous pouvez la contacter pour obtenir ces informations.</p>}
      {!account ? (
        <div className="v2-auth-form">
          <p>Pour déposer une candidature, créez d’abord votre compte Archer gratuit ou connectez-vous si vous en possédez déjà un.</p>
          <Link className="v2-primary-action" href={`/v2/inscription?next=${encodeURIComponent(nextPath)}`}>Créer mon compte Archer <span aria-hidden="true">→</span></Link>
          <p className="v2-auth-switch"><Link href={`/v2/connexion?next=${encodeURIComponent(nextPath)}`}>J’ai déjà un compte : me connecter</Link></p>
        </div>
      ) : account.status !== "active" ? (
        <p className="v2-auth-error">Un compte personnel actif est nécessaire pour déposer une candidature.</p>
      ) : (
        <>
          <p className="v2-auth-intro">Votre compte Archer est indépendant de cette démarche. Votre demande sera transmise à l’Organisation ; elle ne vaut pas admission.</p>
          {erreur === "depot" ? <p className="v2-auth-error" role="alert">La demande n’a pas pu être déposée. Vérifiez que vous n’êtes pas déjà membre, qu’une candidature n’est pas en attente et que la formule choisie est toujours disponible.</p> : null}
          <form action={submitMembershipApplicationAction} className="v2-auth-form">
            <input type="hidden" name="organization_id" value={target.organizationId} />
            {offers.length ? (
              <>
                <label htmlFor="membership-offer">Formule d’adhésion souhaitée</label>
                <select id="membership-offer" name="membership_offer_id" required defaultValue="">
                  <option value="" disabled>Choisir une formule</option>
                  {offers.map((offer) => <option key={offer.offerId} value={offer.offerId}>{offer.label} — {(offer.amountCents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })} · {offer.periodLabel}</option>)}
                </select>
              </>
            ) : null}
            <p>En déposant cette demande, vous autorisez l’Organisation à prendre connaissance de votre identité de compte et de votre adresse e-mail afin de traiter votre candidature. Le tarif sélectionné est conservé avec votre demande, même si l’Organisation modifie ensuite ses formules.</p>
            <button type="submit">Envoyer ma demande d’adhésion</button>
          </form>
        </>
      )}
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
