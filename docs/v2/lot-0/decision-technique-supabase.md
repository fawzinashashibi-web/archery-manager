# Lot 0 — Décision technique : Supabase

Date : 24 décembre 2026  
Branche : `feature/v2-lot0-foundation`

## Décisions validées

- Fournisseur de référence pour le développement V2 : Supabase.
- Base relationnelle : PostgreSQL managé par Supabase.
- Authentification : Supabase Auth.
- Stockage des photos et documents : Supabase Storage, avec politiques d'accès privées par défaut.
- Région du projet : West EU (Paris), identifiant AWS `eu-west-3`.
- Offre utilisée pendant le développement : Free, avec données fictives uniquement.
- L'application reste une application web Next.js responsive pour ordinateurs, tablettes et smartphones.
- IndexedDB peut subsister comme cache ou mécanisme hors-ligne éventuel, mais ne constitue plus la source de vérité multi-utilisateur.

## Réserves importantes

- La région d'un projet Supabase ne peut pas être modifiée directement. Un changement impose la création d'un autre projet et une migration.
- Le choix de Paris localise les données principales du projet (base, Auth, Storage et sauvegardes associées), mais ne signifie pas que tout traitement technique ou transfert de service reste nécessairement dans cette région. La résidence des données ne constitue pas, à elle seule, une certification de conformité RGPD.
- L'offre Free ne fournit pas de sauvegardes quotidiennes automatiques. Les sauvegardes/exportations manuelles seront nécessaires pendant le développement.
- Aucune donnée personnelle réelle, donnée médicale, licence réelle ou document confidentiel ne doit être utilisé dans le projet de développement gratuit.
- Le passage en production nécessitera une offre et une politique de sauvegarde/restauration adaptées, une analyse RGPD, la définition des durées de conservation et une revue de sécurité.

## Intégration Next.js

L'intégration de référence utilise `@supabase/supabase-js` et `@supabase/ssr` :
- client navigateur pour les composants client ;
- client serveur pour les Server Components, Server Actions et Route Handlers ;
- sessions dans des cookies ;
- `proxy.ts` à la racine du projet Next.js 16 pour le renouvellement des sessions.

Les jetons et clés secrètes ne doivent jamais être exposés au navigateur. La clé publishable peut être utilisée côté client avec des politiques RLS correctement configurées. La clé secrète/service-role reste exclusivement côté serveur et ne doit jamais contourner les contrôles métier.

### Fondation SSR intégrée

Les dépendances `@supabase/ssr` et `@supabase/supabase-js` sont verrouillées dans `package-lock.json`. Les modules `lib/supabase/client.ts`, `lib/supabase/server.ts` et `lib/supabase/proxy.ts` fournissent respectivement le client navigateur, le client serveur à cookies et le rafraîchissement de session. Le `proxy.ts` racine de Next.js 16 délègue à ce dernier et appelle `auth.getClaims()` pour valider/rafraîchir les claims de session. Les clients serveur ne s'appuient pas sur `getSession()` comme preuve d'identité.

Les variables publiques attendues sont `NEXT_PUBLIC_SUPABASE_URL` et `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (modèle dans `.env.example`). En leur absence, le proxy laisse passer la requête sans tenter d'authentification ; les fabriques de clients signalent explicitement une configuration manquante lorsqu'elles sont utilisées. Aucun projet distant, identifiant de projet ou secret n'est fourni ni enregistré par cette intégration. L'autorisation des ressources reste à implémenter dans les RPC et politiques RLS ; la présence d'une session ne confère aucun droit métier.

## Principes de sécurité obligatoires

1. Activer et tester RLS sur toutes les tables accessibles via l'API.
2. Refuser l'accès par défaut ; accorder uniquement les droits explicitement prévus.
3. Vérifier les autorisations côté serveur et dans PostgreSQL, pas seulement dans l'interface.
4. Cloisonner les données par compte, organisation, fédération, affiliation et rôle.
5. Les fichiers Storage doivent être privés par défaut et soumis à des politiques d'accès équivalentes.
6. Les données médicales d'urgence seront isolées et accessibles uniquement aux personnes autorisées qui en ont besoin pour la sécurité.
7. Les actions sensibles (changement d'identité, affiliation, licence, validation/correction de résultats, accès aux données sensibles) devront être historisées.
8. Ne jamais utiliser un identifiant fourni par le navigateur comme preuve d'autorisation.
9. Ne pas mettre en cache publiquement des réponses contenant des données personnelles ou dépendantes de l'utilisateur.

## Conséquences de l'audit V1

La V1 possède déjà des modèles métier et des services pour les activités, parcours, feuilles de marque, archers, organisations, fédérations, adhésions, licences, règlements et médias. La persistance principale de ces services repose toutefois sur IndexedDB.

La V2 ne doit pas simplement synchroniser toute la base IndexedDB vers PostgreSQL. Il faut :
- concevoir un schéma relationnel serveur explicite ;
- ajouter les identifiants de comptes et les relations de propriété/gestion ;
- séparer les données d'identité, les profils métier et les appartenances ;
- définir les contraintes d'intégrité et les politiques RLS ;
- conserver les instantanés historiques des règlements et configurations utilisés pour les feuilles ;
- migrer les règles métier validées progressivement, avec tests.

Les fixtures et requêtes de démonstration de la V1 ne doivent pas être considérées comme des données multi-utilisateurs ni comme une couche d'autorisation.

## Prochaine étape du Lot 0

Produire le modèle conceptuel des données V2 et la matrice d'accès par type de compte et relation (Archer, Organisation, Fédération, Visiteur, gestionnaire Archery Manager), avant de créer les tables SQL et les politiques RLS.

Aucun projet Supabase distant n'est créé à ce stade ; aucune clé ni aucun secret n'est stocké dans Git.
