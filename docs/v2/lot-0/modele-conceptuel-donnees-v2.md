# Archery Manager V2 — modèle conceptuel des données

Date : 25 décembre 2026  
État : **modèle conceptuel approuvé comme base de départ pour la programmation V2**  
Branche : `feature/v2-lot0-foundation`

Ce document définit les grands objets métier et leurs relations avant toute migration SQL. Il ne constitue pas encore le schéma physique PostgreSQL ni les politiques RLS finales.

## 1. Principes structurants

1. **Compte personnel unique et nominatif.** Une personne utilise une identité de connexion unique (une adresse e-mail et un mot de passe) et peut cumuler plusieurs rôles et espaces. Elle choisit son espace après connexion ; chaque espace applique ses propres autorisations. Aucun compte partagé n'est créé au nom d'une Organisation ou d'une Fédération : chaque responsable possède son propre compte nominatif.
2. **Identité de connexion distincte des profils métier.** Supabase Auth gère l'identité technique et les sessions. Les informations métier sont conservées dans des tables applicatives.
3. **Une personne peut être liée à plusieurs organisations et fédérations.** Les appartenances sont des relations datées, indépendantes les unes des autres.
4. **Les droits découlent du rôle, de la relation active, de la propriété de la ressource et de son état.** Un identifiant transmis par le navigateur ne confère jamais un droit.
5. **La propriété et la gestion sont explicites.** Chaque activité, feuille, document ou contenu possède un propriétaire et, si nécessaire, un gestionnaire.
6. **Les données historiques ne sont pas écrasées.** Les changements d'identité, d'affiliation, de licence, de résultat et de configuration sont historisés.
7. **Les données sensibles sont séparées.** Les informations médicales d'urgence ne sont pas dans le profil courant général.
8. **Les données publiques sont explicitement publiées.** L'existence d'un profil ou d'un événement ne rend pas automatiquement ses données publiques.

## 2. Identité, comptes et profils

### Objets proposés

- `auth.users` : identité technique gérée exclusivement par Supabase Auth.
- `user_accounts` : compte applicatif rattaché à l'identité Auth, état du compte, dates de création et de désactivation.
- `persons` : identité civile d'une personne, si nécessaire pour éviter de dupliquer la même personne lorsqu'elle possède plusieurs fonctions.
- `archer_profiles` : données du profil Archer (nom, prénom, date de naissance, nationalité facultative, coordonnées, photo, etc.).
- `organization_profiles` : profil des clubs, compagnies et associations.
- `federation_profiles` : profil des fédérations.
- `account_roles` : rôles attribués à un compte dans un périmètre déterminé (compte Archer, responsable/collaborateur d'une Organisation précise, responsable Information ou Gestion d'une Fédération précise, etc.).
- `account_invitations` : invitations et rattachements administratifs, avec expiration, acceptation/refus et historique.
- `entity_access_assignments` : autorisations d'accès à l'espace d'une Organisation ou Fédération, accordées à un compte personnel lié à un adhérent de l'entité, avec rôle, périmètre, dates d'effet et révocation.
- `entity_role_assignments` (ou extension de `account_roles`) : attribution des rôles à un compte personnel dans une Organisation ou une Fédération précise, avec permissions déléguées, dates d'effet et révocation.
- `entity_governance_events` : historique des nominations, changements de rôle, transferts de responsabilité principale et interventions de récupération.
- `entity_access_revocations` (ou événements spécialisés dans `entity_governance_events`) : révocations d'accès de gestion avec motif obligatoire, auteur Président, bénéficiaire, date et entité.
- `governance_recovery_cases` : dossiers de récupération exceptionnels traités par Archery Manager, avec demandeur, entité, vérifications, décision, responsable désigné et journal des étapes ; conservation des justificatifs à encadrer.
- `account_person_links` : lien entre compte de connexion et personne métier, si la séparation `persons` / compte est retenue.

Un compte personnel nominatif peut cumuler plusieurs rôles et appartenir à plusieurs périmètres. Plusieurs responsables d'une même entité ont chacun leur compte personnel. Lorsqu'une personne crée une Organisation ou une Fédération et que celle-ci devient effective, elle en devient automatiquement le premier responsable principal. Elle peut inviter d'autres responsables et transférer cette fonction à une personne qui l'accepte. Un rôle de gestionnaire doit toujours être attribué à une Organisation ou une Fédération déterminée ; il ne donne pas de pouvoir global implicite. La révocation d'un rôle ne supprime pas le compte personnel ni ses autres rôles. Les opérations sont attribuables à la personne physique connectée. Chaque entité doit couvrir les quatre fonctions de Président, Secrétaire, Trésorier et Responsable informatique avec au moins deux personnes distinctes : le Président est unique ; le Trésorier et le Responsable informatique doivent chacun être distincts du Président, mais peuvent être la même personne ; le Secrétaire peut être le Président ou une autre personne et peut cumuler une autre fonction. Le Président titulaire, ou le Vice-président pendant une délégation présidentielle active, peut révoquer volontairement l'accès de gestion d'un autre gestionnaire, avec motif obligatoire ; le Vice-président délégué ne peut jamais révoquer, suspendre ou réduire les droits du Président titulaire. Une révocation volontaire qui ferait passer l'entité sous le seuil minimal de deux personnes distinctes est bloquée jusqu'à l'activation d'un remplaçant. En revanche, la perte effective de qualité d'adhérent entraîne automatiquement la révocation de l'accès attaché à cette adhésion, même si le seuil est temporairement franchi à la baisse : l'entité passe alors à l'état « Gouvernance à régulariser », les opérations sensibles de gouvernance sont bloquées et les autres fonctions restent accessibles selon les permissions existantes, jusqu'à l'activation d'un nouvel adhérent gestionnaire. Si le Président ne peut plus exercer sa fonction, une récupération exceptionnelle administrée par Archery Manager est prévue, avec vérifications, décision habilitée et journalisation. Les critères et justificatifs précis restent à définir.

