import Link from "next/link";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { canEndOrganizationMembership, listOrganizationMembersForPresident } from "@/lib/v2/organizations/member-admin-service";
import { endOrganizationMembershipByPresidentAction, resignFromOrganizationAction } from "./actions";
async function MembersContent({ params, searchParams }: { params: Promise<{ organizationId: string }>; searchParams: Promise<{ erreur?: string; retire?: string }> }) {
  await requireCurrentAccount();
  const { organizationId } = await params;
  const { erreur, retire } = await searchParams;
  const supabase = await createClient();
  const members = await listOrganizationMembersForPresident(supabase, organizationId);
  const canEndMemberships = await canEndOrganizationMembership(supabase, organizationId);
  const currentMembership = members.find((member) => member.isCurrentAccount);
  return <section className="v2-organizations-content">
    <Link className="v2-auth-brand" href="/v2/organisations">← Mes Organisations</Link>
    <p className="v2-eyebrow">GESTION DES ADHÉSIONS</p><h1>Membres de l’Organisation</h1>
    <p className="v2-auth-intro">Le Président, ou le Vice-président pendant une délégation présidentielle active, peut mettre fin à l’adhésion d’un autre membre. Le Secrétaire et le Secrétaire adjoint lorsque sa délégation est activée disposent d’un accès en consultation à cette liste, sans pouvoir de révocation. La clôture administrative ne remplace pas la démission personnelle.</p>
    {retire === "1" ? <p className="v2-auth-success" role="status">L’adhésion a été clôturée et son historique conservé.</p> : null}
    {erreur ? <p className="v2-auth-error" role="alert">{erreur === "demission" ? "La démission n’a pas pu être enregistrée. Vérifiez la date et vos responsabilités en cours." : "La clôture a été refusée. Vérifiez le motif, vos droits et le maintien de deux responsables distincts pour une Organisation vérifiée."}</p> : null}
    {currentMembership ? <article className="v2-org-card">
      <h2>Quitter cette Organisation</h2>
      <p>Vous pouvez déclarer votre démission sans autorisation du Président. Elle mettra fin à votre adhésion ainsi qu’aux responsabilités et délégations que vous détenez dans cette Organisation. Cette démarche ne supprime pas votre compte Archer ni vos accès à d’autres espaces.</p>
      <form action={resignFromOrganizationAction} className="v2-auth-form">
        <input type="hidden" name="organization_id" value={organizationId}/>
        <label htmlFor="resignation-date">Date d’effet de la démission</label>
        <input id="resignation-date" name="effective_on" type="date" min={currentMembership.joinedOn} max={new Date().toISOString().slice(0,10)} defaultValue={new Date().toISOString().slice(0,10)} required/>
        <label className="v2-auth-legal" htmlFor="confirm-resignation">
          <input id="confirm-resignation" name="confirm_resignation" type="checkbox" value="yes" required/>
          Je confirme ma décision de quitter cette Organisation. Je comprends que mon adhésion et les responsabilités que j’y exerce prendront fin à la date indiquée.
        </label>
        <button type="submit" className="v2-auth-secondary">Confirmer ma démission</button>
      </form>
    </article> : null}
    {members.length === 0 ? <div className="v2-org-empty"><h2>Aucun membre actif</h2></div> : <div className="v2-org-list">
      {members.map((member) => <article className="v2-org-card" key={member.membershipId}>
        <div className="v2-org-card-top"><div><p className="v2-eyebrow">MEMBRE ACTIF</p><h2>{member.email ?? member.accountId}</h2><p>Adhérent depuis le {new Date(`${member.joinedOn}T00:00:00`).toLocaleDateString("fr-FR")}</p></div>
          {member.isCurrentAccount ? <span className="v2-org-status">Votre adhésion</span> : null}</div>
        {member.isCurrentAccount ? <p className="v2-auth-legal">Votre propre départ s’effectue depuis la démarche de démission personnelle ci-dessus.</p> : canEndMemberships ? <form action={endOrganizationMembershipByPresidentAction} className="v2-auth-form">
          <input type="hidden" name="organization_id" value={organizationId}/><input type="hidden" name="membership_id" value={member.membershipId}/>
          <label htmlFor={`reason-${member.membershipId}`}>Motif de clôture</label><input id={`reason-${member.membershipId}`} name="reason" type="text" minLength={3} maxLength={500} required placeholder="Motif administratif"/>
          <label htmlFor={`source-${member.membershipId}`}>Référence de la décision ou du dossier (facultatif)</label><input id={`source-${member.membershipId}`} name="source_reference" type="text" maxLength={500}/>
          <button className="v2-auth-secondary" type="submit">Mettre fin à cette adhésion</button>
        </form> : <p className="v2-auth-legal">Consultation uniquement : la clôture d’une adhésion est réservée au Président ou au Vice-président délégué.</p>}
      </article>)}
    </div>}
    <p className="v2-auth-legal">Le Président ne peut pas utiliser la procédure administrative pour mettre fin à sa propre adhésion. Le Vice-président délégué ne peut jamais mettre fin à l’adhésion du Président. Une révocation qui ferait tomber une Organisation vérifiée sous deux responsables distincts est refusée ; la nomination d’un remplaçant doit alors être effectuée avant la clôture.</p>
    <Link className="v2-auth-brand" href="/v2/organisations">← Retour aux Organisations</Link>
  </section>;
}
export default function OrganizationMembersPage({ params, searchParams }: { params: Promise<{ organizationId: string }>; searchParams: Promise<{ erreur?: string; retire?: string }> }) {
  return <main className="v2-shell v2-auth-shell"><Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement des membres…</section>}><MembersContent params={params} searchParams={searchParams}/></Suspense></main>;
}
