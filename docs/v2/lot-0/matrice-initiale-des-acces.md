# Archery Manager V2 — matrice initiale des accès (proposition)

Date : 24 décembre 2026  
État : **proposition à valider**  
Branche : `feature/v2-lot0-foundation`

Cette matrice traduit les décisions fonctionnelles déjà exprimées en frontières d'accès initiales. Elle ne constitue pas encore les politiques PostgreSQL RLS finales.

## 1. Identité et attribution des rôles

- Une personne possède un compte personnel unique.
- Aucun identifiant partagé n'est créé pour une Organisation ou une Fédération.
- Chaque responsable se connecte avec son propre compte nominatif.
- Un compte peut cumuler plusieurs rôles dans plusieurs périmètres.
- Un rôle institutionnel est toujours rattaché à une Organisation ou une Fédération précise.
- Les rôles sont attribués par un responsable habilité de l'entité concernée.
- Le Président doit obligatoirement disposer d'un accès de gestion nominatif. Le Trésorier et le Responsable informatique doivent chacun être distincts du Président, mais peuvent être la même personne ; le Secrétaire peut être le Président ou une autre personne. Les quatre fonctions doivent être couvertes par au moins deux personnes distinctes.
- Le Président titulaire, ou le Vice-président pendant une délégation présidentielle active, peut révoquer l'accès de gestion d'un autre gestionnaire ; le motif est obligatoire et l'opération est historisée.
- Aucun gestionnaire ne peut révoquer, suspendre ou réduire les droits du Président titulaire ; cette interdiction s'applique également au Vice-président délégué.
- Une révocation volontaire décidée par le Président qui ferait passer sous le seuil minimal de deux personnes distinctes est bloquée jusqu'à l'acceptation et l'activation d'un remplaçant.
- La perte effective de qualité d'adhérent entraîne néanmoins la révocation automatique de l'accès de cette personne, même si le seuil tombe temporairement sous le minimum de deux personnes distinctes.
- Les actions sont journalisées avec l'identité de la personne qui les a réellement effectuées.
- La création d'un compte ne confère pas automatiquement un rôle de responsable ou un accès à une entité.

## 2. Rôles applicatifs envisagés

| Rôle | Périmètre | Capacités de principe |
|---|---|---|
| Archer | Profil personnel | Gérer son profil, ses données, ses activités et ses feuilles personnelles ; gérer ses consentements de visibilité/contact |
| Président d'Organisation | Une Organisation déterminée | Tous les droits fonctionnels et administratifs dans cette Organisation, y compris gestion des accès et gouvernance |
| Collaborateur d'Organisation | Une Organisation déterminée | Accès limité aux fonctions explicitement déléguées |
| Président de Fédération | Une Fédération déterminée | Tous les droits fonctionnels et administratifs dans cette Fédération, domaines Information et Gestion compris |
| Responsable de Fédération — Gestion | Une Fédération déterminée | Gérer les affiliations, licences, catégories, tarifs et fonctions fédérales autorisées |
| Collaborateur de Fédération | Une Fédération déterminée | Accès limité aux fonctions explicitement déléguées |
| Administrateur Archery Manager | Plateforme | Support et administration exceptionnels, selon autorisations dédiées, avec traçabilité |
| Visiteur | Public | Consulter uniquement les contenus explicitement publiés ; aucun accès aux profils individuels |

Les services Information et Gestion d'une Fédération sont indépendants et peuvent être confiés au quotidien à des responsables distincts. Le Président conserve par défaut les droits sur les deux domaines. Les responsables secondaires et collaborateurs ne disposent que des permissions explicitement attribuées par le Président.

## 3. Matrice de visibilité par acteur

Légende :
- **Oui, périmètre propre** : données créées ou gérées par l'entité.
- **Oui, relation active** : accès lié à une affiliation ou adhésion actuellement valide.
- **Selon autorisation** : accès uniquement si un partage ou une permission explicite le permet.
- **Public uniquement** : éléments expressément publiés.
- **Non** : aucun accès normal.

| Ressource | Archer propriétaire | Organisation active | Fédération active | Autre Archer | Visiteur |
|---|---|---|---|---|---|
| Profil personnel courant | Oui | Oui, dossier complet des archers affiliés | Oui, dossier complet des archers affiliés à cette fédération | Selon autorisation globale de l'Archer | Non |
| Coordonnées privées | Oui | Oui, si affiliation active et besoin métier | Oui, si affiliation fédérale active et besoin métier | Selon autorisation explicite | Non |
| Informations médicales d'urgence | Oui | Personnes autorisées ayant besoin d'en connaître pour la sécurité | Personnes autorisées ayant besoin d'en connaître pour la sécurité | Non | Non |
| Activités personnelles | Oui | Non | Non | Non | Non |
| Feuilles personnelles d'entraînement | Oui | Non | Non | Non | Non |
| Feuilles créées par une Organisation | Selon droits de participant et état | Oui, gestionnaire propriétaire | Selon autorisation de consultation de l'Organisation | Non | Non |
| Feuilles créées par une Fédération | Selon droits de participant et état | Non, sauf permission expresse applicable | Oui, gestionnaire propriétaire | Non | Non |
| Résultats officiels publiés | Oui, ses résultats | Oui, périmètre de l'événement organisé | Oui, périmètre fédéral | Selon publication | Selon publication |
| Données de gestion des adhésions | Ses informations et états qui le concernent | Oui, sa propre Organisation | Non, sauf informations fédérales nécessaires | Non | Non |
| Paiements Archer → Organisation | Ses propres états | Oui, sa propre Organisation | Non | Non | Non |
| Remises Organisation → Fédération | Non | Oui, sa propre Organisation | Oui, sa Fédération | Non | Non |
| Contenus publics | Oui | Oui | Oui | Oui | Oui |

Cette matrice est volontairement conservatrice. Les accès exceptionnels de support, les obligations légales de conservation et les consultations historiques seront précisés dans des règles séparées.

## 4. Fin d'une relation et accès historiques

### Fin d'adhésion Archer–Organisation
- L'Organisation perd immédiatement l'accès courant au dossier complet de l'Archer.
- Elle conserve uniquement les informations historiques nécessaires et légalement justifiées, avec accès restreint.
- Les autres Organisations auxquelles l'Archer reste affilié ne sont pas affectées.
- La relation passée ne donne pas un droit permanent de contacter l'Archer.

### Fin d'affiliation Archer–Fédération
- La Fédération perd l'accès courant au dossier complet, hors informations explicitement autorisées.
- Elle peut conserver les éléments historiques nécessaires : affiliation, licence, résultats, classifications et Score Cards, sous accès restreint.
- Le numéro de licence est réservé pour un éventuel retour selon les règles fédérales.

### Fin de relation Organisation–Fédération
- La Fédération perd les droits opérationnels courants sur l'Organisation.
- L'historique de l'affiliation et les éléments légalement nécessaires restent conservés avec accès restreint.
- La suspension temporaire et la radiation définitive sont des états distincts.

## 5. Règles transversales

