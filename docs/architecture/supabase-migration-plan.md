# Archery Manager — migration Supabase

## Décision d’architecture

- Supabase PostgreSQL est la source de vérité partagée entre appareils.
- Supabase Auth fournit les identités de connexion.
- Les accès aux données sont contrôlés par PostgreSQL Row Level Security (RLS).
- IndexedDB reste intacte pendant la transition et sert de source locale à migrer ; aucune base locale ni clé localStorage ne doit être effacée automatiquement.
- Les secrets Supabase ne sont jamais committés. Le navigateur utilise uniquement l’URL du projet et une clé publishable via variables d’environnement.

## État initial

La V1 actuelle utilise IndexedDB (`archery-manager-local`, schéma version 7) et des migrations depuis plusieurs clés localStorage. Les dépôts métiers sont typés, mais ils accèdent directement à IndexedDB. Les appareils et navigateurs ont donc des bases indépendantes.

La connexion à Supabase ne suffit pas à synchroniser ces dépôts : il faut migrer les opérations de lecture/écriture et établir l’identité et les autorisations avant d’exposer les données.

## Principes obligatoires

1. Ne pas exposer de table métier avec des droits publics ou anonymes.
2. Activer RLS sur chaque table exposée par la Data API.
3. Ne pas utiliser la clé `service_role` dans le navigateur, dans le dépôt Git ou dans une variable `NEXT_PUBLIC_*`.
4. Chaque donnée privée doit avoir un propriétaire ou une règle d’accès explicite.
5. Les données d’organisation doivent être cloisonnées par organisation et rôle applicatif.
6. Les entraînements et résultats personnels restent privés à l’archer ; les responsables d’organisation ne peuvent pas les consulter.
7. Les données de compétition sont accessibles uniquement aux acteurs autorisés par les règles métier.
8. Toute migration doit être idempotente, contrôlée et vérifiable avant bascule.
9. Aucun basculement automatique en écriture double sans stratégie de résolution des conflits.
10. Les migrations SQL sont versionnées dans `supabase/migrations` et déployées volontairement, pas automatiquement sur chaque push GitHub.

## Étapes de réalisation

### Lot 6.0 — socle et inventaire (en cours)
- Conserver cette décision d’architecture dans le dépôt.
- Inventorier les magasins IndexedDB, les modèles métier et leurs relations.
- Définir les identités, propriétaires, rôles et règles RLS avant création des tables.
- Préparer les migrations SQL versionnées sans toucher aux données de production.

### Lot 6.1 — authentification et identité
- Ajouter la connexion Supabase Auth.
- Associer une identité Auth à un profil personnel Archery Manager.
- Prévoir les rôles/espaces multiples d’un même compte conformément aux décisions V2.
- Tester les sessions sur PC et iPhone.

### Lot 6.2 — schéma métier et RLS
- Créer les tables PostgreSQL avec clés, contraintes, index et relations.
- Ajouter des politiques RLS explicites et des tests d’accès positifs/négatifs.
- Ne pas rendre les tables métier accessibles aux utilisateurs anonymes.

### Lot 6.3 — synchronisation progressive
- Migrer d’abord les données de référence et l’annuaire (personnes, profils, organisations, affiliations, licences).
- Migrer ensuite activités, parcours, feuilles de marque et équipement.
- Garder IndexedDB comme copie locale de secours jusqu’à validation complète.
- Utiliser des identifiants stables et des opérations idempotentes ; définir la résolution des modifications concurrentes.

### Lot 6.4 — reprise des données locales
- Fournir un export/sauvegarde préalable.
- Prévisualiser le nombre d’enregistrements et les anomalies avant import.
- Importer avec détection des doublons et rapport de résultat.
- Ne jamais écraser silencieusement des données serveur ou locales.

### Lot 6.5 — bascule et validation
- Vérifier les scénarios PC → iPhone et iPhone → PC.
- Vérifier les droits entre deux comptes distincts.
- Vérifier l’absence d’accès anonyme aux données privées.
- Ne désactiver le stockage local qu’après validation explicite.

## Hors périmètre du premier socle

- Mode hors connexion avec synchronisation différée.
- Déploiement automatique des migrations SQL à chaque push GitHub.
- Import automatique de toutes les données locales sans prévisualisation.
