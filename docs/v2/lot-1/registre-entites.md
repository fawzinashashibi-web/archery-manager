# Lot 1 — Registres initiaux des entités

**État :** implémentation technique initiale enregistrée ; les workflows métier complets restent à construire.  
**Migration :** `20261225000300_v2_entity_registry_foundation.sql`

## Périmètre livré

Les tables `organizations` et `federations` constituent les registres privés des entités. Elles comportent un identifiant UUID, un nom d'affichage, une dénomination légale facultative, le compte personnel à l'origine de la création et les horodatages.

La création passe par deux fonctions RPC sécurisées du schéma privé :

- `app_private.create_organization(display_name, legal_name)`
- `app_private.create_federation(display_name, legal_name)`

Chaque fonction :
1. exige une session authentifiée ;
2. vérifie que le compte personnel existe et que son état est `active` ;
3. crée l'entité avec l'identité issue de `auth.uid()`, jamais avec un identifiant fourni par le navigateur ;
4. écrit un événement dans `audit_events` ;
5. retourne l'identifiant de la nouvelle entité.

Les tables n'accordent aucun privilège direct à `anon` ou `authenticated`. RLS est activé et forcé. L'accès direct est réservé au rôle serveur de confiance.

## Frontière fonctionnelle volontaire

Le compte créateur est conservé comme information de provenance. Il ne devient pas automatiquement Président par le seul fait de cette colonne. La désignation du premier responsable, l'activation effective de l'entité, les adhésions, les rôles applicatifs, les suppléances, les délégations, les affiliations fédérales et les droits de consultation/gestion seront implémentés dans les migrations suivantes, ensemble cohérent avec les contraintes de gouvernance validées.

Aucune visibilité publique n'est créée. Aucune donnée d'adhérent, licence ou paiement n'est encore stockée par ces registres.

## Tests associés

Le test pgTAP vérifie notamment :
- RLS activé et forcé sur les deux registres ;
- absence de politiques d'accès direct ;
- absence de privilèges de table pour les rôles navigateur ;
- privilèges explicites du rôle serveur ;
- exposition des RPC à l'utilisateur authentifié seulement ;
- impossibilité pour un utilisateur authentifié d'écrire directement dans le journal d'audit.

Les tests doivent être exécutés par le workflow GitHub Actions avant de considérer cette migration validée.

## API boundary hardening

La migration 0004 ajoute les deux fonctions publiques `public.create_organization` et `public.create_federation`, seules entrées RPC exposées à PostgREST. Elles appellent les implémentations du schéma non exposé `app_private` et conservent le contrôle de l'identité via `auth.uid()`.

La migration 0005 retire les droits d'exécution des rôles API sur les fonctions internes et retire l'usage du schéma privé aux comptes authentifiés. Seuls les wrappers publics sont exécutables par `authenticated`. Les tests pgTAP vérifient explicitement cette séparation.