Le portail Visiteur est un accès public sans compte obligatoire. Il ne correspond donc pas nécessairement à un type de compte enregistré.

## 3. Organisations, fédérations et appartenances

- `organizations` : entités organisationnelles.
- `federations` : entités fédérales.
- `organization_federation_affiliations` : relation entre une organisation et une fédération, avec statut, périodes de validité, suspension/radiation, motif et responsable.
- `organization_memberships` : adhésion d'un Archer à une organisation, avec dates, catégorie de cotisation et historique.
- `federation_seasons` : saisons propres à une fédération.
- `federation_age_categories` : catégories d'âge fédérales versionnées et datées d'effet.
- `federation_license_types` : types de licences définis par la fédération.
- `federation_license_tariffs` : tarifs Jeune/Adulte ou catégories définies par la fédération, figés pour une saison.
- `federation_licenses` : licence d'un Archer dans une fédération, numéro stable dans cette fédération, statut actif/inactif et historique.
- `license_renewal_requests` : demandes initiées par une Organisation après accord de l'Archer, avec décision fédérale individuelle, motif de refus, paiement/remboursement et historique.
- `organization_dues` : tarifs d'adhésion propres à chaque Organisation et à chaque saison, indépendants des tarifs fédéraux.
- `organization_payment_statuses` : suivi distinct de l'adhésion et de chaque licence ; ce suivi n'est pas une comptabilité générale.

Contraintes métier à matérialiser :
- un Archer peut avoir plusieurs adhésions d'organisation, y compris dans plusieurs organisations affiliées à la même fédération ;
- une licence est unique par Archer et par fédération, son numéro est stable lors des renouvellements ;
- quitter une organisation ne supprime ni les autres adhésions ni automatiquement la licence fédérale ;
- une suspension de relation Organisation–Fédération ne radie pas l'Organisation et n'annule pas les licences individuelles déjà actives ;
- les montants payés par l'Archer à l'Organisation restent privés vis-à-vis de la Fédération ; celle-ci voit les remises de l'Organisation.

## 4. Activités, parcours et feuilles de marque

- `activities` : entraînement individuel/collectif, entraînement ouvert, compétition ou compétition amicale ; propriétaire, organisateur, dates prévues/réelles, état et périmètre.
- `activity_participants` : participants, rôle dans l'activité, rattachement éventuel à un compte Archer ou identité temporaire d'un invité.
- `courses` : parcours/séquences associés à une activité ou détenus personnellement.
- `targets`, `target_components`, `target_positions` : cibles simples ou composites et leurs composants/positions.
- `shooting_formats` : formats de tir versionnés.
- `target_configurations` : configurations de cibles et zones.
- `rulesets`, `ruleset_versions`, `ruleset_snapshots` : règlements et instantanés immuables utilisés par une activité/feuille.
- `score_sheets` : feuille individuelle rattachée à une activité, un participant et éventuellement un parcours ; propriétaire courant, créateur, gestionnaire, état, verrous de consultation/édition, dates de validation et transfert.
- `score_sheet_entries` : lignes, volées, flèches, zones, points et états de saisie.
- `score_sheet_signatures` : marqueur, contre-marqueur et Archer selon le type de feuille.
- `score_sheet_revisions` / `score_sheet_events` : corrections, validations, contestations, changements d'état et journal d'événements.
- `official_results` : résultats officiels publiés, distincts des feuilles provisoires.
- `result_publications` : versions publiées et historique des corrections.
- `federation_score_cards` : historique individuel des résultats fédéraux éligibles, alimenté à partir des résultats officiels finalisés.

Règle de propriété à préserver : pour un entraînement collectif créé par un Archer, l'organisateur détient les feuilles pendant la séance. Chaque feuille est transférée à son Archer participant au moment exact où le marqueur valide définitivement cette feuille ; le transfert est donc individuel, pas global à l'heure de fin prévue.

Les feuilles officielles d'une compétition deviennent verrouillées en édition après validation finale et publication. L'Archer peut importer une copie dans son espace, sans modifier l'original officiel.

## 5. Médias, confidentialité, communication et audit

- `media_assets` : métadonnées des fichiers ; contenu binaire dans Supabase Storage, privé par défaut.
- `privacy_settings` : autorisations globales de visibilité du profil et de contact, distinctes les unes des autres.
- `emergency_contacts` : jusqu'à deux contacts d'urgence, avec au moins un requis selon la règle fonctionnelle retenue.
- `emergency_medical_notes` : informations médicales facultatives, isolées et accessibles uniquement aux personnes autorisées qui en ont besoin pour la sécurité.
- `content_publications` : contenus explicitement rendus publics.
- `content_shares` : autorisations explicites de partage entre Organisation et Fédération, avec portée, durée et révocation.
- `messages` / `message_participants` : messagerie interne ; coordonnées privées non exposées par défaut.
- `notifications` : notifications applicatives et préférences.
- `audit_events` : journal non modifiable par les utilisateurs ordinaires, avec acteur, action, ressource, date et contexte minimal nécessaire.

Les événements publics d'une Organisation peuvent être repris dans le calendrier fédéral selon les règles validées. Cela ne donne pas un droit automatique de réutiliser ses actualités, photos, albums ou documents internes.

## 6. Frontières d'accès à appliquer