1. **Deny by default :** tout accès non explicitement accordé est refusé.
2. **Contrôle serveur et RLS :** les pages, Server Actions, Route Handlers, requêtes PostgreSQL et politiques Storage appliquent les mêmes frontières.
3. **Séparation visibilité/contact :** rendre un champ visible n'accorde pas automatiquement le droit de contacter ; inversement, un canal de contact ne révèle pas les coordonnées privées.
4. **Séparation profil/résultats :** publier un résultat ne publie pas le profil complet de l'Archer.
5. **Verrous de feuille :** les verrous manuels de consultation/édition sont indépendants ; ils ne peuvent pas annuler les restrictions de cycle de vie d'un document officiel finalisé.
6. **Données médicales :** stockage séparé, accès nominativement limité, journalisation des consultations sensibles.
7. **Support plateforme :** accès exceptionnel, justifié, limité dans le temps lorsque possible et journalisé ; pas de consultation générale de tous les dossiers par défaut.
8. **Aucune confiance dans les données du client :** l'identifiant d'utilisateur, le rôle, l'organisation ou la fédération envoyés par le navigateur ne sont jamais suffisants pour autoriser une opération.

## 6. Points à arbitrer avant les politiques RLS

1. Liste exacte des rôles délégués dans une Organisation et une Fédération, et détail des permissions associées.
2. Permissions détaillées d'attribution des rôles secondaires et procédure opérationnelle de récupération lorsqu'il n'existe plus de Président actif.
3. Définition des données historiques conservables par chaque entité et durées applicables.
4. Accès d'urgence aux informations médicales : personnes habilitées, justification, durée et journalisation.
5. Modalités d'accès exceptionnel du support Archery Manager.

Aucune politique RLS de production ne doit être générée à partir de cette matrice avant validation des périmètres et exceptions.


## 7. Perte de qualité d'adhérent d'un gestionnaire

- La fin effective de l'adhésion retire automatiquement l'accès de gestion lié à cette adhésion ; le compte personnel et les autres rôles de la personne ne sont pas supprimés.
- Si l'entité compte alors moins de deux personnes distinctes couvrant les quatre fonctions, son état devient « Gouvernance à régulariser ».
- Le Président et les gestionnaires restants sont alertés.
- Les opérations sensibles de gouvernance sont temporairement bloquées ; les autres fonctions restent accessibles selon les permissions existantes.
- L'état de régularisation est levé dès qu'un nouvel adhérent a accepté son invitation et que son accès est actif.
- Cette règle s'applique séparément à chaque Organisation et Fédération : la perte d'adhésion dans l'une ne modifie pas les accès dans les autres.


## 8. Création et vérification des Organisations et Fédérations — règle validée

### Organisation
- Création possible en brouillon par une personne disposant d'un compte personnel.
- Le créateur dispose d'un espace de préparation et d'un rôle de responsable principal provisoire.
- L'Organisation n'est pas présentée comme vérifiée et ne peut pas utiliser les fonctions réservées aux Organisations vérifiées, notamment initier une affiliation fédérale.
- Après le processus de vérification défini dans une version ultérieure, la fiche passe à « Vérifiée » ou la demande est refusée avec motif.

### Fédération
- Une fiche Fédération peut être préparée en brouillon.
- L'activation de l'espace Fédération et des services Information/Gestion est conditionnée à l'état fonctionnel « Vérifiée » ; les modalités administratives permettant d'atteindre cet état seront définies dans une version ultérieure.
- Avant approbation, le créateur reste demandeur et ne dispose pas de droits de gestion fédérale actifs. Après approbation, il devient le premier responsable principal.

### États indépendants
Le statut « Vérifiée » est distinct du statut d'activité (active, suspendue, clôturée) et des affiliations. Une Organisation peut être vérifiée sans être affiliée à une Fédération ; la suspension d'une affiliation ne retire pas sa vérification. Les justificatifs, contrôles détaillés, délais et voies de réexamen sont reportés à une version ultérieure.


## 9. Droits du Président et délégation — règle validée

- Le Président dispose par défaut de l'ensemble des permissions fonctionnelles et administratives de son entité, y compris les domaines Information et Gestion pour une Fédération.
- Ces droits sont limités à l'entité concernée et ne donnent aucun accès à une autre entité ni aux fonctions d'administration globale d'Archery Manager.
- Les autres gestionnaires et collaborateurs disposent uniquement des permissions explicitement attribuées par le Président, au moyen de profils de mission et/ou de permissions individuelles.
- Les prérogatives présidentielles peuvent être exercées par le Vice-président pendant une délégation active ; celui-ci ne peut toutefois jamais révoquer, suspendre ou réduire les droits du Président titulaire.
- Le Responsable informatique reçoit les droits d'administration technique de l'application définis pour cette fonction. Les autres fonctions ne confèrent pas de droits techniques par elles-mêmes.
- Les permissions sensibles sont explicites pour les personnes autres que le Président. Toute modification de droits est journalisée.
- Le contrôle effectif est réalisé côté serveur, selon l'entité, l'adhésion active, le rôle, les permissions et l'état de gouvernance.


## 10. Architecture technique des permissions — cadre validé, catalogue à construire

Le modèle d'autorisation combine trois niveaux :

| Niveau | Question traitée | Exemple |
|---|---|---|
| Rôle | Quelle fonction la personne exerce-t-elle dans cette entité ? | Président, responsable Gestion, collaborateur |
| Permission | Quelle opération peut-elle effectuer ? | Consulter, créer, modifier, valider, publier, exporter |
| Périmètre | Sur quelle entité ou quel domaine s'applique le droit ? | Organisation A, Fédération B, domaine Licences |

Principes :
- Une attribution de rôle est toujours rattachée à une entité précise.
- Les permissions peuvent être accordées via un profil de mission et ajustées individuellement.
- Les permissions effectives sont contrôlées côté serveur ; le navigateur ne peut pas s'accorder un rôle ou une permission.
- Le refus est appliqué par défaut en l'absence d'autorisation explicite.
- Le Président dispose de tous les droits fonctionnels et administratifs de son entité ; les prérogatives de gouvernance réservées au Président ne sont pas délégables.
- Les permissions ne traversent jamais automatiquement les périmètres Organisation/Fédération.
- Les contrôles doivent être cohérents entre services serveur, Server Actions, Route Handlers, PostgreSQL RLS et Storage.

Le catalogue précis des permissions et les profils de mission restent à définir domaine par domaine. Cette matrice reste une proposition de travail et ne doit pas encore être utilisée pour générer les politiques RLS de production.


## 11. Catalogue initial des permissions d'une Organisation — proposition à arbitrer

Le catalogue ci-dessous constitue une base fonctionnelle. Il ne donne aucun droit automatiquement aux gestionnaires secondaires : les permissions sont attribuées par le Président, individuellement ou au moyen d'un profil de mission. Le Président conserve tous les droits fonctionnels et administratifs de l'Organisation.

