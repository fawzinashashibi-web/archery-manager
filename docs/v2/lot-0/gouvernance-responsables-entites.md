# Archery Manager V2 — gouvernance des responsables d'entités

Date : 24 décembre 2026  
État : **continuité du responsable principal et récupération par Archery Manager validées ; autres modalités à arbitrer**  
Branche : `feature/v2-lot0-foundation`

## 1. Principes validés

1. Une Organisation ou une Fédération est créée par une personne disposant de son propre compte personnel.
2. Lorsque la création de l'entité est effective, cette personne devient automatiquement son premier responsable principal.
3. Chaque responsable utilise son compte personnel nominatif. Aucun identifiant partagé n'est créé pour l'entité.
4. Le responsable principal peut inviter d'autres personnes à devenir responsables ; chaque personne utilise ou crée son propre compte.
5. Le responsable principal peut transférer cette fonction à une autre personne habilitée.
6. Les nominations, changements de rôle, révocations et transferts sont historisés et attribués à la personne qui les a effectués.

## 2. Modèle de rôles

Les rôles sont portés par des attributions individuelles et rattachés à une entité précise :

- Organisation : responsable principal, responsable, collaborateur avec permissions déléguées.
- Fédération : responsable principal, responsable Information, responsable Gestion, collaborateur avec permissions déléguées.

Les fonctions Information et Gestion sont indépendantes et peuvent être attribuées à une même personne ou à des personnes différentes.

Le rôle d'une personne dans une entité ne lui donne aucun droit dans une autre entité, même si elle y possède un rôle de même intitulé.

## 3. Cycle d'une attribution (mécanisme proposé)

1. Un responsable habilité envoie une invitation à l'adresse e-mail de la personne concernée.
2. L'invitation indique l'entité, le rôle proposé, les permissions associées et sa date d'expiration.
3. La personne accepte l'invitation après authentification avec son compte personnel ; elle peut d'abord créer ce compte si nécessaire.
4. L'attribution devient active uniquement après acceptation.
5. Une invitation expirée, refusée ou révoquée ne confère aucun accès.
6. La révocation d'un rôle retire les droits correspondants sans supprimer le compte personnel, les autres rôles ni l'historique des opérations passées.

## 4. Responsable principal et transfert (mécanisme proposé)

Le responsable principal est la fonction de gouvernance de référence de l'entité. Le transfert doit être une opération explicite, confirmée par le responsable sortant et acceptée par le responsable entrant. L'opération conserve l'identité des deux personnes, l'entité, la date et l'auteur de l'initiative.

La règle de continuité validée est qu'une entité doit toujours avoir au moins un responsable principal actif. Le dernier responsable principal ne peut donc pas simplement supprimer son compte ou abandonner son rôle : il doit d'abord transférer la fonction.

Une procédure exceptionnelle de récupération administrée par Archery Manager est également validée si le responsable principal est indisponible, a perdu l'accès à son compte ou ne peut plus exercer sa fonction. Aucun membre ne peut s'auto-attribuer cette fonction.

## 5. Procédure exceptionnelle de récupération (principe validé, modalités opérationnelles à définir)

- La demande est adressée au support Archery Manager par un canal permettant de vérifier l'identité du demandeur.
- L'équipe vérifie l'existence de l'entité, la situation du responsable principal et la légitimité du demandeur à agir pour cette entité, au moyen de justificatifs proportionnés.
- Une simple appartenance à l'entité ou la possession d'un compte utilisateur ne suffit pas.
- La récupération est approuvée par une personne habilitée côté Archery Manager, distincte du demandeur lorsque l'organisation interne le permet.
- L'opération rétablit ou désigne un responsable principal nominatif, sans créer de compte partagé.
- La décision, les vérifications effectuées, les justificatifs strictement nécessaires, l'auteur, la date et l'ancien/nouveau responsable sont journalisés.
- Les accès de l'ancien responsable sont révoqués ou maintenus selon une décision explicite et motivée ; la récupération ne doit pas donner un accès général aux données de l'entité au support.
- La procédure doit prévoir une notification aux responsables existants et, lorsque possible, à l'ancien responsable.

Les pièces justificatives et leur durée de conservation restent à définir dans la politique de conservation et de protection des données.

## 6. Données et traçabilité à prévoir

Le modèle conceptuel devra permettre de conserver :
- l'entité concernée et son état ;
- le compte personnel de chaque responsable ;
- le rôle et les permissions attribués ;
- l'auteur et la date de chaque invitation, acceptation, refus, expiration, modification ou révocation ;
- l'historique des responsables principaux successifs ;
- les transferts proposés, acceptés, refusés ou interrompus ;
- le motif d'une révocation ou d'une intervention administrative, lorsque requis.

Les événements d'audit ne doivent pas être modifiables par les responsables ordinaires de l'entité.

## 7. Points restant à valider

1. L'entité doit-elle obligatoirement conserver au moins un responsable principal actif, sans exception ?
2. En cas d'indisponibilité du dernier responsable principal, quelle autorité peut rétablir la gouvernance : support Archery Manager après vérifications, autre responsable déjà habilité, ou procédure externe ?
3. Quelles permissions détaillées peuvent être déléguées aux responsables secondaires et collaborateurs ?
4. La création effective d'une Fédération ou d'une Organisation nécessite-t-elle une vérification par Archery Manager, ou est-elle immédiate après déclaration du créateur ?

