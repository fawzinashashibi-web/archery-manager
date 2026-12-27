import { saveArcherProfileAction,saveArcherProfilePhotoAction,deleteArcherProfilePhotoAction } from "../actions";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
function ArcherNav(){return <nav className="v2-org-card" aria-label="Navigation de l’espace Archer"><h2>Mon espace Archer</h2><ul className="v2-org-list"><li><Link href="/v2/archer">Accueil de mon espace Archer</Link></li><li><Link href="/v2/archer/identite">Identité</Link></li><li><Link href="/v2/archer/confidentialite">Confidentialité de mon profil</Link></li><li><Link href="/v2/archer/affiliations">Mes affiliations et licences fédérales</Link></li><li><Link href="/v2/archer/materiel">Mon matériel</Link></li><li><Link href="/v2/archer/activites">Activités</Link></li></ul></nav>}
async function Content({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){await connection();await requireCurrentAccount();const query=await searchParams;const supabase=await createClient();const {data,error}=await supabase.rpc("get_my_archer_profile");if(error||!data||typeof data!=="object"||Array.isArray(data))throw new Error("Impossible de charger le profil Archer.");const profile=data as {first_name:string;last_name:string;city:string|null;department:string|null;country:string;date_of_birth:string|null;public_identifier:string|null;profile_photo_path:string|null};const {data:ownPhoto}=profile.profile_photo_path?await supabase.storage.from("archer-profile-photos").createSignedUrl(profile.profile_photo_path,300):{data:null};
return <section className="v2-auth-card v2-account-card"><ArcherNav/><p className="v2-eyebrow">ESPACE ARCHER · MON COMPTE</p><h1>Identité</h1><section className="v2-org-empty" aria-labelledby="archer-photo-title">
        <h2 id="archer-photo-title">Ma photo de profil</h2>
        <p>Votre photo est privée par défaut. Elle est accessible aux responsables habilités de vos Organisations d’affiliation pour la gestion de l’adhésion. Vous pouvez autoriser son affichage public ou aux autres archers dans les préférences de confidentialité ci-dessous.</p>
        <form action={saveArcherProfilePhotoAction} className="v2-auth-form">
          <label htmlFor="archer-profile-photo">Choisir une photo (JPEG, PNG ou WebP, 5 Mo maximum)</label>
          <input id="archer-profile-photo" name="profile_photo" type="file" accept="image/jpeg,image/png,image/webp" required />
          <button type="submit">Enregistrer ma photo</button>
        </form>
        {ownPhoto?.signedUrl ? <img src={ownPhoto.signedUrl} alt="Votre photo de profil" width={160} height={160} className="rounded-lg object-cover" /> : null}
        {profile.profile_photo_path ? <form action={deleteArcherProfilePhotoAction} className="v2-auth-form">
          <p>Une photo est actuellement associée à votre profil.</p>
          <button type="submit" className="v2-auth-secondary">Supprimer ma photo</button>
        </form> : <p>Aucune photo de profil enregistrée.</p>}
      </section>

      <section className="v2-org-empty" aria-labelledby="archer-identity-title">
        <h2 id="archer-identity-title">Identité</h2>
        <form action={saveArcherProfileAction} className="v2-auth-form">
        <label htmlFor="archer-first-name">Prénom</label>
        <input id="archer-first-name" name="first_name" type="text" minLength={1} maxLength={100} defaultValue={profile.first_name} autoComplete="given-name" required />
        <label htmlFor="archer-last-name">Nom</label>
        <input id="archer-last-name" name="last_name" type="text" minLength={1} maxLength={100} defaultValue={profile.last_name} autoComplete="family-name" required />
        <label htmlFor="archer-date-of-birth">Date de naissance (nécessaire pour les catégories de compétition)</label>
        <input id="archer-date-of-birth" name="date_of_birth" type="date" max={new Date().toISOString().slice(0, 10)} defaultValue={profile.date_of_birth ?? ""} autoComplete="bday" />
        <p className="text-sm">Cette information reste privée vis-à-vis du public et des autres archers. Vos Organisations d’affiliation peuvent la consulter pour la gestion de votre adhésion et elle sera demandée ou confirmée lors de votre inscription à une compétition officielle ou amicale afin de déterminer votre catégorie de tir.</p>
        <label htmlFor="archer-city">Ville (facultatif)</label>
        <input id="archer-city" name="city" type="text" maxLength={120} defaultValue={profile.city ?? ""} autoComplete="address-level2" />
        <label htmlFor="archer-department">Département (facultatif)</label>
        <input id="archer-department" name="department" type="text" maxLength={120} defaultValue={profile.department ?? ""} />
        <label htmlFor="archer-country">Pays</label>
        <input id="archer-country" name="country" type="text" minLength={2} maxLength={100} defaultValue={profile.country || "France"} autoComplete="country-name" required />
        <button type="submit">Enregistrer mon profil <span aria-hidden="true">→</span></button>
      </form>
      </section></section>}
export default function Page({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){return <main className="v2-shell v2-auth-shell"><Suspense fallback={<section className="v2-auth-card">Chargement…</section>}><Content searchParams={searchParams}/></Suspense></main>}