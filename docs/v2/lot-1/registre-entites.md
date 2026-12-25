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


## Registre des adhésions aux Organisations

La migration 0006 ajoute deux structures privées :

- `organization_memberships` conserve les périodes d'adhésion confirmées d'un compte personnel à une Organisation, avec dates d'effet et état actif/terminé ;
- `organization_membership_events` conserve l'historique métier append-only des admissions enregistrées, renouvellements, démissions déclarées, fins d'adhésion et corrections.

Une contrainte unique partielle empêche deux périodes d'adhésion actives simultanées pour le même compte dans la même Organisation. Une nouvelle période peut être enregistrée après la clôture de la précédente. L'historique des événements ne peut être ni modifié ni supprimé par les privilèges SQL ordinaires.

Cette migration ne crée volontairement aucun formulaire de candidature ni RPC accessible au navigateur. Elle ne permet pas de déduire qu'un Secrétaire a le pouvoir de décider une admission : la décision collégiale préalable et sa preuve doivent être vérifiées dans le workflow métier à venir. L'acteur qui enregistre administrativement un événement est distinct de la source de décision déclarée. Les accès restent réservés au serveur de confiance jusqu'à la mise en place des autorisations métier et des politiques RLS adaptées.

Le test pgTAP associé contrôle RLS, les privilèges, l'unicité d'une adhésion active et la protection de l'historique.


## Registre des décisions collégiales d'adhésion

La migration 0007 ajoute `organization_membership_decisions`, un registre privé et append-only des décisions du corps collégial compétent concernant une première admission ou un renouvellement. Chaque entrée identifie l'Organisation, le compte concerné, la nature et le résultat de la décision, sa date, le corps compétent, le compte qui l'a transcrite et une référence restreinte vers la source faisant autorité.

La personne qui enregistre la décision n'est pas assimilée à l'organe qui l'a prise. Le champ `recorded_by_account_id` ne confère donc aucun pouvoir de décision. Le registre ne stocke pas le procès-verbal complet ni de données personnelles superflues.

Ce registre prépare le contrôle métier : une première adhésion ne pourra être administrativement enregistrée qu'après vérification d'une décision préalable d'admission favorable. Pour les renouvellements, l'absence de décision contraire ne doit pas être interprétée comme une nouvelle décision négative ; le workflow appliquera la règle de renouvellement validée. La démission reste un événement distinct, fondé sur la déclaration de l'adhérent, et ne dépend pas d'une autorisation présidentielle.

Aucune interface ni RPC utilisateur n'est encore exposée. Les vérifications d'autorité, la concordance entre décision et période d'adhésion, ainsi que l'administration par le Secrétaire seront ajoutées dans le service métier avec les contrôles d'accès correspondants.

Le test pgTAP vérifie le cloisonnement, l'append-only, les privilèges du serveur et les contraintes de typologie des décisions.
