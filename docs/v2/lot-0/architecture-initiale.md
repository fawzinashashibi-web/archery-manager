# Archery Manager V2 — architecture initiale

État : base de travail du Lot 0. Les décisions explicitement validées sont distinguées des choix restant à instruire.

## Décisions validées

- V2 est une application centralisée, en ligne et multi-utilisateur.
- Les données de référence sont conservées dans une base de données côté serveur.
- L'authentification et l'autorisation sont sécurisées et appliquées côté serveur.
- L'application doit fonctionner sur ordinateur, tablette et smartphone.
- Une application web responsive constitue le point de départ ; aucune application native distincte n'est exigée à ce stade.
- IndexedDB peut servir de cache ou de mécanisme local complémentaire, mais ne constitue pas la source de vérité.
- Les quatre espaces d'entrée sont Fédération, Organisation, Archer et Visiteur.
- L'accès public Visiteur ne nécessite pas de compte. Il ne donne pas accès aux profils individuels des archers.

## Principes techniques retenus pour le démarrage

- Conserver V1 comme référence historique et fonctionnelle.
- Développer V2 dans une branche dédiée et dans un périmètre de code isolé.
- Séparer l'interface, la logique métier, l'accès aux données et les règles d'autorisation.
- Concevoir les relations entre comptes, organisations, fédérations et archers comme des relations explicites, datées et vérifiables.
- Ne jamais faire reposer la sécurité sur le seul masquage d'éléments d'interface.
- Prévoir un journal d'audit pour les opérations sensibles et les changements de droits.
- Prévoir un stockage de médias séparé de la base relationnelle, avec des règles d'accès contrôlées.

## Choix non arrêtés

Aucun fournisseur n'est encore sélectionné pour :
- la base de données et son hébergement ;
- le service d'authentification ;
- le stockage des photos et documents ;
- l'hébergement de l'application et des traitements serveur ;
- les sauvegardes, la restauration et la supervision.

Ces choix seront comparés avant d'implémenter les intégrations dépendantes. Les critères incluront notamment la localisation des données dans l'UE, le RGPD, la sécurité, les sauvegardes, les coûts, la maintenabilité et la réversibilité.

## Organisation du code

La première route de présentation V2 est ajoutée sous `/v2` dans l'application existante. Cela permet de présenter et corriger progressivement l'expérience V2 sans remplacer les écrans V1. La page est une maquette responsive ; elle ne simule ni connexion, ni création de compte, ni accès aux données réelles.

## Prochaines étapes du Lot 0

1. Finaliser l'audit des modèles, services, règles métier et migrations V1 utiles à V2.
2. Comparer les architectures PostgreSQL managé et PostgreSQL administré, avec les services d'authentification et de stockage associés.
3. Définir les frontières de sécurité multi-tenant et les rôles/permissions.
4. Valider le socle technique avant d'implémenter les comptes et les données persistantes du Lot 1.
