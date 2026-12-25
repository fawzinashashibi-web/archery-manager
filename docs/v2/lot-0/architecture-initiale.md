# Archery Manager V2 — architecture initiale

État : base de travail du Lot 0. Les décisions explicitement validées sont distinguées des choix restant à instruire.

## Décisions validées

- V2 est une application centralisée, en ligne et multi-utilisateur.
- Les données de référence sont conservées dans une base de données côté serveur.
- L'authentification et l'autorisation sont sécurisées et appliquées côté serveur et dans la base.
- L'application doit fonctionner sur ordinateur, tablette et smartphone.
- Une application web responsive constitue le point de départ ; aucune application native distincte n'est exigée à ce stade.
- IndexedDB peut servir de cache ou de mécanisme local complémentaire, mais ne constitue pas la source de vérité.
- Les quatre espaces d'entrée sont Fédération, Organisation, Archer et Visiteur.
- L'accès public Visiteur ne nécessite pas de compte. Il ne donne pas accès aux profils individuels des archers.
- Supabase est retenu comme socle de développement : PostgreSQL, Supabase Auth et Supabase Storage.
- La région retenue est Paris, région AWS `eu-west-3` (West EU).
- L'offre gratuite est réservée au développement avec données fictives ; elle n'est pas validée pour la production.

## Principes techniques retenus pour le démarrage

- Conserver V1 comme référence historique et fonctionnelle.
- Développer V2 dans une branche dédiée et dans un périmètre de code isolé.
- Séparer l'interface, la logique métier, l'accès aux données et les règles d'autorisation.
- Concevoir les relations entre comptes, organisations, fédérations et archers comme des relations explicites, datées et vérifiables.
- Ne jamais faire reposer la sécurité sur le seul masquage d'éléments d'interface.
- Prévoir un journal d'audit pour les opérations sensibles et les changements de droits.
- Prévoir un stockage de médias séparé de la base relationnelle, avec des règles d'accès contrôlées.
- Pour Next.js 16 App Router, l'intégration SSR de référence est `@supabase/ssr`, avec un client navigateur, un client serveur et un `proxy.ts` à la racine.
- Les clés secrètes et la clé service-role restent exclusivement côté serveur ; les tables exposées et les objets Storage doivent appliquer des politiques d'accès explicites.
- Ne pas installer ni configurer les clients Supabase tant que le schéma initial, le projet distant et les variables d'environnement ne sont pas prêts.
- Prévoir une recherche transversale commune aux quatre espaces, avec résultats strictement filtrés par le périmètre public ou les autorisations du compte. Son cadrage est consigné dans [Recherche transversale](./recherche-transversale.md) ; son implémentation est planifiée dans une version fonctionnelle ultérieure et ne conditionne pas les migrations de fondation actuelles.

## Choix restant à instruire

- Hébergement de l'application Next.js et des traitements serveur.
- Sauvegardes, restauration, supervision et procédures d'incident en production.
- Résidence des données et sous-traitants de chaque service annexe ; la région Paris ne garantit pas à elle seule que tous les traitements restent dans cette région.
- Politique de conservation, d'archivage et de suppression.
- Modèle final des comptes, identités et rôles multi-espaces.
- Modèle relationnel détaillé et matrice des droits RLS.

## Organisation du code

La première route de présentation V2 est ajoutée sous `/v2` dans l'application existante. Cela permet de présenter et corriger progressivement l'expérience V2 sans remplacer les écrans V1. La page est une maquette responsive ; elle ne simule ni connexion, ni création de compte, ni accès aux données réelles.

## Prochaines étapes du Lot 0

1. Finaliser l'audit des modèles, services, règles métier et migrations V1 utiles à V2.
2. Valider le modèle conceptuel relationnel V2.
3. Définir les frontières de sécurité multi-tenant, la matrice des rôles et les règles de conservation.
4. Préparer les migrations SQL et politiques RLS, puis les tester sur des comptes fictifs.
5. Installer l'intégration Supabase dans Next.js et valider le cycle de session avant le Lot 1.
