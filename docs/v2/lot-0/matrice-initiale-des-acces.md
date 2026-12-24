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
- Le Président doit obligatoirement disposer d'un accès de gestion nominatif et fait partie du minimum de deux gestionnaires actifs ; chaque entité conserve en permanence au moins deux adhérents actifs ayant un accès de gestion.
- Seul le Président peut révoquer l'accès de gestion d'un autre gestionnaire ; le motif est obligatoire et l'opération est historisée.
- Aucun autre gestionnaire ne peut révoquer, suspendre ou réduire les droits du Président.
- Une révocation volontaire décidée par le Président qui ferait passer sous le seuil de deux gestionnaires actifs est bloquée jusqu'à l'acceptation et l'activation d'un remplaçant.
- La perte effective de qualité d'adhérent entraîne néanmoins la révocation automatique de l'accès de cette personne, même si le seuil tombe temporairement sous deux gestionnaires actifs.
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
- Si l'entité compte alors moins de deux gestionnaires actifs, son état devient « Gouvernance à régulariser ».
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
- Les prérogatives réservées au Président, notamment la révocation motivée d'un gestionnaire et la maîtrise des nominations/rôles de gestion, ne sont pas délégables.
- Un responsable informatique, trésorier ou titulaire d'une fonction associative ne reçoit aucun droit technique du seul fait de son titre.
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