| Domaine | Permissions proposées |
|---|---|
| Adhérents et dossiers | Consulter la liste ; consulter un dossier ; créer un adhérent ; modifier un dossier ; gérer les adhésions et leurs périodes ; enregistrer une sortie/radiation ; exporter la liste |
| Finances — cotisations et paiements | Opérations et gestion financière réservées au Président et au Trésorier : consulter, définir les tarifs et cotisations, enregistrer les paiements, corriger les écritures avec historique, suivre les impayés et effectuer les exports financiers. Le Secrétaire peut consulter les informations financières en lecture seule et effectuer toutes les opérations métier non financières, sauf révocation ; aucun autre gestionnaire ou collaborateur ne reçoit de droits financiers opérationnels. |
| Affiliations et licences | Consulter les affiliations ; préparer/transmettre une demande d'affiliation ou de licence ; suivre les demandes et renouvellements ; consulter les statuts fédéraux ; transmettre les informations nécessaires à la Fédération |
| Activités et parcours | Créer/modifier/annuler un entraînement ; gérer les participants ; créer/modifier un parcours et ses cibles ; gérer les inscriptions ; clôturer une activité |
| Feuilles de marque et résultats | Créer/attribuer les feuilles ; consulter les feuilles de l'Organisation ; saisir ou corriger selon les règles de cycle de vie ; contrôler les feuilles ; finaliser les résultats d'une activité non officielle ; exporter |
| Compétitions organisées | Créer/configurer un événement ; gérer inscriptions et pelotons ; affecter les marqueurs ; suivre les feuilles ; valider et publier les résultats officiels selon les règles dédiées |
| Communication et contenus | Rédiger/modifier une actualité ; gérer calendrier ; publier/dépublier ; gérer photos et galerie ; envoyer une communication aux adhérents |
| Documents et ressources | Déposer/consulter/remplacer des documents ; gérer les documents internes ; publier des documents publics |
| Paramètres de l'Organisation | Consulter/modifier la fiche ; gérer les préférences et paramètres fonctionnels ; gérer les modèles et valeurs propres à l'Organisation |
| Gestion des accès | Consulter les gestionnaires ; consulter les permissions ; inviter un adhérent (sous réserve du pouvoir réservé au Président) ; attribuer/modifier les permissions déléguées dans les limites autorisées |
| Exports et statistiques | Consulter les tableaux de bord ; produire des statistiques ; exporter les listes, états et résultats autorisés |

### Granularité des permissions

Chaque permission devra être atomique et distinguer au minimum :
- lecture/consultation ;
- création ;
- modification ;
- suppression ou archivage ;
- validation/finalisation ;
- publication/dépublication ;
- export ;
- administration des paramètres ou accès.

Toutes ces actions ne sont pas pertinentes pour chaque domaine : le catalogue technique précisera les combinaisons utiles, sans créer artificiellement une permission pour chaque verbe dans tous les cas.

### Règle financière validée — Organisations et Fédérations

Toutes les opérations financières d'une Organisation ou d'une Fédération sont réservées au Président et au Trésorier de l'entité concernée. Lorsque la délégation présidentielle est active, le Vice-président désigné peut également les exercer au titre des pouvoirs présidentiels délégués. Cette règle s'applique séparément à chaque entité.

Le périmètre financier comprend notamment la consultation des cotisations, tarifs, paiements et impayés ; la définition des tarifs et cotisations ; l'enregistrement des paiements reçus ou versés ; les corrections et régularisations avec historisation ; le suivi des sommes dues et encaissées ; ainsi que les états, rapports et exports financiers. Il comprend également toute autre opération ayant un effet sur les fonds, créances, dettes ou écritures de l'entité.

Le Président et le Trésorier sont les titulaires des permissions financières opérationnelles ; le Vice-président les exerce également pendant une délégation présidentielle active, au titre des pouvoirs du Président. Le Secrétaire bénéficie de tous les droits opérationnels non financiers et d'une permission de consultation financière en lecture seule. Aucun autre gestionnaire, responsable de domaine ou collaborateur ne peut recevoir de permission financière opérationnelle, ni directement, ni par profil de mission, ni par délégation individuelle. Le Président conserve ses droits financiers par défaut ; le Trésorier reçoit les droits financiers opérationnels attachés à sa fonction. Les permissions financières opérationnelles sont exclues des profils génériques de mission.

Cette restriction ne donne pas au Trésorier les prérogatives de gouvernance réservées au Président. Les deux fonctions restent distinctes : le Trésorier exerce les opérations financières au titre de sa fonction, tandis que les pouvoirs de gouvernance sont exercés par le Président ou, pendant une délégation active, par le Vice-président dans les limites définies.

### Garde-fous proposés

- Les droits sur les cotisations et paiements ne donnent pas accès aux fonctions de gouvernance.
- La correction d'un paiement déjà enregistré doit conserver l'ancienne valeur et son historique.
- La finalisation/publication des résultats officiels suit les règles propres aux compétitions ; elle ne doit pas être confondue avec la simple saisie d'une feuille.
- La publication d'un contenu ne rend jamais publics les dossiers d'adhérents.
- Les permissions de gestion des accès ne permettent pas de révoquer le Président ni de contourner le pouvoir exclusif de révocation présidentielle.
- Les accès aux informations médicales d'urgence ne sont pas inclus dans un profil générique ; ils feront l'objet d'autorisations spécifiques et restreintes.
- La suppression définitive des données et les opérations financières sensibles pourront exiger une confirmation renforcée.

Le catalogue Organisation reste une proposition pour les autres domaines. La restriction financière ci-dessus est, elle, une règle fonctionnelle validée et s'applique également aux Fédérations.


### Précision validée — périmètre exclusif du Trésorier

Le Trésorier n'a accès qu'au domaine financier de l'entité pour laquelle il a été désigné. Sa fonction ne lui confère aucun accès aux autres domaines fonctionnels ou administratifs : adhérents et dossiers, affiliations et licences, activités et parcours, feuilles de marque et résultats, compétitions, communication, contenus, documents, paramètres ou gestion des accès. Un accès distinct ne peut lui être accordé que s'il détient par ailleurs un autre rôle nominatif autorisé dans cette entité.

Le domaine financier comprend l'ensemble des recettes et dépenses de l'entité, notamment :
- cotisations des membres et suivi des sommes dues ou réglées ;
- encaissement des frais de participation des archers externes aux concours organisés par l'entité ;
- achats effectués par l'entité et suivi des dépenses correspondantes ;
- encaissement des subventions, donations et autres contributions reçues ;
- remboursements dus aux archers de l'entité ;
- participations de l'entité à des frais externes ;
- paiement des frais de fonctionnement : locations, hébergement et gestion de site web, abonnements à des applications ou journaux, licences informatiques ou autres licences, licence fédérale internationale le cas échéant ;
- toute autre recette, dépense, créance, dette, opération de trésorerie ou écriture financière de l'entité.

Le Président conserve tous les droits de l'entité, y compris l'accès complet au domaine financier. Le Trésorier reçoit les droits nécessaires à la gestion financière complète, mais aucun droit hors de ce domaine au titre de sa fonction. Aucun autre gestionnaire ou collaborateur ne peut accéder aux opérations, données, pièces ou exports financiers, ni directement, ni par profil de mission, ni par délégation.

