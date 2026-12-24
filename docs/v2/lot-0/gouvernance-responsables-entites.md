# Archery Manager V2 — gouvernance des responsables d'entités

Date : 24 décembre 2026  
État : **principes de création et de nomination validés ; modalités complémentaires proposées**  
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

La règle de continuité proposée est qu'une entité doit toujours avoir au moins un responsable principal actif. Le dernier responsable principal ne peut donc pas simplement supprimer son compte ou abandonner son rôle : il doit d'abord transférer la fonction ou désigner un successeur selon une procédure de récupération à définir.

Une procédure de récupération doit exister si le responsable principal est indisponible, a perdu l'accès à son compte ou ne peut plus exercer sa fonction. Elle ne doit pas permettre à un autre membre de s'auto-attribuer le rôle.

## 5. Données et traçabilité à prévoir

Le modèle conceptuel devra permettre de conserver :
- l'entité concernée et son état ;
- le compte personnel de chaque responsable ;
- le rôle et les permissions attribués ;
- l'auteur et la date de chaque invitation, acceptation, refus, expiration, modification ou révocation ;
- l'historique des responsables principaux successifs ;
- les transferts proposés, acceptés, refusés ou interrompus ;
- le motif d'une révocation ou d'une intervention administrative, lorsque requis.

Les événements d'audit ne doivent pas être modifiables par les responsables ordinaires de l'entité.

## 6. Points restant à valider

1. L'entité doit-elle obligatoirement conserver au moins un responsable principal actif, sans exception ?
2. En cas d'indisponibilité du dernier responsable principal, quelle autorité peut rétablir la gouvernance : support Archery Manager après vérifications, autre responsable déjà habilité, ou procédure externe ?
3. Quelles permissions détaillées peuvent être déléguées aux responsables secondaires et collaborateurs ?
4. La création effective d'une Fédération ou d'une Organisation nécessite-t-elle une vérification par Archery Manager, ou est-elle immédiate après déclaration du créateur ?

Aucune attribution de rôle ne doit être implémentée comme une simple valeur de profil modifiable par le navigateur. Les opérations de gouvernance devront être autorisées côté serveur et journalisées.
