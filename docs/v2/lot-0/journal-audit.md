# Archery Manager V2 — Journal d'audit technique

État : socle technique initial implémenté dans la branche `feature/v2-lot0-foundation`.

## Objectif

Le journal d'audit doit permettre de reconstituer les opérations sensibles : changements de droits, adhésions et affiliations, gouvernance, délégations, opérations financières, validations et corrections de résultats, accès aux informations sensibles et interventions centrales Archery Manager.

Il complète l'historique métier propre à chaque domaine. Il ne remplace ni les historiques fonctionnels détaillés ni les pièces justificatives qui doivent être conservées dans leurs espaces dédiés.

## Socle SQL livré

La migration `20261225000200_v2_audit_foundation.sql` crée `public.audit_events` avec :

- un identifiant technique séquentiel ;
- la date/heure de l'événement ;
- l'acteur personnel, lorsque l'événement est imputable à un compte ;
- une action et un type de ressource sous forme de codes techniques ;
- l'identifiant de la ressource concernée, lorsqu'il existe ;
- le résultat de l'opération : succès, refus ou échec ;
- un identifiant de corrélation de requête ;
- des métadonnées JSON limitées à 8 Kio.

Les événements sont append-only. Des triggers refusent toute modification, suppression ou troncature. RLS est activé et forcé. Aucun privilège de lecture ou d'écriture directe n'est accordé aux rôles applicatifs, y compris au rôle serveur pour l'accès direct à la table.

## Point d'entrée d'écriture

Les opérations serveur de confiance écrivent par la fonction :

`app_private.write_audit_event(actor, action, resource_type, resource_id, outcome, metadata, request_id)`

L'exécution est accordée uniquement à `service_role`. La fonction est `SECURITY DEFINER`, utilise un `search_path` vide et effectue une insertion contrôlée. La clé `service_role` ne doit jamais être exposée au navigateur.

La fonction ne constitue pas à elle seule une autorisation métier : chaque opération appelante doit vérifier l'identité, l'entité, le rôle, la permission, le périmètre et l'état de la ressource avant d'écrire l'événement.

## Règles de contenu

Ne jamais enregistrer dans `metadata` :

- mot de passe, jeton, clé API, cookie ou secret ;
- contenu médical ou contact d'urgence ;
- copie intégrale d'un dossier, d'un message, d'un document ou d'une fiche de marque ;
- donnée personnelle non nécessaire à la preuve de l'opération.

Les métadonnées doivent rester petites, structurées et limitées aux identifiants techniques, codes de motif, transitions d'état et informations de corrélation strictement nécessaires.

## Accès et conservation

La migration initiale n'accorde pas de lecture du journal à l'application, aux gestionnaires d'entités ou aux utilisateurs. Les profils d'accès à l'audit, les procédures d'enquête et les durées de conservation restent à définir avant leur mise en service. Les durées ne sont pas fixées par cette migration.

L'effacement d'un compte Auth conserve l'événement historique en mettant `actor_user_id` à NULL via la contrainte de référence ; les autres données de l'événement restent disponibles selon la politique de conservation qui sera arrêtée. Ce comportement technique ne vaut pas décision de conservation RGPD : celle-ci reste à documenter.

## Tests

Le test pgTAP `20261225000200_audit_foundation.test.sql` vérifie la présence de RLS forcé, l'absence de politiques client, l'absence de privilèges directs, l'accès restreint à la fonction d'écriture et la présence des protections contre les mutations.

Ces tests sont écrits mais leur exécution sur Supabase local reste à faire. Ils ne remplacent pas les tests d'intégration de bout en bout avec de vrais contextes JWT, des comptes fictifs et des appels serveur.
