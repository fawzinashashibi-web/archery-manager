# Suivi de développement — Archery Manager V2

Dernière mise à jour : 26 décembre 2026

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
  - [x] Vérifier les champs et relations des modèles Person, ArcherProfile, Organization, Federation, Membership, License, Activity, ActivityParticipant, ScoreSheet et OfficialScore ; consigner les écarts structurants dans l'audit.
  - [ ] Examiner les services de workflow, les transitions détaillées de litiges/corrections, les archives/suppressions de comptes et les règles de conservation.
- [x] Valider le compte personnel unique avec cumul de rôles et d'espaces.
- [x] Valider les comptes nominatifs individuels pour tous les responsables ; aucun compte partagé Organisation/Fédération.
- [x] Valider la nomination automatique du créateur comme premier responsable principal à la création effective de l'entité, les invitations et le transfert de fonction.
- [x] Valider la présence permanente d'un responsable principal actif et une procédure exceptionnelle de récupération administrée par Archery Manager.
- [x] Produire une matrice initiale des accès (proposition à valider).
- [x] Valider l'accès aux espaces Organisation/Fédération par sélection nominative d'adhérents actifs et invitation acceptée avec compte personnel.
- [x] Valider la couverture des quatre fonctions obligatoires par au moins deux personnes distinctes : Président unique ; Trésorier et Responsable informatique chacun distincts du Président, cumul entre eux autorisé ; Secrétaire cumulable avec la présidence ou une autre fonction.
- [x] Valider le pouvoir exclusif du Président de révoquer l'accès d'un autre gestionnaire, avec motif obligatoire et journalisation ; aucun gestionnaire ne peut révoquer le Président.
- [x] Prévoir le blocage d'une révocation volontaire par le Président qui ferait passer sous le seuil minimal de deux personnes distinctes, jusqu'à l'activation d'un remplaçant.
- [x] Valider la révocation automatique de l'accès lorsqu'un gestionnaire perd sa qualité d'adhérent, avec état « Gouvernance à régulariser », alertes et blocage des opérations sensibles de gouvernance.
- [x] Valider le processus différencié de création : Organisation en brouillon avec responsable provisoire puis vérification ; Fédération en brouillon mais activation et droits fédéraux après vérification préalable.
- [x] Valider les droits fonctionnels et administratifs par défaut du Président dans son entité et la délégation explicite, non hiérarchique, des permissions aux autres gestionnaires et collaborateurs.
- [ ] Traiter les justificatifs, contrôles administratifs, délais et voies de réexamen des entités dans une version ultérieure (hors périmètre technique/fonctionnel actuel).
- [x] Valider l'architecture des autorisations à trois niveaux : rôle, permission et périmètre.
- [x] Valider le vocabulaire commun des six opérations : consulter, créer, modifier, valider, publier et administrer, avec séparation entre administration technique, administration des accès et droits métier.
- [ ] Décliner ce vocabulaire en permissions atomiques par domaine, rôle, relation et état de ressource.
  - [x] Étendre la gestion des adhésions au Vice-président uniquement pendant une délégation présidentielle active ; protection explicite de l'adhésion du Président et traçabilité distincte de l'autorité déléguée.
  - [x] Autoriser le Secrétaire et son adjoint explicitement activé à consulter la liste des membres, sans droit de révocation ; le Président et le Vice-président délégué conservent seuls le pouvoir de mettre fin à une adhésion (migrations 039–041, tests pgTAP dédiés ajoutés ; validation CI en cours).
  - [x] Autoriser le Secrétaire et son adjoint explicitement activé à consulter le registre des responsabilités applicatives, sans pouvoir de nomination, modification ou révocation ; les écritures restent réservées au Président et au Vice-président délégué (migration 043 et test pgTAP dédiés ajoutés ; validation CI en cours).
  - [x] Ajouter les prédicats serveur de permissions financières et techniques : Président/Vice-président délégué complets ; Trésorier complet ; adjoint Trésorier activé en consultation/gestion sans encaissement ni paiement ; Secrétaire et adjoint activé en consultation financière seule ; Responsable informatique en consultation/exploitation/configuration sans administration autonome des accès (migration 046, test pgTAP).
  - [x] Ajouter l'autorisation explicite, limitée à une Organisation, révocable et auditée par le Président ou le Vice-président délégué pour permettre au Responsable informatique courant d'administrer les accès de cette seule entité (migration 047, test pgTAP).
  - [x] Terminer les opérations concrètes de création, suspension, rétablissement et retrait d'un accès d'entité, séparées de l'adhésion et du compte personnel (RPC, service, actions serveur, interface et journal append-only).
  - [x] Migration 011 : registre d'accès par Organisation, historique append-only, motif obligatoire, contrôle d'autorisation du Président/Vice-président délégué ou du Responsable informatique expressément autorisé.
  - [x] RPC de liste limitée aux personnes ayant le droit d'administrer les accès et RPC de transition d'état ; un accès révoqué reste historisé et une nouvelle attribution crée un nouvel enregistrement.
  - [x] Prédicat serveur d'accès effectif reliant l'accès, l'adhésion active et le compte personnel actif ; il ne modifie aucun statut d'adhésion ni de compte personnel.
  - [x] Service TypeScript, cinq tests unitaires, actions serveur et première interface « Accès à l'espace Organisation » ; navigation ajoutée aux rôles concernés.
