import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { listMyOrganizations } from "@/lib/v2/organizations/organization-service";
import { listMyMembershipOffers } from "@/lib/v2/organizations/membership-offer-service";
import { saveMembershipOfferAction } from "./actions";

async function MembershipOffersContent({ params, searchParams }: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ erreur?: string; enregistre?: string }>;
}) {
  await requireCurrentAccount();
  const [{ organizationId }, query] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const organizations = await listMyOrganizations(supabase);
  const organization = organizations.find((item) => item.organizationId === organizationId);
  if (!organization || !organization.responsibilities.some((role) => role === "president" || role === "vice_president")) {
    redirect("/v2/organisations");
  }
  let offers;
  try {
    offers = await listMyMembershipOffers(supabase, organizationId);
  } catch {
    redirect("/v2/organisations/" + encodeURIComponent(organizationId));
  }

  return (
    <section className="v2-auth-card" aria-labelledby="membership-offers-title">
      <Link className="v2-auth-brand" href={"/v2/organisations/" + organizationId}>← Espace Organisation</Link>
      <p className="v2-eyebrow">INSCRIPTIONS ET COTISATIONS</p>
      <h1 id="membership-offers-title">Formules d’adhésion</h1>
      <p className="v2-auth-intro">Définissez les catégories d’adhésion, leurs tarifs et la période concernée. Vous pouvez proposer plusieurs formules (par exemple selon les catégories définies par votre Organisation). Seules les formules actives seront présentées sur le lien public d’adhésion.</p>
      {query.erreur === "enregistrement" ? <p className="v2-auth-error" role="alert">La formule n’a pas pu être enregistrée. Vérifiez les champs et vos droits.</p> : null}
      {query.enregistre === "1" ? <p className="v2-auth-success" role="status">Formule enregistrée.</p> : null}
      {offers.length ? <div className="v2-org-list">
        {offers.map((offer) => (
          <article className="v2-org-card" key={offer.offerId}>
            <div className="v2-org-card-top">
              <div><h2>{offer.label}</h2><p>{(offer.amountCents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })} · {offer.periodLabel}</p></div>
              <span className="v2-org-status">{offer.isActive ? "Publiée" : "Désactivée"}</span>
            </div>
            {offer.description ? <p>{offer.description}</p> : null}
            <form action={saveMembershipOfferAction} className="v2-auth-form">
              <input type="hidden" name="organization_id" value={organizationId} />
              <input type="hidden" name="offer_id" value={offer.offerId} />
              <label htmlFor={"offer-label-" + offer.offerId}>Intitulé</label>
              <input id={"offer-label-" + offer.offerId} name="label" defaultValue={offer.label} minLength={2} maxLength={80} required />
              <label htmlFor={"offer-description-" + offer.offerId}>Précisions (facultatif)</label>
              <textarea id={"offer-description-" + offer.offerId} name="description" rows={3} maxLength={500} defaultValue={offer.description ?? ""} />
              <label htmlFor={"offer-amount-" + offer.offerId}>Cotisation (€)</label>
              <input id={"offer-amount-" + offer.offerId} name="amount_euros" type="number" min="0" max="100000" step="0.01" defaultValue={(offer.amountCents / 100).toFixed(2)} required />
              <label htmlFor={"offer-period-" + offer.offerId}>Période couverte</label>
              <input id={"offer-period-" + offer.offerId} name="period_label" defaultValue={offer.periodLabel} minLength={2} maxLength={80} placeholder="Saison 2026–2027" required />
              <label htmlFor={"offer-order-" + offer.offerId}>Ordre d’affichage</label>
              <input id={"offer-order-" + offer.offerId} name="display_order" type="number" min="0" max="1000" defaultValue={offer.displayOrder} />
              <label className="flex items-center gap-2"><input type="checkbox" name="is_active" defaultChecked={offer.isActive} /> Publier cette formule</label>
              <button type="submit">Enregistrer cette formule</button>
            </form>
          </article>
        ))}
      </div> : <div className="v2-org-empty"><h2>Aucune formule créée</h2><p>Ajoutez les tarifs que les candidats devront pouvoir consulter avant de déposer leur demande.</p></div>}
      <article className="v2-org-card">
        <h2>Ajouter une formule</h2>
        <form action={saveMembershipOfferAction} className="v2-auth-form">
          <input type="hidden" name="organization_id" value={organizationId} />
          <label htmlFor="new-offer-label">Intitulé</label>
          <input id="new-offer-label" name="label" minLength={2} maxLength={80} placeholder="Adulte, jeune, découverte…" required />
          <label htmlFor="new-offer-description">Précisions (facultatif)</label>
          <textarea id="new-offer-description" name="description" rows={3} maxLength={500} />
          <label htmlFor="new-offer-amount">Cotisation (€)</label>
          <input id="new-offer-amount" name="amount_euros" type="number" min="0" max="100000" step="0.01" defaultValue="0" required />
          <label htmlFor="new-offer-period">Période couverte</label>
          <input id="new-offer-period" name="period_label" minLength={2} maxLength={80} placeholder="Saison 2026–2027" required />
          <label htmlFor="new-offer-order">Ordre d’affichage</label>
          <input id="new-offer-order" name="display_order" type="number" min="0" max="1000" defaultValue={offers.length} />
          <label className="flex items-center gap-2"><input type="checkbox" name="is_active" defaultChecked /> Publier cette formule</label>
          <button type="submit">Ajouter la formule</button>
        </form>
      </article>
      <p className="v2-auth-legal">Ces tarifs sont des informations publiques. Leur publication ne déclenche aucun paiement et ne vaut pas admission : la décision d’adhésion reste prise par l’instance compétente.</p>
    </section>
  );
}

export default function OrganizationMembershipOffersPage(props: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ erreur?: string; enregistre?: string }>;
}) {
  return <main className="v2-shell v2-auth-shell"><Suspense fallback={<section className="v2-auth-card">Chargement des formules…</section>}><MembershipOffersContent {...props} /></Suspense></main>;
}