| Acteur | Périmètre de base |
|---|---|
| Archer | Son profil, ses données personnelles et ses ressources ; accès aux données d'une Organisation selon son adhésion active et les règles fonctionnelles |
| Organisation | Ses propres données et les dossiers complets des Archers qui lui sont actuellement affiliés |
| Fédération | Ses propres données, ses Organisations affiliées et les Archers affiliés à cette Fédération |
| Visiteur | Contenus explicitement publics ; aucun profil individuel d'Archer |
| Gestionnaire Archery Manager | Accès administratif exceptionnel, contrôlé, journalisé et limité au besoin d'intervention |

Ces règles sont des frontières métier. Chaque table devra ensuite recevoir des politiques RLS spécifiques ; une politique générique fondée uniquement sur `user_id` serait insuffisante.

## 7. Découpage logique PostgreSQL envisagé

Le schéma physique pourra être réparti en domaines logiques :
- identité et accès ;
- personnes et profils ;
- organisations, fédérations et affiliations ;
- adhésions, saisons, licences et paiements ;
- activités, parcours, cibles et règlements ;
- feuilles, signatures, résultats et Score Cards ;
- médias et publications ;
- confidentialité, urgence et messagerie ;
- audit et administration.

Les clés primaires techniques seront des UUID. Les références métier (numéro de licence, code fédéral, numéro de peloton, etc.) seront des attributs distincts, soumis aux contraintes d'unicité adaptées à leur périmètre.

## 8. Décisions restant à prendre avant le SQL

1. Valider la matrice des droits complète, notamment les accès historiques après fin d'affiliation.
2. Fixer les règles de conservation/suppression et les cas de gel légal ou fédéral.
3. Définir les états et transitions détaillés des demandes de licence, feuilles, résultats et publications.
4. Confirmer les règles de liaison et de dédoublonnage d'une même personne entre ses profils et comptes.
5. Définir les justificatifs, contrôles, délais et modalités de réexamen pour la vérification des Organisations et Fédérations.

Le modèle conceptuel est approuvé comme référence de départ pour la programmation. Les arbitrages explicitement signalés comme restant à prendre demeurent ouverts : ils seront traités avant la mise en œuvre des domaines concernés. Le schéma PostgreSQL et les politiques RLS sont construits progressivement, par migrations versionnées et tests, sans figer prématurément les points métier encore ouverts.


### Accès institutionnel par adhérents désignés — proposition

L'accès à l'espace d'une Organisation ou Fédération serait attribué à des personnes sélectionnées dans la liste de ses adhérents actifs. La sélection déclenche une invitation nominative ; l'accès n'est accordé qu'après acceptation avec un compte personnel authentifié et rattachement vérifié au dossier adhérent. Le rôle technique et ses permissions restent distincts des fonctions associatives déclarées. Exception de gouvernance : le Président doit disposer d'un accès de gestion nominatif ; le Trésorier et le Responsable informatique doivent chacun être distincts du Président, mais peuvent être la même personne ; le Président possède le droit exclusif de révocation motivée des autres gestionnaires. Il dispose par défaut de toutes les permissions fonctionnelles et administratives dans le périmètre de son entité. La fin d'adhésion ou la révocation retire l'accès à l'entité concernée sans supprimer le compte ni les autres rôles de la personne.

La règle est validée : les quatre fonctions doivent être couvertes par au moins deux personnes distinctes, selon les règles de cumul validées. Les contrôles portent sur les titulaires des fonctions, et non sur un nombre minimal de quatre comptes gestionnaires. Le Président est seul habilité à révoquer l'accès d'un autre gestionnaire, avec motif obligatoire ; les autres gestionnaires ne peuvent pas révoquer le Président. Une révocation qui ferait passer sous le seuil minimal de deux personnes distinctes est bloquée jusqu'à l'activation d'un remplaçant. Ces contraintes devront être appliquées côté serveur et dans les transactions de gouvernance, pas uniquement dans l'interface.


### Perte de qualité d'adhérent et continuité de gouvernance — règle validée

Le modèle doit représenter l'état « Gouvernance à régulariser », la date et la cause de la perte de qualité d'adhérent, la révocation automatique de l'accès correspondant, les notifications émises et la date de retour à la conformité. Cette révocation automatique est distincte d'une révocation décidée par le Président. Elle ne supprime ni le compte personnel ni les autres rôles de la personne. Les contrôles doivent être transactionnels côté serveur : détection du changement d'adhésion, révocation de l'accès lié, recalcul du nombre de gestionnaires actifs, changement d'état de gouvernance, journalisation et notification.

### Cycle de création et de vérification des entités — règle validée

- Une Organisation peut être créée en brouillon par un compte personnel. Le créateur dispose d'un espace de préparation et d'un rôle de responsable principal provisoire. La fiche reste non vérifiée et ne peut pas accéder aux fonctions réservées aux Organisations vérifiées, notamment l'affiliation fédérale.
- Après le processus de vérification défini dans une version ultérieure, l'entité est marquée « Vérifiée » ou la demande est refusée avec un motif.
- Une Fédération peut également être déclarée en brouillon, mais son espace fédéral et ses fonctions Information/Gestion ne sont activés qu'après vérification préalable par Archery Manager de son existence et de l'autorité du demandeur. Avant approbation, le créateur reste demandeur et ne possède pas de droits de gestion fédérale actifs.
- Le statut de vérification est distinct du statut d'activité et de l'affiliation à une autre entité. La suspension d'une affiliation ne retire pas la vérification plateforme.
- Les pièces justificatives, contrôles précis, délais, motifs normalisés de refus et voies de réexamen restent à définir avant implémentation.