Aucune attribution de rôle ne doit être implémentée comme une simple valeur de profil modifiable par le navigateur. Les opérations de gouvernance devront être autorisées côté serveur et journalisées.

## 8. Proposition de processus de création à arbitrer

Pour éviter à la fois les créations frauduleuses et les blocages inutiles, une approche différenciée est proposée :

### Organisation
- Le compte personnel peut créer une fiche Organisation en état « Brouillon ».
- La fiche et son espace de préparation sont accessibles au créateur, qui devient responsable principal provisoire.
- L'Organisation peut compléter ses informations et déposer une demande de vérification.
- Avant vérification, elle ne figure pas dans l'annuaire public comme organisation vérifiée et ne peut pas initier une affiliation fédérale ni effectuer d'opérations réservées à une Organisation reconnue.
- Après contrôle proportionné par Archery Manager, son état passe à « Vérifiée » ou la demande est refusée avec motif.

### Fédération
- La création d'une fiche Fédération est également possible en brouillon.
- L'activation de l'espace Fédération et des fonctions Information/Gestion nécessite une vérification préalable par Archery Manager de l'existence de la fédération et de l'autorité du demandeur.
- Le créateur devient responsable principal lorsque la création est approuvée ; avant cela, il reste demandeur et ne dispose pas de droits de gestion fédérale actifs.

### Objectif
Le statut de vérification doit être distinct du statut d'activité de l'entité et de son affiliation à d'autres entités. Une Organisation peut être vérifiée par Archery Manager tout en n'étant affiliée à aucune Fédération, et une suspension d'affiliation fédérale ne doit pas annuler sa vérification plateforme.


## 9. Accès à l'espace d'une Organisation ou Fédération par ses adhérents (proposition)

### Principe proposé par l'utilisateur

L'accès à l'espace Archery Manager d'une Organisation ou d'une Fédération est réservé aux personnes que l'entité désigne parmi ses propres adhérents enregistrés. Le Président et le responsable informatique constituent un exemple courant de binôme autorisé.

Le gestionnaire habilité dispose d'une liste des adhérents de son entité et peut sélectionner, au moyen de cases à cocher, la ou les personnes auxquelles l'accès doit être accordé. La sélection porte sur une personne déjà présente dans le registre des adhérents de l'entité ; elle ne crée pas un compte partagé.

### Parcours recommandé

1. Un gestionnaire déjà habilité ouvre la rubrique « Gestion des accès ».
2. Il consulte la liste des adhérents de l'entité et sélectionne les personnes à autoriser.
3. Le système vérifie que chaque personne est bien un adhérent actif et identifie sans ambiguïté son dossier.
4. Une invitation nominative est envoyée à l'adresse e-mail vérifiée associée à l'adhérent.
5. La personne accepte l'invitation avec son compte personnel Archery Manager, ou crée d'abord ce compte.
6. L'accès n'est actif qu'après acceptation et rattachement confirmé entre le compte personnel et le dossier adhérent.
7. Le gestionnaire attribue un rôle d'accès (par exemple responsable principal, responsable, ou collaborateur avec permissions définies). La qualité de Président ou de responsable informatique peut être conservée comme fonction déclarée, sans accorder à elle seule des droits techniques.
8. La fin de l'adhésion, le retrait de l'autorisation ou la révocation du rôle entraîne la suspension/révocation de l'accès à l'espace concerné, sans supprimer le compte personnel ni ses autres accès.

### Garanties de sécurité

- Une case cochée ne suffit jamais à ouvrir immédiatement une session ou à créer un compte au nom de la personne.
- Le compte personnel doit être authentifié ; l'adresse e-mail doit être vérifiée.
- Une personne ne peut pas s'autoriser elle-même ni modifier ses propres rôles.
- Seul un responsable déjà habilité, disposant de la permission de gestion des accès, peut envoyer ou retirer une invitation.
- Chaque attribution, acceptation, changement de rôle et révocation est historisé avec l'acteur, la date, l'entité et le motif éventuel.
- Les autorisations sont limitées à l'entité concernée : l'accès à l'espace d'une Organisation ne donne aucun droit dans une autre Organisation ou une Fédération.
- La liste des adhérents et les rôles techniques sont deux notions distinctes. Être adhérent, Président, trésorier ou membre du bureau ne donne pas automatiquement accès à l'espace ; l'autorisation technique doit être attribuée explicitement.
- Lorsqu'un adhérent perd sa qualité d'adhérent, le système signale le changement et retire les droits liés à cette qualité selon les règles de gouvernance validées. Les éventuels droits fédéraux ou d'une autre organisation restent indépendants.

### Nombre de personnes autorisées — arbitrage nécessaire

L'objectif exprimé est que deux personnes au minimum puissent administrer l'espace, afin d'éviter une dépendance à un seul responsable. Il reste à confirmer si deux accès actifs constituent une obligation permanente ou un objectif recommandé, et à définir le traitement temporaire d'une entité qui n'aurait plus qu'un seul adhérent habilité.

Le système pourra afficher le nombre de gestionnaires actifs, signaler toute situation inférieure au seuil retenu et empêcher la révocation du dernier accès sans transfert ou procédure de récupération, si cette règle est confirmée.

### Distinction importante

La sélection dans la liste des adhérents constitue la source de désignation des personnes autorisées par l'entité. Elle ne remplace ni la vérification initiale de l'existence de l'entité par Archery Manager, ni les contrôles de gouvernance, ni les permissions serveur/RLS.