Cette règle s'applique séparément et de manière identique à chaque Organisation et à chaque Fédération. Le seuil minimal applicable aux responsables applicatifs est de deux personnes physiques distinctes couvrant les quatre responsabilités applicatives, selon les règles de cumul validées ; le Trésorier compte comme l'une de ces personnes s'il est distinct du Président.


## 12. Fonctions minimales et matrice des droits — règle validée

Chaque Organisation et Fédération doit disposer d'au moins deux personnes distinctes couvrant les quatre fonctions : Président, Secrétaire, Trésorier et Responsable informatique. Les droits par défaut sont les suivants :

| Fonction | Consultation des domaines métier | Opérations financières | Opérations métier non financières | Administration de l'application | Attribution/modification des droits |
|---|---|---|---|---|---|
| Président | Tous les domaines | Tous les droits | Tous les droits | Tous les droits dans l'entité | Oui, par défaut seul |
| Secrétaire | Tous les domaines, y compris les finances en lecture seule | Aucune opération financière | Toutes les opérations métier non financières, sauf révocation ; ne peut attribuer/modifier/retirer les rôles et permissions | Pas d'administration technique générale ; intervention technique seulement sur autorisation explicite du Président | Non |
| Trésorier | Domaine financier uniquement | Tous les droits financiers, y compris finances des concours | Aucun droit au titre de cette fonction | Aucun droit au titre de cette fonction | Non |
| Responsable informatique | Aucun droit métier implicite | Aucun | Aucun | Gestion principale de l'application Archery Manager dans son périmètre | Non |

Le Secrétaire dispose par défaut de tous les droits opérationnels non financiers de l'entité, à l'exception des opérations de révocation. Il peut consulter tous les domaines, y compris les finances en lecture seule. Il ne peut attribuer, modifier ou retirer les rôles et permissions, prérogative réservée au Président. L'administration technique complète de l'application relève du Responsable informatique.

Par défaut, seul le Président attribue, modifie ou retire les droits des gestionnaires ; pendant une délégation présidentielle active, le Vice-président peut exercer ces pouvoirs, sauf à l'encontre du Président titulaire. Le Secrétaire ne peut administrer l'application que sur autorisation explicite du Président. Le Responsable informatique ne peut pas s'attribuer de droits métier ou modifier les droits des autres personnes. Les permissions financières restent réservées au Président et au Trésorier pour les opérations ; le Vice-président peut également les exercer pendant une délégation présidentielle active. Le Secrétaire peut uniquement les consulter. Aucun autre gestionnaire ne peut les exécuter.

Si une personne détient plusieurs fonctions distinctes, les droits sont cumulés uniquement en raison des attributions nominatives correspondantes ; aucun cumul n'est implicite. Les quatre fonctions minimales doivent rester attribuées nominativement et être exercées par au moins deux personnes physiques distinctes selon les règles de cumul : le Président est unique, le Trésorier et le Responsable informatique sont chacun distincts du Président, et le Secrétaire peut être le Président ou une autre personne. La perte d'une qualité d'adhérent ou l'indisponibilité d'un titulaire déclenche l'état « Gouvernance à régulariser » si elle rompt cette couverture minimale, jusqu'à son rétablissement.


### Clarification — consultation financière du Secrétaire

La réservation des opérations financières au Président et au Trésorier porte sur les fonctions permanentes ; pendant une délégation présidentielle active, le Vice-président exerce également les pouvoirs financiers du Président. Le Secrétaire bénéficie d'un droit de consultation des informations financières, sans droit de création, modification, validation, paiement, encaissement, remboursement ou export opérationnel financier. Cette consultation ne constitue pas une délégation de gestion financière.


## 12. Périmètre complet du Responsable informatique — règle validée

Le Responsable informatique est responsable de l'ensemble des aspects techniques de l'application Archery Manager dans son entité. Cela inclut l'administration technique des accès à l'espace (invitations et activation technique après autorisation, désactivation technique après décision ou événement métier, dépannage des comptes, authentification, connexions et sessions), la configuration technique, le fonctionnement, le diagnostic et le suivi des incidents, les intégrations et synchronisations, les opérations techniques de sauvegarde/restauration/import/export lorsqu'elles sont proposées, l'assistance aux utilisateurs et la coordination avec le support Archery Manager.

La séparation des responsabilités est impérative :
- Le Responsable informatique peut administrer techniquement un accès **uniquement après** que la personne a été autorisée selon les règles de gouvernance et d'adhésion ; il ne décide pas qui devient gestionnaire ou utilisateur autorisé.
- Il ne crée pas une identité personnelle à la place de l'utilisateur, ne prend pas le contrôle de son compte personnel et ne peut pas s'attribuer ou attribuer un rôle ou une permission métier.
- Il ne modifie pas les droits métier, financiers ou de gouvernance et ne révoque aucun gestionnaire.
- Les accès techniques à des données ou fonctions sensibles sont limités au strict besoin d'intervention et journalisés ; le titre de Responsable informatique ne donne pas un accès général aux dossiers métier.

Le Président demeure seul responsable de l'attribution, de la modification et du retrait des autorisations métier et des rôles de gestion, sous réserve des révocations automatiques déjà définies.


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

 
## 13. Séparation des rôles statutaires et des rôles applicatifs — règle validée

La présente matrice décrit exclusivement les **droits dans Archery Manager**. Les intitulés Président, Secrétaire, Trésorier et Responsable informatique désignent ici des responsabilités applicatives ; ils ne prouvent pas que leur titulaire occupe la fonction statutaire correspondante dans l'entité.

Les dirigeants statutaires sont enregistrés séparément, selon les statuts et le cadre applicable à l'entité. Une personne peut être dirigeant statutaire sans compte de gestion, ou disposer d'une responsabilité applicative sans porter la fonction statutaire homonyme. Aucun droit applicatif ne découle automatiquement d'un mandat statutaire et aucune attribution applicative ne modifie le mandat statutaire.

Les contrôles de cumul et de répartition exposés dans cette matrice (Président applicatif unique ; Trésorier et Responsable informatique applicatifs distincts du Président applicatif ; au moins deux personnes physiques distinctes) ne sont que des règles de sécurité et de fonctionnement de l'application. Ils ne doivent jamais être présentés comme une règle de droit associatif.


## 14. Droits opérationnels du Secrétaire — règle validée

Le Secrétaire peut effectuer par défaut toutes les opérations fonctionnelles et métier non financières dans l'entité, sauf les opérations de révocation. Il peut consulter l'ensemble des domaines, y compris les informations financières en lecture seule. Il ne peut réaliser aucune opération financière, révoquer un adhérent ou un gestionnaire, ni attribuer, modifier ou retirer les rôles et permissions. Les pouvoirs de gouvernance restent réservés au Président. L'administration technique complète de l'application relève du Responsable informatique ; toute intervention technique du Secrétaire nécessite l'autorisation explicite du Président.
## 8. Séparation des fonctions, droits de suppléance et délégation présidentielle — règles validées