### Droits par défaut du Président et délégation — règle validée

Chaque entité possède une attribution de présidence active. Le compte personnel du Président dispose par défaut de toutes les permissions fonctionnelles et administratives dans le périmètre de cette entité. Pour une Fédération, cela inclut les domaines Information et Gestion. Ces droits ne confèrent aucun accès à une autre entité ni à l'administration globale de la plateforme.

Les autres gestionnaires et collaborateurs reçoivent des permissions explicites, éventuellement regroupées en profils de mission puis ajustées individuellement. Les prérogatives présidentielles peuvent être exercées par le Vice-président pendant une délégation active, à l'exception absolue de la révocation, suspension ou réduction des droits du Président titulaire. Le modèle devra distinguer les rôles, le catalogue des permissions, les profils de mission, les permissions effectives, les périmètres d'application et leur historique. Les contrôles sont exécutés côté serveur et prennent en compte l'adhésion active et l'état de gouvernance.


### Architecture des autorisations — cadre technique validé

Le contrôle d'accès est construit sur trois dimensions explicites et cumulatives :

- **Rôle** : fonction attribuée à un compte dans une entité déterminée.
- **Permission** : opération autorisée sur un domaine ou une ressource (par exemple consulter, créer, modifier, supprimer, valider, publier, exporter ou administrer les accès).
- **Périmètre** : entité concernée et, lorsque nécessaire, domaine fonctionnel ou ensemble de ressources concerné.

Objets conceptuels à prévoir :
- `permission_catalog` : codes stables et descriptions des permissions ;
- `permission_profiles` : profils de mission réutilisables ;
- `permission_profile_items` : permissions incluses dans chaque profil ;
- `entity_role_assignments` : rôle attribué à un compte dans une entité ;
- `entity_permission_grants` : permissions accordées directement ou via un profil à une attribution ;
- `permission_change_events` : historique des ajouts, modifications et retraits de permissions.

Ces noms sont des propositions conceptuelles, pas encore des noms SQL validés. Les permissions effectives sont calculées côté serveur à partir du compte authentifié, des attributions actives, du périmètre, des relations métier et de l'état de la ressource. Refus par défaut. Les prérogatives présidentielles sont exercées par le Vice-président pendant une délégation active, sauf toute action visant les droits du Président titulaire.

Les profils de mission simplifient l'attribution, mais ne remplacent pas les permissions atomiques. Le Président peut ajuster les permissions individuelles d'un gestionnaire secondaire dans les limites des règles de gouvernance. Les identifiants, rôles ou périmètres transmis par le navigateur ne sont jamais considérés comme une preuve d'autorisation.


### Catalogue initial des permissions Organisation — proposition

Le premier périmètre de catalogue concerne les Organisations : adhérents/dossiers, cotisations/paiements, affiliations/licences, activités/parcours, feuilles/résultats, compétitions, communication/contenus, documents, paramètres, gestion des accès et exports/statistiques. Pour chaque domaine, le catalogue distinguera les opérations réellement pertinentes parmi consultation, création, modification, archivage/suppression, validation/finalisation, publication, export et administration.

Les profils de mission seront des ensembles de permissions réutilisables, attribués à une personne dans une Organisation précise et ajustables individuellement par le Président. Les permissions de gestion des accès ne permettent pas de contourner les prérogatives exclusives du Président. Les accès aux données médicales d'urgence restent hors des profils génériques et doivent être définis séparément.

Ce catalogue est une proposition fonctionnelle à arbitrer avant traduction en données de référence et en politiques RLS.


### Exclusivité des opérations financières — règle validée pour chaque entité

Pour chaque Organisation et chaque Fédération, les permissions d'opération et de gestion financière sont réservées au Président et au Trésorier de cette entité ; pendant une délégation présidentielle active, le Vice-président désigné peut également les exercer au titre des pouvoirs du Président. Le Secrétaire bénéficie de tous les droits opérationnels non financiers et d'un accès de consultation financière en lecture seule, sans permission d'opération financière. Le périmètre opérationnel inclut la fixation ou modification des tarifs ; l'enregistrement des encaissements et décaissements ; les corrections, régularisations et remboursements ; le suivi comptable fonctionnel ; ainsi que les rapports et exports financiers. La consultation des informations financières par le Secrétaire ne constitue pas une délégation de gestion financière.

Le modèle doit représenter explicitement la fonction de Trésorier dans l'entité et rattacher les autorisations financières opérationnelles à cette fonction ou à la présidence. Le Secrétaire reçoit une permission de consultation financière en lecture seule et l'ensemble des permissions opérationnelles non financières, hors révocation ; aucun autre gestionnaire ou collaborateur ne peut recevoir de permission financière opérationnelle, que ce soit directement, par profil de mission ou par délégation individuelle. Les profils de mission ne peuvent donc pas inclure de permissions financières opérationnelles. Les droits financiers du Trésorier ne lui confèrent aucune prérogative de gouvernance réservée au Président.


### Périmètre du rôle Trésorier — règle fonctionnelle validée

Le rôle Trésorier est rattaché à une Organisation ou à une Fédération déterminée. Il ouvre un accès limité au domaine financier de cette seule entité, sans accès implicite aux autres domaines. Le modèle d'autorisation devra donc pouvoir associer à une attribution nominative de fonction Trésorier un périmètre financier exclusif, distinct des permissions de gestion ordinaires et non extensible par un profil de mission.

