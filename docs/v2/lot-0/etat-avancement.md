# Suivi de développement — Archery Manager V2

Dernière mise à jour : 24 décembre 2026

## V2-Lot 0 — Préparation et audit

- [x] Confirmer la branche V1 de référence : `feature/v1-lot4-hardening`.
- [x] Créer une branche de développement V2 distincte : `feature/v2-lot0-foundation`.
- [x] Restaurer et vérifier l'arborescence V1 complète dans la branche V2.
- [x] Poser les décisions d'architecture déjà validées.
- [x] Créer un premier aperçu responsive du portail V2.
- [x] Examiner les principaux domaines V1 : activités, parcours, feuilles de marque, archers, organisations, fédérations, adhésions, licences, médias et persistance IndexedDB.
- [x] Comparer les options d'infrastructure pour la base, l'authentification et le stockage.
- [x] Valider Supabase comme socle technique de développement.
- [x] Valider la région Paris, AWS `eu-west-3` (West EU).
- [x] Documenter les réserves de sécurité, résidence des données et sauvegardes.
- [x] Vérifier l'intégration recommandée Supabase SSR pour Next.js 16 : `@supabase/ssr`, clients navigateur/serveur et `proxy.ts`.
- [x] Produire une première proposition de modèle conceptuel relationnel V2.
- [ ] Terminer l'audit détaillé des modèles et règles métier V1 à reprendre (audit ciblé initial documenté).
- [x] Valider le compte personnel unique avec cumul de rôles et d'espaces.
- [x] Valider les comptes nominatifs individuels pour tous les responsables ; aucun compte partagé Organisation/Fédération.
- [x] Valider la nomination automatique du créateur comme premier responsable principal à la création effective de l'entité, les invitations et le transfert de fonction.
- [x] Valider la présence permanente d'un responsable principal actif et une procédure exceptionnelle de récupération administrée par Archery Manager.
- [x] Produire une matrice initiale des accès (proposition à valider).
- [x] Valider l'accès aux espaces Organisation/Fédération par sélection nominative d'adhérents actifs et invitation acceptée avec compte personnel.
- [x] Valider un minimum permanent de quatre gestionnaires actifs par entité : Président, Secrétaire, Trésorier et Responsable informatique.
- [x] Valider le pouvoir exclusif du Président de révoquer l'accès d'un autre gestionnaire, avec motif obligatoire et journalisation ; aucun gestionnaire ne peut révoquer le Président.
- [x] Prévoir le blocage d'une révocation volontaire par le Président qui ferait passer sous le seuil de quatre gestionnaires actifs, jusqu'à l'activation d'un remplaçant.
- [x] Valider la révocation automatique de l'accès lorsqu'un gestionnaire perd sa qualité d'adhérent, avec état « Gouvernance à régulariser », alertes et blocage des opérations sensibles de gouvernance.
- [x] Valider le processus différencié de création : Organisation en brouillon avec responsable provisoire puis vérification ; Fédération en brouillon mais activation et droits fédéraux après vérification préalable.
- [x] Valider les droits fonctionnels et administratifs par défaut du Président dans son entité et la délégation explicite, non hiérarchique, des permissions aux autres gestionnaires et collaborateurs.
- [ ] Traiter les justificatifs, contrôles administratifs, délais et voies de réexamen des entités dans une version ultérieure (hors périmètre technique/fonctionnel actuel).
- [x] Valider l'architecture des autorisations à trois niveaux : rôle, permission et périmètre.
- [ ] Construire et valider le catalogue détaillé des permissions et profils de mission par domaine fonctionnel.
- [x] Valider l'exclusivité des opérations financières au Président et au Trésorier de chaque Organisation et Fédération ; aucune délégation financière à un autre gestionnaire ou collaborateur.
- [x] Valider que le Trésorier dispose exclusivement de l'accès au domaine financier de son entité, tandis que le Président conserve tous les droits, y compris financiers ; périmètre financier étendu à toutes les recettes et dépenses.
- [x] Établir une première proposition de catalogue des permissions pour l'espace Organisation (adhérents, cotisations, licences, activités, feuilles, compétitions, contenus, documents, paramètres, accès, exports).
- [ ] Valider la matrice des droits par type de compte, rôle, relation et état de ressource.
- [ ] Définir les règles de conservation, d'archivage et de suppression.
- [ ] Valider le modèle conceptuel relationnel V2.
- [ ] Préparer les premières migrations SQL et politiques RLS après validation du modèle.
- [ ] Créer le projet Supabase distant et configurer l'intégration Next.js.
- [ ] Valider les tests d'isolation entre comptes avant toute donnée réelle.

## Décisions techniques consignées

- Voir [Décision technique — Supabase](./decision-technique-supabase.md).
- Voir [Modèle conceptuel des données V2](./modele-conceptuel-donnees-v2.md) — proposition non validée, intégrant le compte unique et nominatif multi-espaces.
- Voir [Matrice initiale des accès](./matrice-initiale-des-acces.md) — proposition conservatrice intégrant les règles de gouvernance et le cadre de permissions à trois niveaux ; matrice détaillée encore à construire.
- Voir [Gouvernance des responsables](./gouvernance-responsables-entites.md) — continuité, récupération, accès par adhérents désignés, perte de qualité d'adhérent et droits par défaut du Président validés. Les modalités administratives de vérification sont reportées à une version ultérieure.
- Voir [Audit du modèle V1 vers V2](./audit-modele-v1-vers-v2.md) — constats et écarts structurants.

Aucun projet Supabase distant n'est encore créé. Aucune clé ou aucun secret n'est stocké dans Git. L'offre gratuite est réservée au développement avec données fictives ; elle n'est pas approuvée pour la production.

## Aperçu du portail

Route : `/v2`

État : **Aperçu de conception**.

L'interface présente les quatre espaces Fédération, Organisation, Archer et Visiteur. Les parcours de création de compte, connexion, gestion et consultation authentifiée ne sont pas encore implémentés.

- [x] Valider un minimum de quatre gestionnaires actifs par entité : Président, Secrétaire, Trésorier et Responsable informatique.
- [x] Valider les périmètres distincts des quatre fonctions : Président tous droits ; Secrétaire consultation générale, consultation financière en lecture seule et aucune révocation d'adhérent, administration applicative uniquement sur autorisation du Président ; Trésorier opérations financières complètes ; Responsable informatique administration applicative sans droits métier.
- [x] Valider que seul le Président attribue, modifie ou retire par défaut les droits et autorisations des gestionnaires.

- [x] Valider le périmètre complet du Responsable informatique : responsabilité de tous les aspects techniques de l'application dans son entité, y compris administration technique des accès après autorisation métier, configuration, exploitation, incidents, intégrations, opérations techniques et assistance ; sans droits métier, financiers ou de gouvernance.