Les droits applicatifs sont attribués à des personnes physiques nommément identifiées, dans une entité et pour une fonction déterminées. Chaque fonction possède un périmètre propre ; les droits ne sont pas mutualisés indistinctement. Le Président est l'exception : il dispose de tous les droits dans son entité.

| Fonction | Droits du titulaire | Continuité obligatoire |
|---|---|---|
| Président | Tous les droits fonctionnels, financiers, administratifs et de gouvernance de l'entité | Vice-président nominativement désigné dès le début ; droits présidentiels étendus uniquement lorsque la délégation est activée |
| Secrétaire | Toutes les opérations métier non financières sauf révocation ; consultation de tous les domaines, finances en lecture seule ; aucun pouvoir de modifier les rôles/permissions | Au moins une autre personne habilitée à assurer la suppléance de cette fonction |
| Trésorier | Toutes les opérations financières de l'entité, sans droits métier non financiers au titre de cette fonction | Au moins une autre personne habilitée à assurer la suppléance de cette fonction |
| Responsable informatique | Administration technique de l'application dans l'entité, sans droits métier/financiers ni gouvernance | Au moins une autre personne habilitée à assurer la suppléance de cette fonction |

La suppléance est attribuée nominativement et séparément du titre de titulaire. Elle confère les droits nécessaires à la continuité de la fonction, dans le seul périmètre de l'entité. Une personne peut couvrir plusieurs fonctions si chaque habilitation est explicite et si les règles de cumul restent respectées. Le système contrôle et signale l'absence de suppléant.

### Règles propres au Vice-président

- Chaque entité doit avoir un Vice-président désigné dans l'application dès le début de son fonctionnement.
- La désignation du Vice-président est permanente jusqu'à son remplacement ; elle ne vaut pas activation automatique des droits présidentiels.
- Lorsque le Président ne peut plus exercer ses fonctions, il active une délégation au Vice-président désigné.
- Pendant cette délégation, le Vice-président exerce tous les droits du Président dans l'entité, sauf le droit de révoquer, suspendre ou réduire les droits du Président.
- La délégation ne transfère pas le titre de Président. Elle est datée, historisée et prend fin explicitement.
- En cas de démission et après élection/désignation régulière, le nouveau Président reprend tous les droits présidentiels ; la délégation antérieure est clôturée et un Vice-président doit être désigné pour la nouvelle présidence.

La délégation présidentielle est une délégation temporaire d'exercice, distincte de la succession. Si le Président est incapable d'activer la délégation, la procédure exceptionnelle de récupération administrée par Archery Manager doit être utilisée ; le Vice-président ne peut pas s'auto-attribuer les droits présidentiels.

### Contrôles d'autorisation

Les droits effectifs sont calculés côté serveur à partir de la fonction, de l'habilitation de suppléance active, du périmètre, de la période de validité et, pour la Présidence, de l'état de la délégation. Toute activation, modification, expiration ou clôture est historisée. Aucun droit ne doit être obtenu par simple modification d'un profil ou d'une donnée envoyée par le navigateur.

## 9. Activation exceptionnelle de la délégation sur alerte de l'entité — règle validée

Si le Président ne peut pas activer lui-même la délégation, le Vice-président désigné ne peut pas s'accorder les droits présidentiels. **Sur alerte provenant directement de l'entité concernée**, l'équipe centrale Archery Manager active la délégation temporaire au Vice-président, après vérification de l'origine de l'alerte et de sa légitimité. L'activation est motivée, datée, attribuée à l'agent Archery Manager qui l'effectue et entièrement historisée. Les droits présidentiels sont accordés uniquement pendant la délégation active, avec l'interdiction absolue pour le Vice-président de révoquer, suspendre ou réduire les droits du Président titulaire. L'alerte peut être transmise par le Secrétaire, le Trésorier ou le Responsable informatique de l'entité. Ces personnes peuvent signaler l'indisponibilité, mais seule l'équipe centrale Archery Manager décide et procède à l'activation après vérification. Les modalités précises de vérification et de fin de délégation restent à détailler.


### Canaux d'alerte et traçabilité — précision validée

L'alerte peut être déposée depuis une fonction dédiée de l'espace de l'entité, après authentification personnelle du Secrétaire, du Trésorier ou du Responsable informatique, ou transmise directement à l'équipe centrale Archery Manager par une voie de contact directe. Dans les deux cas, l'identité et le rattachement de l'émetteur doivent être vérifiés. L'historique conserve les faits et circonstances rapportés, l'auteur, le canal, les dates et heures, les contrôles réalisés, la décision centrale et les suites données. La voie directe ne contourne jamais les contrôles ni l'obligation de traçabilité.

## 9. Notifications liées à l'activation exceptionnelle et à la fin de délégation — règle validée

## 8 bis. Notification de tout bénéficiaire d'une délégation — règle validée

Toute personne recevant une délégation de pouvoirs ou de droits doit être personnellement notifiée de l'attribution, de sa nature, de son périmètre et de sa date de prise d'effet. Cette notification est informative : aucune acceptation, confirmation, réponse ni action du bénéficiaire n'est requise. L'attribution des droits prend effet selon la décision enregistrée, sans attendre la lecture ou la réponse du bénéficiaire. La notification et son état d'envoi/remise sont historisés. Cette règle s'applique à toutes les délégations, indépendamment des notifications particulières prévues pour le Président titulaire.

| Événement | Destinataire | Règle d'accès / effet |
|---|---|---|
| Activation exceptionnelle de la délégation | Président titulaire | Notification dès que possible ; l'absence de remise immédiate ne bloque pas l'activation. |
| Fin de délégation | Président titulaire | Notification de confirmation de la fin et de la date de prise d'effet. |

La notification d'activation indique au minimum l'existence de la délégation, le Vice-président bénéficiaire, la date d'effet et le motif communiqué, sous réserve d'une transmission sécurisée. La notification de fin confirme la clôture de la délégation.

Pour l'activation comme pour la fin de délégation, deux notifications sont déclenchées simultanément à destination du Président titulaire : une notification dans son espace personnel Archery Manager et un courriel à son adresse enregistrée. Les événements sont historisés séparément par canal : destinataire, événement déclencheur, canal, date/heure de préparation et d'envoi, référence du message et état de remise lorsqu'il est disponible. En cas d'échec d'envoi du courriel, trois nouvelles tentatives automatiques sont effectuées après l'envoi initial : 15 minutes, 2 heures, puis 24 heures après l'échec initial. Après ces trois tentatives, les envois automatiques cessent et l'échec définitif est signalé à l'équipe centrale Archery Manager pour intervention humaine (vérification des coordonnées et tentative de contact par un autre moyen). La notification dans l'application reste indépendante des tentatives par courriel. Tout échec de remise est consigné et ne bloque ni l'activation ni la clôture de la délégation.

## 10. Modalités de fin de délégation présidentielle — règles validées