Le domaine financier couvre toutes les recettes et dépenses de l'entité, notamment les cotisations ; les frais de participation des archers externes aux concours organisés par l'entité ; les achats ; les subventions, donations et autres recettes ; les remboursements aux archers ; les participations à des frais externes ; les frais de fonctionnement (locations, site web, abonnements à des applications ou journaux, licences informatiques ou autres licences, licence fédérale internationale le cas échéant) ; et toute autre opération financière, créance, dette ou écriture.

Le Président conserve l'ensemble des droits fonctionnels et administratifs de l'entité, dont l'intégralité des droits financiers. Le Trésorier dispose des droits nécessaires à la gestion financière complète, mais aucun droit sur les adhérents/dossiers, affiliations/licences, activités/parcours, feuilles/résultats, compétitions, communication/contenus, documents, paramètres ou gestion des accès du seul fait de sa fonction. Si une même personne détient séparément un autre rôle autorisé, ses droits hors finances proviennent exclusivement de cette autre attribution.

Aucun autre gestionnaire ou collaborateur ne peut recevoir de droits financiers opérationnels, directement, via un profil de mission ou par délégation. Le Secrétaire conserve un accès de consultation financière en lecture seule et tous les droits opérationnels non financiers, hors révocation. Cette règle est identique et indépendante pour chaque Organisation et Fédération. Le Trésorier doit être une personne distincte du Président ; ses droits restent limités au domaine financier.


### Composition minimale et fonctions de gestion — règle validée

Chaque Organisation et Fédération doit couvrir les quatre fonctions : Président, Secrétaire, Trésorier et Responsable informatique. Les fonctions sont cumulables sous les contraintes définies ci-dessous, mais doivent toujours être exercées par au moins deux personnes distinctes. Les attributions sont nominatives et rattachées à l'entité.

Le modèle d'autorisation doit représenter séparément ces fonctions et leurs périmètres :
- **Président** : tous les droits fonctionnels, financiers et administratifs de l'entité ; seul titulaire par défaut du pouvoir d'attribuer, modifier et retirer les autorisations.
- **Secrétaire** : consultation de tous les domaines, y compris consultation des informations financières ; aucun pouvoir d'effectuer une opération de révocation ni de modifier les rôles et permissions ; administration de l'application uniquement sur autorisation explicite du Président.
- **Trésorier** : droits opérationnels complets sur toutes les recettes et dépenses, y compris les opérations financières des concours ; aucun droit métier hors finances au titre de cette fonction.
- **Responsable informatique** : gestion principale de l'application Archery Manager dans le périmètre technique de l'entité ; aucun droit métier sur les autres domaines et aucun pouvoir d'attribution/modification des droits.

Le Responsable informatique ne peut pas modifier la gouvernance ou les permissions métier. Le Secrétaire n'obtient aucun droit d'opération financière : son accès financier est en lecture seule. Les droits financiers d'opération restent réservés au Président et au Trésorier ; le Vice-président les exerce également pendant une délégation présidentielle active. Les droits d'administration applicative et les droits métier sont des domaines distincts et doivent être séparés techniquement.

Le cumul de fonctions par une personne n'est jamais implicite : chaque fonction doit faire l'objet d'une attribution nominative. Les droits effectifs sont l'union strictement contrôlée des fonctions distinctes attribuées à cette personne dans l'entité. Le seuil minimal de gouvernance porte sur deux personnes distinctes et doit être contrôlé côté serveur.


Le Secrétaire dispose d'un accès financier strictement en lecture seule. Il peut consulter les informations financières mais ne peut réaliser aucune opération financière. Cette consultation ne remet pas en cause la réservation des opérations financières au Président et au Trésorier, ni leur exercice par le Vice-président pendant une délégation présidentielle active.


### Responsable informatique — administration technique complète de l'espace

Le modèle doit représenter le Responsable informatique comme responsable de tous les aspects techniques de l'application dans une Organisation ou une Fédération : administration technique des accès à l'espace, invitations et activation technique après autorisation métier, désactivation technique après décision ou événement métier, assistance sur les comptes et l'authentification, configuration technique, exploitation et incidents, intégrations, synchronisations, opérations techniques de sauvegarde/restauration/import/export lorsqu'elles sont disponibles, et coordination avec le support Archery Manager.

Cette responsabilité doit être distincte des autorisations métier :
- prévoir des permissions techniques propres à l'entité (par exemple administration technique des accès, configuration, diagnostic, suivi des incidents et intégrations) ;
- l'administration technique d'un accès ne permet pas de décider de l'admission d'une personne, de lui attribuer un rôle de gestion ou de modifier ses permissions métier ;
- le Responsable informatique ne peut pas modifier la gouvernance, les droits métier ou financiers, ni révoquer un gestionnaire ;
- le compte personnel reste sous le contrôle de son titulaire ; les interventions de support ne doivent pas permettre l'usurpation de son identité ;
- les interventions techniques sensibles sont limitées au besoin nécessaire et journalisées.

Le modèle de données et les politiques d'autorisation devront donc séparer explicitement les permissions d'administration technique de l'espace, les permissions métier et les droits de gouvernance réservés au Président.


### Règle définitive de répartition des quatre fonctions — validée par l'utilisateur

Les quatre responsabilités applicatives de gouvernance et d'administration dans Archery Manager sont requises pour chaque espace Organisation et Fédération : **Président, Secrétaire, Trésorier et Responsable informatique**. Elles doivent être attribuées nominativement, mais elles ne nécessitent pas quatre titulaires différents. Le cumul Secrétaire avec la présidence, la trésorerie ou la responsabilité informatique est autorisé, sous réserve de conserver au moins deux personnes distinctes pour l'ensemble des quatre fonctions.