- [x] Migration 014 : attribution initiale automatique de l'accès à chaque adhésion active, reprise des adhésions existantes et conservation des suspensions/révocations déjà enregistrées.
- [x] Migration 015 : raccordement des opérations d'adhésion, décisions, demandes et responsabilités aux contrôles d'accès effectif.
- [x] Migration 016 : sélection de l'espace Organisation par tout membre disposant d'une adhésion et d'un accès actifs, même sans responsabilité applicative.
- [x] Migration 017 : protection des listes et opérations de fin d'adhésion par l'accès effectif, en préservant les droits du Président, du Vice-président délégué et la consultation du Secrétaire.
- [x] Ajouter des tests pgTAP pour l'attribution automatique, la suspension/réactivation/révocation et le blocage de l'administration après suspension de l'accès présidentiel.
  - [ ] Raccorder le prédicat d'accès effectif à toutes les RPC et lectures protégées de l'espace Organisation avant d'utiliser la suspension ou le retrait comme blocage opérationnel.
  - [ ] Compléter les tests d'isolation par Organisation, les transitions après fin d'adhésion et la validation pgTAP de la migration 011.

- [ ] Construire et valider le catalogue détaillé des permissions et profils de mission par domaine fonctionnel.
- [x] Valider l'exclusivité des opérations financières au Président et au Trésorier de chaque Organisation et Fédération ; aucune délégation financière à un autre gestionnaire ou collaborateur.
- [x] Valider que le Trésorier dispose exclusivement de l'accès au domaine financier de son entité, tandis que le Président conserve tous les droits, y compris financiers ; périmètre financier étendu à toutes les recettes et dépenses.
- [x] Établir une première proposition de catalogue des permissions pour l'espace Organisation (adhérents, cotisations, licences, activités, feuilles, compétitions, contenus, documents, paramètres, accès, exports).
- [x] Décliner le vocabulaire commun en un catalogue détaillé initial des permissions de l'espace Organisation, avec séparation des droits par fonction et garde-fous sur les adhésions, finances, accès et administration technique (proposition à valider).
- [ ] Examiner et valider le catalogue détaillé de l'espace Organisation domaine par domaine ; ajuster les permissions avant de le considérer comme référence.
- [ ] Valider la matrice des droits par type de compte, rôle, relation et état de ressource.
- [ ] Définir les règles de conservation, d'archivage et de suppression.
- [x] Approuver le modèle conceptuel relationnel V2 comme base de départ pour la programmation ; les arbitrages explicitement ouverts restent réservés.
- [x] Créer la première migration de cycle de vie du compte personnel, avec RLS restrictive et création automatique du compte applicatif après inscription Auth.
- [x] Créer la migration du journal d'audit append-only, avec écriture réservée à une fonction serveur dédiée et interdiction des mutations directes.
- [x] Ajouter et exécuter les tests pgTAP structurels des migrations ; validation CI Supabase locale confirmée.
- [x] Intégrer la fondation SSR Next.js 16 : clients navigateur/serveur, proxy de session, configuration publique et dépendances verrouillées (CI validée sur `aa261eb`).
- [x] Construire les premiers parcours Auth : inscription à un compte personnel unique, confirmation e-mail, connexion, déconnexion et consultation de son propre compte ; validation CI (104 tests, TypeScript, ESLint ciblé et build de production, commit `ea30678`).
- [x] Ajouter la récupération et la réinitialisation du mot de passe par e-mail, avec réponse anti-énumération et vérification de la session de récupération ; validation CI sur le commit `2471e6f`.
- [ ] Compléter les réglages de sécurité du compte (changement d'adresse e-mail, gestion des sessions et facteurs supplémentaires selon les capacités Auth retenues).
- [x] Créer la migration 0012 : état de vérification distinct pour Organisations/Fédérations, adhésion fondatrice et responsabilité applicative provisoire du créateur d'une Organisation, RPC de liste limitée aux Organisations où le compte connecté a une adhésion et une responsabilité actives (150 assertions pgTAP validées sur `3f6cfc6`).
- [x] Ajouter le service typé de création/liste des Organisations et ses tests unitaires.
- [x] Ajouter les écrans de création, de liste personnelle et de modification d'une Organisation en brouillon ; la modification est réservée au Président provisoire et interdite après vérification (CI applicative validée sur `249a95b`).
- [x] Ajouter la migration 0013 et ses 8 tests pgTAP : modification limitée à l'identité d'une fiche brouillon, audit append-only, refus d'un compte tiers et refus après vérification ; 158 assertions pgTAP réussies sur 12 fichiers (commit `8ef63c4`).
- [ ] Créer le projet Supabase distant et renseigner ses variables publiques dans l'environnement de déploiement.
- [ ] Valider les tests d'isolation entre comptes avant toute donnée réelle.

## Décisions techniques consignées

- Voir [Décision technique — Supabase](./decision-technique-supabase.md).
- Voir [Modèle conceptuel des données V2](./modele-conceptuel-donnees-v2.md) — approuvé comme base de départ ; les arbitrages explicitement ouverts ne sont pas figés.
- Voir [Matrice initiale des accès](./matrice-initiale-des-acces.md) — proposition conservatrice intégrant les règles de gouvernance et le cadre de permissions à trois niveaux ; matrice détaillée encore à construire.
- Voir [Gouvernance des responsables](./gouvernance-responsables-entites.md) — continuité, récupération, accès par adhérents désignés, perte de qualité d'adhérent et droits par défaut du Président validés. Les modalités administratives de vérification sont reportées à une version ultérieure.
- Voir [Audit du modèle V1 vers V2](./audit-modele-v1-vers-v2.md) — constats et écarts structurants.

Le projet Supabase distant de développement a été créé par l'utilisateur. Le raccordement effectif de la branche V2, la configuration des variables d'environnement et les tests d'isolation sur ce projet restent à vérifier avant toute donnée réelle. Aucune clé ou aucun secret n'est stocké dans Git. L'offre gratuite est réservée au développement avec données fictives ; elle n'est pas approuvée pour la production.

### Permissions financières, techniques et administration des accès

- Migration 046 : prédicats internes de contrôle des permissions financières et techniques. Ces fonctions n'accordent aucun accès direct aux tables.
- Migration 047 : autorisation explicite du Président (ou du Vice-président pendant une délégation présidentielle active), avec motif et journalisation, pour permettre au Responsable informatique actuellement nommé d'administrer les accès dans sa seule Organisation.
- Migration 048 : RPC de consultation du statut de cette autorisation, accessible uniquement à l'autorité présidentielle et au Responsable informatique autorisé ; aucun accès direct à la table d'historique.
- Service TypeScript et interface de gouvernance : le Président ou le Vice-président délégué peut accorder/retirer l'autorisation depuis la page « Responsables », avec motif obligatoire. Le statut est affiché sans exposer l'historique interne ; cinq tests unitaires couvrent le contrat RPC et les validations locales.
- Limite explicite : les migrations 047–048 et cette interface établissent l'autorisation et sa consultation, mais ne fournissent pas encore les opérations effectives de création, suspension, rétablissement ou retrait d'un accès d'Organisation. Ces opérations devront être ajoutées avec leurs propres RPC, contrôles et tests. La fin d'adhésion reste un processus distinct, actuellement réservé au Président ou au Vice-président délégué.
- L'autorisation est rattachée à l'affectation précise du Responsable informatique : elle ne suit pas automatiquement un remplacement. Elle est révocable et son historique est conservé.
- Le Responsable informatique ne peut pas s'autoriser lui-même, accorder une autorisation à un autre responsable, gérer un compte personnel Archery Manager ou agir dans une autre entité.
- Cette étape ne crée pas encore les opérations de création, blocage ou retrait d'un accès d'entité. Il faut d'abord séparer explicitement l'accès applicatif à l'Organisation de l'adhésion elle-même et du compte personnel, afin qu'un blocage d'accès ne supprime pas une adhésion ni ne touche les autres entités.
- Les validations CI des migrations 046–047 et des tests associés sont en cours à la date de cette mise à jour ; ne pas considérer ces deux migrations comme validées avant succès des workflows.

### Première tranche de programmation V2

Branche : `feature/v2-lot0-foundation`.

- Migration `20261225000100_v2_identity_foundation.sql` : état du compte applicatif lié à `auth.users`, création automatique, lecture limitée à son propre compte et aucune mutation directe par le client.
- Migration `20261225000200_v2_audit_foundation.sql` : journal d'événements append-only ; aucune lecture ni écriture directe accordée aux rôles applicatifs ; écriture via `app_private.write_audit_event`, réservée au rôle serveur `service_role`.
- Migrations `20261225000300` à `20261225001300` : registres privés des entités, adhésions, responsabilités applicatives, adjoints, cycles de changement de bureau, création provisoire et modification des Organisations en brouillon.
- Tests pgTAP : 158 assertions réussies sur 12 fichiers de test, dont les contrôles RLS, privilèges, isolation des comptes, création fondatrice, mises à jour autorisées et refus des opérations non autorisées (CI Supabase locale, commit `8ef63c4`).
- Fondation Supabase SSR Next.js 16 intégrée : clients navigateur/serveur, proxy de session, Auth, confirmation e-mail et récupération du mot de passe. Les écrans de création/liste/modification des Organisations en brouillon utilisent des RPC sécurisées.
- Le projet Supabase distant de développement existe ; le raccordement effectif de cette branche, la configuration des variables et les tests e-mail restent à réaliser. Aucune clé ou aucun secret n'est stocké dans Git.

## Aperçu du portail

Route : `/v2`

État : **Aperçu de conception**.

L'interface présente les quatre espaces Fédération, Organisation, Archer et Visiteur. Les parcours d'inscription, confirmation e-mail, connexion, déconnexion, récupération/réinitialisation du mot de passe et consultation du compte personnel sont intégrés. La création, la liste personnelle et la modification des Organisations en brouillon sont disponibles ; les invitations, la gestion complète des responsabilités, l'admission des membres et la vérification plateforme restent à construire.

- [x] Valider un minimum de deux personnes distinctes par entité : Président, Secrétaire, Trésorier et Responsable informatique.
- [x] Valider les périmètres distincts des quatre fonctions : Président tous droits ; Secrétaire tous droits opérationnels non financiers sauf révocation, consultation financière en lecture seule, sans pouvoir de modifier les rôles et permissions ; Trésorier opérations financières complètes ; Responsable informatique administration applicative sans droits métier.
- [x] Valider que seul le Président attribue, modifie ou retire par défaut les droits et autorisations des gestionnaires ; pendant une délégation présidentielle active, le Vice-président peut exercer ces pouvoirs, sauf à l'encontre du Président titulaire.

- [x] Valider le périmètre complet du Responsable informatique : responsabilité de tous les aspects techniques de l'application dans son entité, y compris administration technique des accès après autorisation métier, configuration, exploitation, incidents, intégrations, opérations techniques et assistance ; sans droits métier, financiers ou de gouvernance.
- [x] Aligner les documents de gouvernance, matrice des accès et modèle conceptuel sur les règles de cumul et la séparation entre consultation financière du Secrétaire et opérations financières du Président/Trésorier.


### Règle définitive de répartition des quatre fonctions — validée par l'utilisateur

Les quatre responsabilités applicatives de gouvernance et d'administration dans Archery Manager sont requises pour chaque espace Organisation et Fédération : **Président, Secrétaire, Trésorier et Responsable informatique**. Elles doivent être attribuées nominativement, mais elles ne nécessitent pas quatre titulaires différents.

Les contraintes de répartition sont impératives :
- **Président** : une seule personne exerce la présidence de l'entité. Le Président dispose de tous les droits fonctionnels, financiers et administratifs dans le périmètre de son entité.
- **Trésorier** : son titulaire doit obligatoirement être une personne différente du Président.
- **Responsable informatique** : son titulaire doit obligatoirement être une personne différente du Président.
- **Secrétaire** : cette fonction peut être exercée par le Président ou par une autre personne.
- **Cumul Trésorier / Responsable informatique** : autorisé ; une même personne autre que le Président peut exercer les deux fonctions.
- Tout autre cumul est possible dès lors qu'il respecte les contraintes ci-dessus et que chaque fonction est attribuée explicitement.

Il doit donc toujours y avoir **au moins deux personnes physiques distinctes** parmi les titulaires des quatre fonctions. Une seule personne ne peut jamais cumuler les quatre fonctions. Selon les cumuls retenus, les quatre fonctions peuvent être réparties entre deux, trois ou quatre personnes (ou davantage si des fonctions supplémentaires sont attribuées).

Le contrôle de ces contraintes est effectué côté serveur à chaque nomination, modification, transfert ou révocation. Une opération qui laisserait le Président sans titulaire, qui attribuerait le Trésorat ou la responsabilité informatique au Président, ou qui laisserait les quatre fonctions exercées par une seule personne doit être refusée. Le seuil de continuité de gouvernance est celui de deux personnes distinctes couvrant les quatre fonctions, et non de quatre gestionnaires distincts.

 
### Séparation statutaire / applicatif — règle validée

- [x] Valider que les fonctions Président, Secrétaire, Trésorier et Responsable informatique définies dans la gouvernance et la matrice sont exclusivement des responsabilités applicatives Archery Manager.
- [x] Distinguer ces responsabilités des dirigeants et mandats statutaires de l'entité ; aucune attribution ou révocation applicative ne modifie automatiquement la gouvernance statutaire, et réciproquement.
- [ ] Définir ultérieurement les champs, justificatifs et règles de suivi des mandats statutaires, en fonction des besoins et du cadre applicable à chaque type d'entité.
- [ ] Définir séparément les éventuels contrôles de conformité statutaire/réglementaire ; ne pas coder en dur une composition légale universelle.


### Droits du Secrétaire — règle validée

- [x] Valider que le Secrétaire peut effectuer toutes les opérations fonctionnelles et métier non financières, sauf les opérations de révocation.
- [x] Valider son droit de consultation de tous les domaines, y compris les finances en lecture seule.
- [x] Confirmer qu'il ne peut réaliser aucune opération financière, révoquer un adhérent ou un gestionnaire, ni attribuer/modifier/retirer les rôles et permissions réservés au Président.
- [x] Maintenir l'administration technique complète de l'application dans le périmètre du Responsable informatique ; toute intervention technique du Secrétaire requiert une autorisation explicite du Président.
### Continuité des fonctions et suppléance — règles validées

- [x] Valider la séparation nominative des responsabilités applicatives et des périmètres de droits propres à chaque fonction ; le Président conserve tous les droits dans son entité.
- [x] Valider le principe d'une couverture de continuité pour chaque fonction par au moins une autre personne physique habilitée à assurer la suppléance.
- [x] Rendre obligatoire la désignation nominative d'un Vice-président dans l'application dès le début du fonctionnement de chaque Organisation et Fédération.
- [x] Distinguer la désignation permanente du Vice-président de l'activation effective d'une délégation présidentielle.
- [x] Valider qu'une délégation active donne au Vice-président tous les droits du Président dans l'entité, sauf le droit de révoquer, suspendre ou réduire les droits du Président.
- [x] Distinguer délégation temporaire et succession : après élection/désignation régulière, le nouveau Président reçoit tous les droits présidentiels et un Vice-président doit être désigné pour la nouvelle présidence.
- [x] Prévoir l'historisation des désignations, suppléances, activations/fins de délégation et successions.
- [ ] Définir le workflow précis d'activation et de fin de délégation, notamment la procédure applicable si le Président est dans l'incapacité de se connecter.
- [ ] Définir les règles opérationnelles détaillées de suppléance pour chaque domaine métier et les opérations nécessitant une confirmation renforcée.

### Activation exceptionnelle de la délégation présidentielle — règle validée

- [x] Valider que, si le Président ne peut pas activer lui-même la délégation, une alerte provenant directement de l'entité concernée permet à l'équipe centrale Archery Manager d'activer la délégation temporaire au Vice-président désigné.
- [x] Confirmer que le Vice-président ne peut jamais s'auto-activer et que l'alerte, les vérifications, la décision, l'acteur central et la délégation sont historisés.
- [x] Autoriser le Secrétaire, le Trésorier et le Responsable informatique à transmettre l'alerte au nom de l'entité, sans pouvoir activer eux-mêmes la délégation.
- [ ] Définir les contrôles précis de provenance/légitimité et les conditions/délais de fin de délégation.

- [x] Valider deux canaux de transmission : fonction dédiée dans l'espace sécurisé de l'entité ou transmission directe à l'équipe centrale Archery Manager.
- [x] Exiger, quel que soit le canal, un historique relatant les faits et circonstances, l'auteur, le canal, les vérifications, la décision et les suites données.
- [ ] Définir les coordonnées/canaux directs officiels, les contrôles précis de provenance et de légitimité, ainsi que les conditions/délais de fin de délégation.

### Notifications au Président — règle validée

### Notification de tout bénéficiaire d'une délégation — règle validée

- [x] Notifier personnellement toute personne recevant une délégation de pouvoirs ou de droits, quelle que soit sa fonction ou son périmètre.
- [x] Préciser dans la notification la nature, le périmètre et la date de prise d'effet de la délégation.
- [x] Confirmer que la notification est purement informative : aucune acceptation, confirmation, réponse ou démarche du bénéficiaire n'est requise.
- [x] Confirmer que les droits prennent effet selon la décision enregistrée, sans attendre la lecture ou la réponse du bénéficiaire, et historiser la notification.

- [x] Notifier le Président titulaire dès que possible après l'activation exceptionnelle de la délégation au Vice-président ; ne pas bloquer l'activation si le Président est injoignable.
- [x] Notifier le Président titulaire lorsque la délégation prend fin.
- [x] Historiser les notifications, leurs destinataires, canaux, dates d'envoi et états de remise lorsqu'ils sont disponibles ; consigner les échecs de remise.
- [x] Valider l'envoi simultané d'une notification dans l'espace personnel Archery Manager et d'un courriel au Président, lors de l'activation comme de la fin de délégation.
- [x] Valider une nouvelle tentative automatique en cas d'échec d'envoi du courriel, avec signalement de l'échec à l'équipe centrale ; l'échec de remise ne bloque pas l'activation ou la fin.
- [x] Valider trois nouvelles tentatives automatiques du courriel après l'envoi initial : à 15 minutes, 2 heures et 24 heures après l'échec initial.
- [x] Après la troisième tentative, arrêter les envois automatiques et signaler l'échec définitif à l'équipe centrale pour vérification humaine des coordonnées et tentative de contact par un autre moyen ; maintenir la notification dans l'application indépendamment du courriel.

### Modalités de fin de délégation — règles validées

- [x] Valider la fin de délégation à l'initiative du Président titulaire lorsqu'il reprend ses fonctions.
- [x] Valider la fin de la délégation lors de l'enregistrement d'une nouvelle présidence, après rapprochement des signalements indépendants du Président sortant et du Secrétaire.
- [x] Autoriser l'équipe centrale Archery Manager à mettre fin à la délégation après vérification et décision motivée lorsque les circonstances le justifient.
- [x] Confirmer que la date initialement prévue est un repère de suivi et ne met pas fin aux droits.
- [x] Exiger l'historisation de toute fin, prolongation ou intervention centrale, ainsi que la notification du Président de la fin dès que possible.
- [ ] Définir les critères opérationnels de clôture centrale, les délais de prévenance et les canaux de notification.
- [x] Valider que le Secrétaire et le Vice-président adressent séparément et directement à Archery Manager deux signalements indépendants pour demander la prolongation de la délégation temporaire.
- [x] Exiger le rapprochement des deux signalements, l'historisation des contrôles et de la décision, et préciser que ces signalements ne prolongent pas automatiquement la délégation.
- [x] Confirmer qu'aucune demande, aucun signalement renouvelé et aucune approbation périodique ne sont nécessaires au maintien des droits ; le Vice-président ne peut toutefois pas s'auto-désigner ni modifier seul sa propre habilitation.
- [x] Valider l'équipe centrale Archery Manager comme autorité d'approbation ou de refus après examen des deux signalements indépendants.
- [x] Valider la redondance de cette compétence centrale : au moins deux personnes nominativement habilitées, titulaire et suppléant ; chacune peut instruire et décider dans son habilitation, sans décision conjointe obligatoire.
- [x] Exclure le Vice-président bénéficiaire de la décision concernant sa propre demande et historiser le décideur, les contrôles, les motifs et la décision.
- [x] Définir les sept points de contrôle applicables lorsqu'un réexamen est nécessaire, sans en faire des conditions de renouvellement périodique.
- [x] Prévoir que les vérifications complémentaires ne suspendent pas les droits déjà actifs et que seule une notification officielle met fin à la délégation.

### Signalement du renouvellement du bureau — règle validée

- [x] Exiger deux signalements séparés à Archery Manager : l'un du Président en fonction, l'autre du Secrétaire de l'entité.
- [x] Faire porter les signalements sur la nouvelle composition du bureau et l'identité du nouveau Président ou du Président reconduit.
- [x] Prévoir le rapprochement et la vérification de concordance des deux déclarations avant confirmation de la nouvelle présidence.
- [x] En cas de cumul Président-Secrétaire, appliquer l'ordre de confirmation alternative : Secrétaire adjoint, Trésorier, puis Trésorier adjoint ; le déclarant doit être distinct du Président.
- [x] Laisser au nouveau Président ou au Président reconduit le choix de conserver ou de modifier les nominations et les droits applicatifs ; aucun changement automatique des nominations n'est déclenché par le seul renouvellement du bureau.
- [x] Historiser les deux déclarations, les vérifications, la décision d'enregistrement et les changements applicatifs ultérieurs.

### Règles générales de délégation des pouvoirs et des tâches — validées

- [x] Confirmer que le Président établit, modifie et clôt les délégations temporaires de pouvoirs, de droits ou de tâches au sein de son entité.
- [x] Prévoir des délégations nominatives, avec un bénéficiaire et un périmètre précis, dans le respect des responsabilités, habilitations et règles de séparation des fonctions.
- [x] Confirmer qu'aucune durée prédéfinie ni aucun renouvellement périodique ne sont requis : la délégation reste active jusqu'à sa modification ou sa clôture par le Président.
- [x] Distinguer la redondance fonctionnelle permanente de la délégation temporaire décidée par le Président.
- [x] Maintenir les restrictions d'accès aux opérations financières : une délégation ne peut pas étendre les habilitations financières autorisées.
- [x] Tracer la création, les modifications, la clôture, les notifications et toutes les opérations réalisées dans le cadre de chaque délégation ; informer le bénéficiaire sans acceptation ni démarche requise.


## V2-Lot 1 — Socle de gouvernance des Organisations

- [x] Migration 0006 : adhésions et qualité de membre des Organisations.
- [x] Migration 0007 : décisions d'adhésion, renouvellements et démissions.
- [x] Migration 0008 : responsabilités applicatives des titulaires.
- [x] Migration 0009 : adjoints, activations temporaires et délégation présidentielle au Vice-président.
- [x] Migration 0010 : déclarations indépendantes de changement de bureau, avec priorité Secrétaire adjoint, Trésorier, puis Trésorier adjoint lorsque Président et Secrétaire sont la même personne.
- [x] Vérifier l'application complète des migrations sur Supabase local et l'exécution des tests pgTAP de la migration 0010 (CI GitHub, commit `693c42b`).
- [x] Construire le service TypeScript des RPC de changement de bureau ; les identités des déclarants restent exclusivement dérivées de la session Auth et contrôlées en base.
- [x] Ajouter six tests unitaires du service, puis intégrer ses fichiers au contrôle ESLint ciblé de la CI ; tests, TypeScript, ESLint ciblé et build de production réussis sur le commit `b91b737`.
- [x] Construire la RPC de lecture participant-scoped : chaque déclarant ne voit que sa propre déclaration avant rapprochement ; le nouveau Président et les déclarants voient la composition finale après confirmation ; aucun accès direct aux tables.
- [x] Ajouter le service TypeScript typé pour l'ouverture, le dépôt et la lecture du cycle, avec tests unitaires ; tests, TypeScript, ESLint ciblé et build de production réussis sur le commit `8591ff0`.
- [x] Valider en CI l'application de la migration 0011 et ses 14 assertions pgTAP (14/14 ; 158 assertions pgTAP au total sur 12 fichiers, commit `8ef63c4`), y compris le recours au Trésorier lorsque le Président cumule le Secrétariat et qu'aucun Secrétaire adjoint actif n'est disponible.
- [x] Construire les écrans de suivi du cycle et les notifications indépendantes (notification personnelle au second déclarant, puis résultat aux participants) ; aucune lecture directe des tables de gouvernance depuis le navigateur.
- [x] Définir et appliquer les permissions métier détaillées ainsi que les notifications avant l'ouverture du workflow aux utilisateurs ; les destinataires sont résolus selon les responsabilités et accès effectifs.