| Modalité | Acteur / déclencheur | Effet sur les droits |
|---|---|---|
| Reprise par le Président titulaire | Président titulaire, depuis son espace authentifié lorsqu'il reprend ses fonctions | Clôture explicite de la délégation et retrait des droits présidentiels temporaires du Vice-président. |
| Prise de fonction d'un nouveau Président | Après deux signalements indépendants du Président en fonction (sortant) et du Secrétaire, rapprochés et vérifiés par Archery Manager | Enregistrement de la nouvelle présidence, attribution des droits au nouveau Président et clôture de la délégation antérieure. |
| Décision centrale | Équipe centrale Archery Manager, après vérification et décision motivée | Clôture de la délégation et retrait des droits temporaires. |

La date initialement prévue à l'activation demeure un repère de suivi sans effet extinctif ; elle ne constitue pas une quatrième modalité de fin.

Toute fin, prolongation ou intervention centrale est historisée avec son auteur, sa date et heure, son motif et son effet sur les droits. Le Président titulaire est notifié de la fin dès que possible ; l'échec de remise est consigné mais ne bloque pas la clôture.

### Demande de prolongation — règle validée

- Le Secrétaire de l'entité et le Vice-président bénéficiaire adressent chacun un signalement distinct et indépendant à Archery Manager pour demander une prolongation de la délégation.
- Les deux signalements précisent la durée souhaitée et les motifs de la prolongation ; Archery Manager les rapproche, vérifie leur concordance et demande tout complément nécessaire.
- Les deux signalements, leurs auteurs, les dates, les canaux, les motifs, les contrôles et la décision finale sont historisés.
- Le maintien de la délégation ne dépend d'aucune demande, d'aucun signalement renouvelé ni d'aucune approbation périodique. Le Vice-président ne peut toutefois pas s'auto-désigner ni modifier seul sa propre habilitation.
- La délégation se poursuit automatiquement au-delà de la date initialement prévue, sans formalité ni décision périodique, jusqu'à notification officielle de sa fin. La date prévue est un repère de suivi, non une date d'expiration des droits.
- L'autorité compétente est l'équipe centrale Archery Manager, qui autorise ou refuse la prolongation après rapprochement des deux signalements indépendants et vérification de leur concordance.
- Cette compétence est couverte par au moins deux personnes nominativement habilitées (un titulaire et un suppléant) ; l'une ou l'autre peut instruire et décider dans le cadre de son habilitation, sans décision conjointe obligatoire.
- Le Vice-président bénéficiaire ne décide pas de sa propre demande. Le décideur, les contrôles, les motifs, la durée accordée ou le refus et la date d'effet sont historisés.
- Les sept critères précédemment définis servent de points de contrôle en cas de réexamen par l'équipe centrale, mais ne constituent pas des conditions de maintien périodique des droits.
- En cas de divergence, de doute ou de dossier incomplet, l'équipe centrale demande des vérifications ou compléments ; ces vérifications n'interrompent pas les droits déjà actifs, qui restent en vigueur jusqu'à notification officielle de fin.

## Renouvellement du bureau et confirmation de la présidence — règle validée

- Le Président en fonction et le Secrétaire informent séparément Archery Manager de tout renouvellement ou changement de composition du bureau et de l'identité du nouveau Président ou du Président reconduit.
- Les deux signalements sont indépendants et doivent être rapprochés par Archery Manager. Une divergence entraîne une vérification complémentaire avant l'enregistrement définitif du changement de présidence.
- Une fois la nouvelle présidence enregistrée, le nouveau Président ou le Président reconduit choisit de conserver ou de modifier les nominations et les droits applicatifs de l'entité.
- Le renouvellement statutaire du bureau ne modifie pas automatiquement les nominations applicatives : toute modification des rôles et permissions suit les contrôles d'autorisation et d'historisation habituels.
- Les signalements séparés, leur contenu, leurs auteurs et dates, les contrôles, la décision d'enregistrement et les modifications d'accès sont journalisés.

## 11. Règles générales de délégation et de répartition des tâches — règle validée

- Le Président est l'autorité qui établit, modifie et clôt les délégations temporaires de pouvoirs, de droits ou de tâches au sein de son entité.
- Chaque délégation est nominative et son périmètre est défini par le Président dans le respect des responsabilités, des habilitations et de la séparation des fonctions.
- Une délégation reste active sans durée prédéfinie et sans renouvellement périodique, jusqu'à sa modification ou sa clôture par le Président.
- La redondance fonctionnelle garantit qu'une autre personne est habilitée à assurer la continuité de chaque fonction ; la délégation présidentielle organise l'exercice effectif des pouvoirs, droits ou tâches concernés.
- Les règles de réservation des opérations financières restent applicables : une délégation ne peut pas autoriser un bénéficiaire à effectuer des opérations financières qu'il n'est pas habilité à exercer.
- La création, les modifications, la clôture, les notifications et toutes les opérations effectuées dans le cadre d'une délégation sont intégralement tracées. Le bénéficiaire est informé, sans acceptation ni démarche requise.


## 12. Vocabulaire commun des opérations — base validée

Les permissions de l'application s'appuient sur un vocabulaire commun de six opérations. Ce vocabulaire sert de référentiel transversal ; il ne signifie pas que chaque domaine doit nécessairement exposer les six opérations.

| Opération | Définition fonctionnelle | Limite de principe |
|---|---|---|
| **Consulter** | Lire une information ou accéder à une ressource dans un périmètre autorisé. | La consultation ne donne aucun droit de modification ni de contact. |
| **Créer** | Ajouter une nouvelle ressource ou enregistrer une nouvelle information. | La création reste soumise aux règles de validation et au périmètre de l'acteur. |
| **Modifier** | Mettre à jour une ressource existante. | Les changements sensibles ou portant sur un historique officiel suivent leurs règles propres de versionnement et de traçabilité. |
| **Valider** | Confirmer une opération, une donnée ou une étape de workflow. | La validation est distincte de la création ou de la saisie ; elle peut être réservée à une fonction déterminée. |
| **Publier** | Rendre une information accessible à un public ou à des destinataires définis. | La publication ne rend visibles que les éléments explicitement sélectionnés et autorisés. |
| **Administrer** | Gérer les autorisations, paramètres ou éléments de configuration d'un domaine. | L'administration technique, l'administration des accès et les droits métier restent des responsabilités distinctes. |

### Règles d'application

- Les six opérations constituent une nomenclature commune, pas un paquet de droits attribué automatiquement à un rôle.
- Chaque permission effective est définie par l'opération, le domaine fonctionnel, le périmètre d'entité et, lorsque nécessaire, la ressource ou l'état de son cycle de vie.
- Une permission n'est accordée que si elle est explicitement prévue pour le rôle ou le profil de mission concerné ; refus par défaut en l'absence d'autorisation.
- Les permissions d'administration des accès ne découlent pas des permissions d'administration technique. Elles restent soumises aux règles de gouvernance validées.
- Les opérations de validation et de publication peuvent être séparées de la création et de la modification afin d'assurer un contrôle distinct lorsque le domaine l'exige.
- Les opérations de suppression, d'archivage, d'export et de correction seront modélisées comme permissions spécialisées lorsque leur traitement le justifie ; elles ne sont pas assimilées automatiquement à « Modifier » ou « Administrer ».
- Les contrôles d'autorisation sont exécutés côté serveur et doivent rester cohérents avec les politiques PostgreSQL RLS et Storage.