Les contraintes de répartition sont impératives :
- **Président** : une seule personne exerce la présidence de l'entité. Le Président dispose de tous les droits fonctionnels, financiers et administratifs dans le périmètre de son entité.
- **Trésorier** : son titulaire doit obligatoirement être une personne différente du Président.
- **Responsable informatique** : son titulaire doit obligatoirement être une personne différente du Président.
- **Secrétaire** : cette fonction peut être exercée par le Président ou par une autre personne.
- **Cumul Trésorier / Responsable informatique** : autorisé ; une même personne autre que le Président peut exercer les deux fonctions.
- Tout autre cumul est possible dès lors qu'il respecte les contraintes ci-dessus et que chaque fonction est attribuée explicitement.

Il doit donc toujours y avoir **au moins deux personnes physiques distinctes** parmi les titulaires des quatre fonctions. Une seule personne ne peut jamais cumuler les quatre fonctions. Selon les cumuls retenus, les quatre fonctions peuvent être réparties entre deux, trois ou quatre personnes (ou davantage si des fonctions supplémentaires sont attribuées).

Le contrôle de ces contraintes est effectué côté serveur à chaque nomination, modification, transfert ou révocation. Une opération qui laisserait le Président sans titulaire, qui attribuerait le Trésorat ou la responsabilité informatique au Président, ou qui laisserait les quatre fonctions exercées par une seule personne doit être refusée. Le seuil de continuité de gouvernance est celui de deux personnes distinctes couvrant les quatre fonctions, et non de quatre gestionnaires distincts.

 
## 14. Deux référentiels indépendants : dirigeants statutaires et responsabilités applicatives

Le modèle conceptuel doit séparer les fonctions statutaires de l'entité et les responsabilités applicatives Archery Manager. Les intitulés identiques ne doivent pas créer de relation automatique entre ces deux dimensions.

### Entités conceptuelles à prévoir

- `entity_statutory_officer_terms` (nom conceptuel) : entité, personne physique, intitulé de fonction statutaire, dates de début et de fin, statut du mandat, source de l'information et référence éventuelle à un justificatif. Les fonctions et contrôles applicables dépendent des statuts et du régime de l'entité ; aucune composition universelle ne doit être codée en dur.
- `entity_application_role_assignments` (nom conceptuel) : entité, compte personnel, responsabilité applicative, périmètre, dates d'effet, état, auteur de l'attribution et historique. Cette table porte les rôles Président, Secrétaire, Trésorier et Responsable informatique propres à Archery Manager et leurs contraintes de cumul validées.
- Les deux référentiels peuvent référencer la même personne physique, mais l'un ne doit jamais créer, révoquer ou modifier automatiquement une attribution de l'autre.

Les autorisations effectives sont calculées uniquement à partir des attributions applicatives, des permissions explicites et de leur périmètre. La qualité de dirigeant statutaire n'est pas, à elle seule, une permission d'accès. Les contrôles de conformité statutaire, lorsqu'ils sont proposés, constituent un service distinct et configurable, qui ne remplace pas l'avis juridique ni les statuts de l'entité.


### Droits opérationnels du Secrétaire — règle validée

Le modèle d'autorisation doit accorder au Secrétaire l'ensemble des permissions fonctionnelles et métier non financières de l'entité, à l'exception des opérations de révocation. Le Secrétaire peut consulter tous les domaines, y compris les données financières en lecture seule, mais ne peut exécuter aucune opération financière. Il ne peut attribuer, modifier ou retirer les rôles et permissions, ni exercer les prérogatives de gouvernance réservées au Président. L'administration technique complète de l'application relève du Responsable informatique ; une intervention technique du Secrétaire nécessite une autorisation explicite du Président.
## 12. Suppléance des responsabilités et délégation présidentielle — exigences conceptuelles validées

Le modèle doit représenter séparément le titulaire d'une fonction, la personne habilitée à assurer sa suppléance et, pour la Présidence, la délégation temporaire d'exercice des pouvoirs.

### Objets conceptuels à prévoir

- `entity_role_continuity_assignments` : entité, fonction couverte, compte/personne titulaire, compte/personne suppléant, périmètre de permissions de suppléance, état, dates d'effet et de fin, auteur de la désignation et historique. Une attribution distincte est enregistrée pour chaque fonction à couvrir.
- `presidential_delegations` : entité, Président titulaire, Vice-président désigné, état (préparée/active/terminée/révoquée selon le workflow final), motif ou contexte, auteur de l'activation, dates d'activation et de fin, motif de fin et historique.
- `entity_governance_events` : événements de nomination du Vice-président, changement de suppléant, activation/fin de délégation, démission, élection, succession et opérations de récupération.
- L'historique de fin de délégation doit distinguer la reprise par le Président titulaire, l'enregistrement d'une nouvelle présidence après rapprochement des deux signalements indépendants du Président sortant et du Secrétaire, et la décision motivée de l'équipe centrale.

Ces noms sont conceptuels et pourront être normalisés lors du schéma relationnel final. Les événements d'audit doivent permettre d'identifier le compte et la personne physique ayant réellement effectué chaque opération, ainsi que le fait qu'elle agissait éventuellement en qualité de suppléant ou de Vice-président délégué.

### Règles de données et d'autorisation

