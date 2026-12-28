import { listMyArcherEquipment } from "@/lib/v2/archer/equipment-service";import { saveArcherEquipmentAction,deleteArcherEquipmentAction } from "../equipment-actions";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
function ArcherNav(){return <nav className="v2-org-card" aria-label="Navigation de l’espace Archer"><h2>Mon espace Archer</h2><ul className="v2-org-list"><li><Link href="/v2/archer">Accueil de mon espace Archer</Link></li><li><Link href="/v2/archer/identite">Identité</Link></li><li><Link href="/v2/archer/confidentialite">Confidentialité de mon profil</Link></li><li><Link href="/v2/archer/affiliations">Mes affiliations et licences fédérales</Link></li><li><Link href="/v2/archer/materiel">Mon matériel</Link></li><li><Link href="/v2/archer/activites">Activités</Link></li></ul></nav>}
async function Content({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){await connection();await requireCurrentAccount();const query=await searchParams;const supabase=await createClient();const equipment=await listMyArcherEquipment(supabase);
return <section className="v2-auth-card v2-account-card"><ArcherNav/><p className="v2-eyebrow">ESPACE ARCHER · MON COMPTE</p><h1>Mon matériel</h1><section className="v2-org-empty" aria-labelledby="archer-equipment-title">
        <h2 id="archer-equipment-title">Mon équipement</h2>
        <p>Inventaire personnel privé : seuls vous pouvez consulter et gérer ces éléments.</p>
        {equipment.length ? (
          <ul className="v2-org-list">
            {equipment.map((item) => (
              <li className="v2-org-card" key={item.id}>
                <h3>{item.item_type === "bow" ? "Arc" : item.item_type === "arrow_set" ? "Jeu de flèches" : "Accessoire"} — {item.label}</h3>
                <form action={saveArcherEquipmentAction} className="v2-auth-form">
                  <input type="hidden" name="item_type" value={item.item_type} />
                  <input type="hidden" name="item_id" value={item.id} />
                  <label htmlFor={`equipment-label-${item.id}`}>Nom</label>
                  <input id={`equipment-label-${item.id}`} name="label" maxLength={120} defaultValue={item.label} required />
                  <label htmlFor={`equipment-brand-${item.id}`}>Marque</label>
                  <input id={`equipment-brand-${item.id}`} name="brand" maxLength={100} defaultValue={typeof item.details.brand === "string" ? item.details.brand : ""} />
                  <label htmlFor={`equipment-model-${item.id}`}>Modèle</label>
                  <input id={`equipment-model-${item.id}`} name="model" maxLength={100} defaultValue={typeof item.details.model === "string" ? item.details.model : ""} />
                  <label htmlFor={`equipment-notes-${item.id}`}>Notes</label>
                  <textarea id={`equipment-notes-${item.id}`} name="notes" maxLength={2000} rows={2} defaultValue={typeof item.details.notes === "string" ? item.details.notes : ""} />
                  <button type="submit">Enregistrer les modifications</button>
                </form>
                <form action={deleteArcherEquipmentAction}>
                  <input type="hidden" name="item_id" value={item.id} />
                  <button type="submit" aria-label={`Supprimer ${item.label}`}>Supprimer cet équipement</button>
                </form>
              </li>
            ))}
          </ul>
        ) : <p>Aucun équipement enregistré pour le moment.</p>}
        <form action={saveArcherEquipmentAction} className="v2-auth-form">
          <h3>Ajouter un équipement</h3>
          <p>Un seul élément est ajouté à chaque validation. Choisissez son type avant de renseigner ses caractéristiques.</p>
          <label htmlFor="archer-equipment-type">Type d’équipement</label>
          <select id="archer-equipment-type" name="item_type" defaultValue="bow">
            <option value="bow">Arc</option>
            <option value="arrow_set">Jeu de flèches</option>
            <option value="accessory">Accessoire</option>
          </select>
          <label htmlFor="archer-equipment-label">Nom</label>
          <input id="archer-equipment-label" name="label" maxLength={120} required placeholder="Ex. Arc à poulies principal" />
          <label htmlFor="archer-equipment-brand">Marque (facultatif)</label>
          <input id="archer-equipment-brand" name="brand" maxLength={100} />
          <label htmlFor="archer-equipment-model">Modèle (facultatif)</label>
          <input id="archer-equipment-model" name="model" maxLength={100} />
          <label htmlFor="archer-equipment-notes">Caractéristiques et notes (facultatif)</label>
          <textarea id="archer-equipment-notes" name="notes" maxLength={2000} rows={2} />
          <button type="submit">Ajouter cet équipement</button>
        </form>
      </section></section>}
export default function Page({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){return <main className="v2-shell v2-auth-shell"><Suspense fallback={<section className="v2-auth-card">Chargement…</section>}><Content searchParams={searchParams}/></Suspense></main>}