Cette base commune est validée comme vocabulaire de conception. Le catalogue détaillé des permissions par domaine, rôle, relation et état de ressource reste à construire et à valider avant la génération des politiques RLS de production.


## 13. Catalogue détaillé initial des permissions d'une Organisation — proposition à valider

Cette déclinaison applique le vocabulaire commun des six opérations aux principaux domaines de l'espace Organisation. Elle reste une proposition fonctionnelle : elle ne modifie pas les droits par défaut déjà validés pour les quatre fonctions et ne constitue pas encore le catalogue technique définitif.

### 13.1 Règles de lecture du catalogue

- **Président** : tous les droits fonctionnels, financiers et administratifs dans son Organisation, sous réserve des règles de sécurité, de traçabilité et des contrôles de cycle de vie.
- **Secrétaire** : tous les droits opérationnels non financiers, y compris consulter, créer, modifier, valider et publier lorsque le domaine le permet ; aucune opération de révocation, aucune attribution/modification/retrait de rôle ou permission, aucune opération financière. La consultation financière reste en lecture seule. Toute intervention technique sur l'application requiert une autorisation explicite du Président.
- **Trésorier** : droits financiers complets dans le domaine financier uniquement. Aucun accès aux autres domaines du seul fait de cette fonction.
- **Responsable informatique** : administration technique de l'application dans l'Organisation (comptes techniques, accès techniques, configuration, exploitation, assistance, incidents et intégrations) sans droit métier, financier ou de gouvernance. Il exécute techniquement les décisions d'accès autorisées, sans décider de l'attribution métier des rôles et permissions.
- **Vice-président pendant une délégation présidentielle active** : exerce les droits du Président dans l'Organisation, y compris financiers et de gouvernance, à l'exception absolue du pouvoir de révoquer, suspendre ou réduire les droits du Président titulaire.
- **Collaborateur ou responsable de domaine** : aucun droit automatique du seul fait de son intitulé. Il reçoit uniquement les permissions non financières explicitement attribuées par le Président, individuellement ou au moyen d'un profil de mission. Une délégation ne peut pas contourner les restrictions financières ni les pouvoirs de gouvernance réservés.

Dans le tableau ci-dessous, « Secrétaire » désigne ses droits opérationnels par défaut, « Trésorier » les droits attachés à sa seule fonction, et « Collaborateur » les droits effectivement accordés par le Président. Le Président conserve tous les droits ; le Vice-président délégué suit la règle spécifique ci-dessus.

### 13.2 Catalogue par domaine