- Chaque Organisation et Fédération doit disposer d'un Vice-président nominativement désigné dans l'application dès le début de son fonctionnement.
- La désignation du Vice-président ne lui donne pas, à elle seule, les droits présidentiels complets.
- Une délégation active donne au Vice-président les droits du Président dans l'entité, sauf le droit de révoquer, suspendre ou réduire les droits du Président.
- La délégation ne modifie pas le titulaire de la Présidence et ne vaut pas succession.
- Le nouveau Président issu d'une élection/désignation régulière reçoit tous les droits présidentiels après rapprochement et vérification des signalements indépendants du Président en fonction (sortant) et du Secrétaire ; l'enregistrement de la nouvelle présidence clôture la délégation antérieure. Un nouveau Vice-président doit être désigné pour la nouvelle présidence.
- Pour chaque fonction, une personne suppléante distincte du titulaire doit être habilitée à assurer la continuité. Les habilitations sont explicites, datées, limitées à l'entité et historisées. Le cumul de plusieurs suppléances par une même personne est possible uniquement si chacune est attribuée explicitement et respecte les règles de séparation des responsabilités.
- Le serveur calcule les droits effectifs en fonction des attributions actives et des délégations en cours. Les champs de rôle ou de délégation envoyés par le client ne sont jamais considérés comme une preuve d'autorisation.

La procédure exceptionnelle de récupération par Archery Manager doit permettre de traiter le cas où le Président ne peut pas activer lui-même la délégation. Le Vice-président ne peut jamais s'auto-promouvoir ni activer seul ses propres droits présidentiels.

## 13. Alerte de l'entité et activation exceptionnelle de la délégation présidentielle — exigence validée

Le Secrétaire, le Trésorier ou le Responsable informatique de l'entité sont chacun habilités à transmettre cette alerte au nom de l'entité. Cette faculté de signalement ne leur confère aucun droit d'activer eux-mêmes la délégation. Le modèle doit permettre d'enregistrer une alerte provenant directement de l'entité concernée et utilisée pour demander l'activation exceptionnelle de la délégation au Vice-président désigné lorsque le Président ne peut pas agir lui-même. L'activation est effectuée par un acteur habilité de l'équipe centrale Archery Manager, jamais par auto-attribution du Vice-président.

Les données d'audit doivent relier l'alerte à l'entité, à son auteur et à son canal d'origine, consigner les vérifications de provenance et de légitimité, le motif, la décision, l'acteur central, le Vice-président bénéficiaire, le Président titulaire, les dates de début et de fin ainsi que les événements intervenus pendant la délégation. Les données de l'alerte et les justificatifs éventuels sont soumis à une politique de conservation et d'accès restreint. Le workflow détaillé et les règles de fin de délégation restent à définir.


### Canaux de réception et journal des faits — exigence validée

Le système doit prendre en charge deux canaux de réception de l'alerte : (1) une fonction dédiée dans l'espace sécurisé de l'entité, accessible aux comptes personnels du Secrétaire, du Trésorier et du Responsable informatique ; (2) une transmission directe à l'équipe centrale Archery Manager par une voie de contact directe, y compris hors de l'application. Les deux canaux alimentent un même dossier d'alerte ou sont consignés dans un registre central équivalent. Celui-ci conserve les faits et circonstances rapportés, l'identité et le rattachement de l'émetteur, le canal et les horodatages, les éléments justificatifs éventuels, les vérifications de provenance et de légitimité, la décision motivée, l'acteur central et les suites données. Les accès à ces informations et leur durée de conservation devront être définis de manière restrictive.

### Notifications et journal de remise de la délégation présidentielle — exigence validée

### Notification de tout bénéficiaire d'une délégation — exigence validée

Le modèle doit permettre de notifier personnellement toute personne bénéficiaire d'une délégation de pouvoirs ou de droits, quelle que soit sa fonction, son entité ou son périmètre. La notification est liée à l'événement d'attribution et conserve le bénéficiaire, la nature et le périmètre de la délégation, la date de prise d'effet, le canal, les horodatages et l'état d'envoi/remise lorsqu'il est disponible. Cette notification est informative : aucune acceptation, confirmation, réponse ou action du bénéficiaire n'est requise. L'effet des droits découle de la décision d'attribution enregistrée et ne dépend pas de la lecture ou de la réponse du bénéficiaire. Les notifications spécifiques au Président titulaire lors de l'activation ou de la fin de sa délégation restent également représentées.

Le modèle doit permettre de notifier le Président titulaire dès que possible après l'activation exceptionnelle d'une délégation, puis de lui notifier la fin de cette délégation. L'impossibilité de joindre le Président au moment de l'activation ne doit pas retarder ni empêcher l'activation décidée par l'équipe centrale après vérification.

Pour l'activation comme pour la fin de délégation, le modèle prévoit deux notifications déclenchées simultanément au Président titulaire : une notification dans son espace personnel Archery Manager et un courriel à son adresse enregistrée. Chaque envoi est représenté séparément et relié à la délégation et à l'événement de gouvernance correspondant. Chaque trace conserve le destinataire, le type d'événement, le canal, la référence ou le contenu du message, les horodatages de préparation et d'envoi ainsi que l'état de remise lorsqu'il est disponible. En cas d'échec d'envoi du courriel, le système planifie trois nouvelles tentatives automatiques après l'envoi initial : 15 minutes, 2 heures, puis 24 heures après l'échec initial. Chaque tentative conserve son numéro, son horodatage et son résultat. Après la troisième tentative, les envois automatiques cessent et un incident est transmis à l'équipe centrale pour vérification humaine des coordonnées et tentative de contact par un autre moyen. La notification dans l'application est indépendante de cette séquence. Les échecs sont historisés et ne modifient pas l'état de la délégation : ils ne bloquent ni son activation ni sa fin. La politique de conservation des traces reste à définir.

### Cycle de fin et prolongation de la délégation présidentielle — exigences validées

