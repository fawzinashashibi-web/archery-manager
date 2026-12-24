# Suivi de développement — Archery Manager V2

Dernière mise à jour : 24 décembre 2026

## V2-Lot 0 — Préparation et audit

- [x] Confirmer la branche V1 de référence : `feature/v1-lot4-hardening`.
- [x] Créer une branche de développement V2 distincte : `feature/v2-lot0-foundation`.
- [x] Restaurer et vérifier l'arborescence V1 complète dans la branche V2.
- [x] Poser les décisions d'architecture déjà validées.
- [x] Créer un premier aperçu responsive du portail V2.
- [x] Examiner les principaux modèles et services V1 : activités, parcours, feuilles de marque, archers, organisations, fédérations, adhésions, licences, médias et persistance.
- [x] Comparer les options d'infrastructure pour la base, l'authentification et le stockage.
- [x] Valider Supabase comme socle technique de développement.
- [x] Valider la région West EU (Paris), `eu-west-3`.
- [x] Documenter les réserves de sécurité, résidence des données et sauvegardes.
- [ ] Terminer l'audit détaillé des modèles et règles métier V1 à reprendre.
- [ ] Concevoir le modèle conceptuel relationnel V2.
- [ ] Concevoir la matrice des droits par type de compte, rôle et relation.
- [ ] Définir les règles de conservation, d'archivage et de suppression.
- [ ] Préparer les premières migrations SQL et politiques RLS.
- [ ] Installer et configurer l'intégration Supabase dans Next.js après création du projet distant.
- [ ] Valider les tests d'isolation entre comptes avant toute donnée réelle.

## Décisions techniques consignées

Voir [Décision technique — Supabase](./decision-technique-supabase.md).

Aucun projet Supabase distant n'est encore créé. Aucune clé ou aucun secret n'est stocké dans Git. L'offre gratuite est réservée au développement avec données fictives ; elle n'est pas approuvée pour la production.

## Aperçu du portail

Route : `/v2`

État : **Aperçu de conception**.

L'interface présente les quatre espaces Fédération, Organisation, Archer et Visiteur. Les parcours de création de compte, connexion, gestion et consultation authentifiée ne sont pas encore implémentés.