| Domaine | Consulter | Créer | Modifier | Valider | Publier | Administrer / limites particulières |
|---|---|---|---|---|---|---|
| Adhérents et dossiers | Secrétaire et Président : dossiers nécessaires à la gestion de l'Organisation ; Collaborateur selon permission. | Secrétaire et Président : créer/enregistrer un adhérent et préparer son dossier. | Secrétaire et Président : mettre à jour le dossier et les informations administratives. | Secrétaire et Président : valider les étapes opérationnelles d'adhésion. | Selon le besoin : aucune publication du dossier individuel ; seules des listes ou informations explicitement autorisées peuvent être diffusées. | Secrétaire : gérer les opérations courantes d'adhésion et de suivi des périodes, sans pouvoir mettre fin à une adhésion, radier ou révoquer un adhérent. Président : décider et enregistrer les fins d'adhésion, radiations et révocations dans les conditions prévues. Les collaborateurs ne reçoivent aucun pouvoir de révocation. La révocation d'un accès de gestion reste réservée au Président (ou au Vice-président délégué dans les limites définies) ; la perte effective de qualité d'adhérent déclenche les règles automatiques déjà validées. |
| Finances, cotisations et paiements | Président et Trésorier : accès complet ; Secrétaire : lecture seule ; autres : aucun accès financier par défaut. | Président et Trésorier uniquement : créer tarifs, cotisations, recettes, dépenses, paiements et écritures. | Président et Trésorier uniquement : modifier/régulariser avec conservation de l'historique. | Président et Trésorier uniquement : valider les opérations financières selon les contrôles prévus. | Président et Trésorier uniquement : produire ou diffuser les états financiers aux destinataires autorisés. | Gestion financière complète réservée au Président et au Trésorier ; Vice-président pendant délégation présidentielle active. Aucun profil de mission ni délégation individuelle ne peut accorder d'opération financière à un tiers. |
| Affiliations et licences fédérales | Secrétaire et Président : affiliations, demandes, renouvellements et statuts nécessaires ; Collaborateur selon permission. Trésorier : aucun accès à ce domaine au titre de sa fonction, hors ses données financières propres lorsqu'elles relèvent du domaine financier. | Secrétaire et Président : préparer les demandes d'affiliation et de licence, recueillir et transmettre les informations administratives. | Secrétaire et Président : corriger les données administratives et suivre les renouvellements. | Secrétaire et Président : valider les étapes administratives internes avant transmission, sans se substituer à la décision de la Fédération. | Secrétaire et Président : transmettre les dossiers et informations à la Fédération ; aucune publication publique des données personnelles. | La gestion des paiements de licences ou remises à la Fédération relève exclusivement du domaine financier. Les décisions d'attribution, de validation fédérale et de délivrance de licence appartiennent à la Fédération. |
| Activités, entraînements et parcours | Secrétaire et Président : activités et ressources de l'Organisation ; Collaborateur selon permission. | Secrétaire et Président : créer activités, séances, parcours, cibles et inscriptions. | Secrétaire et Président : modifier la programmation, les participants et les configurations, sous réserve des verrous et états de cycle de vie. | Secrétaire et Président : valider les étapes opérationnelles et clôturer les activités selon les règles métier. | Secrétaire et Président : publier les informations d'activité destinées aux adhérents ou au public selon les paramètres de visibilité. | Les configurations techniques de l'application restent au Responsable informatique ; les paramètres métier propres aux activités peuvent être gérés par le Secrétaire et le Président. |
| Feuilles de marque et résultats d'entraînement | Secrétaire et Président : accès aux feuilles de l'Organisation selon les règles de participant, de confidentialité et de cycle de vie. | Secrétaire et Président : créer et attribuer les feuilles dans les activités autorisées. | Secrétaire et Président : saisir ou corriger les données lorsque l'état de la feuille l'autorise ; toute correction est historisée. | Secrétaire et Président : contrôler et finaliser les résultats non officiels selon le workflow. | Secrétaire et Président : partager les résultats selon les choix de visibilité et les autorisations applicables. | Aucun droit ne permet de contourner un verrou, une signature, une validation officielle ou l'historique des corrections. Les résultats officiels de compétition suivent le domaine Compétitions et les règles dédiées. |
| Compétitions organisées par l'Organisation | Secrétaire et Président : événements, inscriptions, pelotons, feuilles et résultats dans le périmètre de l'organisateur. | Secrétaire et Président : créer/configurer un événement et enregistrer les inscriptions. | Secrétaire et Président : gérer participants, pelotons, marqueurs et paramètres opérationnels avant les étapes verrouillées. | Secrétaire et Président : effectuer les validations relevant de l'organisateur ; les validations officielles et contrôles indépendants restent soumis aux règles propres aux feuilles et résultats. | Secrétaire et Président : publier les résultats approuvés et les informations de compétition selon les règles de publication. | La gestion des frais d'inscription, remboursements et dépenses relève du domaine financier. Les règles de correction, contestation, validation et publication des résultats officiels priment sur les permissions génériques. |
| Communication, actualités et calendrier | Secrétaire et Président : contenus internes et publics de l'Organisation ; Collaborateur selon permission. | Secrétaire et Président : rédiger actualités, annonces et événements de calendrier. | Secrétaire et Président : modifier les contenus non verrouillés. | Secrétaire et Président : contrôler les contenus avant diffusion lorsque le workflow le prévoit. | Secrétaire et Président : publier/dépublier les contenus autorisés et envoyer les communications aux destinataires concernés. | La publication ne donne jamais accès aux dossiers privés des adhérents. Les listes de diffusion et coordonnées restent soumises aux autorisations de contact et règles de confidentialité. |
| Documents, photos et ressources | Secrétaire et Président : consulter les ressources internes et publiques autorisées ; Collaborateur selon permission. | Secrétaire et Président : déposer documents, photos et ressources. | Secrétaire et Président : remplacer, classer ou archiver les ressources selon leurs règles de conservation. | Secrétaire et Président : approuver un document avant publication si nécessaire. | Secrétaire et Président : publier les ressources explicitement destinées aux adhérents ou au public. | Les suppressions définitives, documents sensibles et pièces à conserver sont soumis à des règles spécifiques de conservation et de traçabilité. Le stockage et les opérations techniques relèvent du Responsable informatique. |
| Paramètres métier de l'Organisation | Secrétaire et Président : consulter les paramètres fonctionnels. | Secrétaire et Président : créer les valeurs et modèles métier propres à l'Organisation lorsque prévu. | Secrétaire et Président : modifier les paramètres métier dans les limites du domaine. | Selon le paramètre : validation par le Président si l'effet est structurant ou sensible. | Sans objet en général ; toute diffusion d'un paramètre public suit les règles de publication. | Les paramètres métier ne sont pas les paramètres techniques de l'application. L'administration technique relève du Responsable informatique ; la décision métier et les droits d'accès restent au Président. |
| Gestion des rôles et permissions applicatives | Président : accès complet ; Secrétaire : consultation des attributions et permissions ; autres selon besoin strictement autorisé. | Président : initier une invitation ou attribution de rôle/permission selon les règles d'identité et d'éligibilité. | Président : attribuer, modifier ou retirer les rôles et permissions. | Président : confirmer les changements sensibles selon les contrôles de gouvernance. | Les notifications d'attribution sont adressées aux personnes concernées ; aucune publication publique. | Pouvoir réservé au Président ; pendant une délégation présidentielle active, au Vice-président sauf à l'encontre du Président titulaire. Le Responsable informatique peut exécuter les opérations techniques après autorisation métier, sans décider de leur contenu. Le Secrétaire ne peut ni attribuer ni modifier les droits. |
| Administration technique de l'application | Responsable informatique et Président : informations techniques nécessaires à leur rôle ; Secrétaire uniquement sur autorisation explicite du Président. | Responsable informatique : créer/configurer les éléments techniques autorisés et comptes d'accès techniques. | Responsable informatique : configurer, maintenir, dépanner et intégrer les composants techniques. | Responsable informatique : contrôler les opérations techniques relevant de sa responsabilité ; les décisions métier d'accès sont validées par le Président. | Sans objet pour les contenus publics ; communiquer les incidents et maintenances aux personnes concernées selon les procédures. | Responsable informatique : administration technique complète dans le périmètre de l'entité, assistance, incidents et exploitation. Aucun droit métier, financier ou de gouvernance ne découle de cette fonction. |
| Tableaux de bord, statistiques et exports | Selon le domaine source : Secrétaire et Président ; Trésorier uniquement pour les données financières ; Responsable informatique uniquement pour les journaux techniques nécessaires ; Collaborateur selon permission. | Secrétaire et Président : générer les rapports opérationnels ; Président et Trésorier : rapports financiers. | Les données sources ne sont pas modifiées par la génération d'un rapport. | Validation uniquement si un rapport constitue une étape formelle du workflow concerné. | Diffusion limitée aux destinataires autorisés et au niveau de détail permis. | Un export conserve les mêmes restrictions que les données sources ; il ne crée pas un nouveau droit d'accès. Les exports financiers restent réservés au Président et au Trésorier, avec consultation en lecture seule pour le Secrétaire. |

### 13.3 Profils de mission des collaborateurs

Les profils de mission sont des regroupements de permissions non financières, attribués nominativement par le Président. Ils doivent être construits à partir des permissions atomiques du catalogue et rester limités à l'Organisation concernée.

À titre de structure de travail, les profils pourront couvrir notamment : gestion des adhésions, organisation des activités, gestion des parcours et feuilles, organisation des compétitions, communication et contenus, gestion documentaire, statistiques opérationnelles ou assistance technique. Ces intitulés ne confèrent aucun droit tant que leur contenu précis n'est pas défini et attribué.

Un profil de mission :
- ne donne jamais accès aux opérations financières, aux pièces ou exports financiers ;
- ne donne jamais le pouvoir d'attribuer, modifier ou retirer des rôles et permissions ;
- ne permet pas de révoquer un adhérent ou un gestionnaire ;
- ne donne pas accès aux informations médicales d'urgence sans habilitation spécifique ;
- ne permet pas de dépasser les restrictions liées à l'état d'une ressource, aux signatures, aux verrous ou à la validation officielle ;
- peut être complété par des permissions individuelles non financières, accordées explicitement par le Président et historisées.

### 13.4 Contrôles communs à chaque permission

Chaque permission technique devra être définie par une clé stable et documenter au minimum : domaine, opération, ressource concernée, périmètre d'entité, rôle ou profil bénéficiaire, conditions liées à l'adhésion et à l'état de la ressource, éventuelles restrictions, autorité d'attribution et événements d'audit. Les contrôles devront être appliqués côté serveur ; masquer un bouton dans l'interface ne constitue jamais une protection suffisante.

Les règles de conservation, de suppression définitive, d'accès d'urgence aux données médicales, de validation officielle des résultats et de traitement des litiges restent définies par leurs workflows dédiés et ne sont pas tranchées par ce catalogue générique.

**État : proposition détaillée à examiner et valider domaine par domaine.** Les règles de fonction déjà validées (notamment finances, pouvoirs du Secrétaire, périmètre exclusif du Trésorier et administration technique) demeurent prioritaires en cas de contradiction.