Le modèle doit représenter trois modes de fin de délégation : (1) fin initiée par le Président titulaire lorsqu'il reprend ses fonctions ; (2) maintien de la délégation au-delà de la date initialement prévue, sans nouvelle demande ni approbation périodique, jusqu'à notification officielle de fin ; (3) fin décidée par l'équipe centrale Archery Manager après vérification et décision motivée.

Chaque fin ou prolongation doit être un événement historisé, lié à la délégation et comprenant le mode, l'auteur ou le déclencheur automatique, les horodatages, le motif lorsqu'il est applicable et les changements d'autorisations effectifs. Le modèle doit conserver la date de fin prévue et la date de fin effective. La notification au Président de la fin est liée à cet événement et son état de remise est conservé.

Pour une demande de prolongation, le modèle doit enregistrer deux signalements indépendants adressés directement à Archery Manager : l'un du Secrétaire de l'entité, l'autre du Vice-président bénéficiaire. Chaque signalement conserve l'identité et le rôle de l'émetteur, le canal, les horodatages, la durée souhaitée, les motifs et les éléments communiqués. Le système doit permettre de rapprocher les deux signalements, de consigner leur concordance ou leurs divergences, les vérifications, les compléments demandés et la décision finale. Les signalements ne constituent pas une prolongation en eux-mêmes ; le Vice-président ne peut pas prolonger seul ses propres droits. La date prévue à l'activation est une échéance indicative de suivi, sans effet extinctif. La délégation reste active jusqu'à notification officielle de fin ; aucune demande, aucun signalement renouvelé et aucune approbation périodique ne sont requis pour son maintien. La décision d'autoriser ou de refuser la prolongation relève de l'équipe centrale Archery Manager, après rapprochement des deux signalements indépendants, vérification de leur concordance et examen des motifs et éléments communiqués. Cette compétence centrale est couverte par au moins deux personnes nominativement habilitées, selon le principe de redondance : un titulaire et un suppléant. L'un ou l'autre peut instruire et prendre la décision dans le cadre de son habilitation ; une décision conjointe n'est pas obligatoire. Le Vice-président bénéficiaire ne décide pas de sa propre demande. Le modèle conserve le décideur, les contrôles, les motifs, la durée accordée ou le refus, la date d'effet et l'historique de la décision. Les sept critères précédemment définis constituent des éléments de contrôle en cas de réexamen par l'équipe centrale ; ils ne sont pas des conditions de renouvellement périodique et ne limitent pas la continuité des droits déjà actifs. En cas de divergence, de doute ou de dossier incomplet, l'équipe centrale demande les vérifications ou compléments nécessaires. Ces vérifications n'interrompent pas les droits déjà actifs : la délégation reste en vigueur jusqu'à notification officielle de sa fin.

### Signalements séparés lors du renouvellement du bureau — exigence validée

Le modèle doit permettre d'enregistrer deux signalements indépendants à Archery Manager lors d'un renouvellement ou d'une modification du bureau : l'un effectué par le Président en fonction, l'autre par le Secrétaire de l'entité. Lorsque le Président exerce également la fonction de Secrétaire, la seconde confirmation indépendante est demandée, dans cet ordre de priorité, au Secrétaire adjoint, puis au Trésorier, puis au Trésorier adjoint. Le déclarant secondaire doit toujours être une personne distincte du Président. Si aucun de ces titulaires n'est disponible et habilité, le dossier reste en attente d'une procédure de régularisation et la nouvelle présidence n'est pas enregistrée automatiquement. Chaque signalement conserve l'entité concernée, l'identité et le rôle de l'émetteur, la date et le canal de réception, la composition du bureau déclarée et l'identité du nouveau Président ou du Président reconduit.

Les deux déclarations doivent pouvoir être rapprochées et leur concordance vérifiée avant confirmation de la nouvelle présidence. Les registres physiques correspondants sont `organization_board_change_cycles`, `organization_board_change_reports` et `organization_board_change_events` : le premier conserve le cycle et la composition confirmée, le deuxième chaque déclaration indépendante immuable, et le troisième l'historique append-only des réceptions, rapprochements et divergences. Le modèle conserve le résultat des contrôles, les éventuelles divergences et demandes de complément, la décision d'enregistrement, son auteur et sa date. L'enregistrement de la nouvelle présidence ne modifie pas automatiquement les nominations et permissions applicatives : le nouveau Président ou le Président reconduit peut décider de les conserver ou de les modifier. Toute modification effective des attributions et droits est enregistrée séparément dans l'historique de gouvernance et d'audit.

## 14. Règles générales de délégation des pouvoirs et des tâches — exigences conceptuelles validées

Le modèle doit représenter le Président comme l'autorité qui établit, modifie et clôt les délégations temporaires de pouvoirs, de droits ou de tâches au sein de son entité. Chaque délégation est nominative et définit un bénéficiaire ainsi qu'un périmètre précis, dans le respect des responsabilités, des habilitations et de la séparation des fonctions. Une délégation ne comporte pas de durée prédéfinie ni de renouvellement périodique : elle reste active jusqu'à sa modification ou sa clôture par le Président. Le modèle distingue la redondance fonctionnelle permanente, qui garantit la couverture de chaque fonction par une autre personne habilitée, de la délégation temporaire décidée par le Président, qui organise l'exercice effectif des pouvoirs, droits ou tâches concernés. Les règles de réservation des opérations financières demeurent applicables ; une délégation ne peut pas étendre les habilitations financières autorisées. Le modèle doit historiser l'auteur et la date de création, le bénéficiaire, le périmètre, chaque modification, la clôture, les notifications et les opérations réalisées dans le cadre de la délégation. Le bénéficiaire est informé sans devoir accepter ni effectuer de démarche.
