# Archery Manager V2 — gouvernance des responsables d'entités

Date : 24 décembre 2026  
État : **principes de gouvernance et droits par défaut du Président validés ; architecture technique des permissions définie ; catalogue métier détaillé à construire**  
Branche : `feature/v2-lot0-foundation`

## 1. Principes validés

1. Une Organisation ou une Fédération est créée par une personne disposant de son propre compte personnel.
2. Lorsque la création de l'entité est effective, cette personne devient automatiquement son premier responsable principal.
3. Chaque responsable utilise son compte personnel nominatif. Aucun identifiant partagé n'est créé pour l'entité.
4. Le responsable principal peut inviter d'autres personnes à devenir responsables ; chaque personne utilise ou crée son propre compte.
5. Le responsable principal peut transférer cette fonction à une autre personne habilitée.
6. Les nominations, changements de rôle, révocations et transferts sont historisés et attribués à la personne qui les a effectués.
7. Les quatre fonctions de Président, Secrétaire, Trésorier et Responsable informatique doivent être couvertes par au moins deux personnes distinctes, selon les règles de cumul validées. Une perte effective de qualité d'adhérent peut créer un écart temporaire non évitable : l'accès de l'ancien adhérent est alors retiré immédiatement et l'entité passe en « Gouvernance à régulariser » jusqu'au rétablissement du seuil.
8. Le Président titulaire, ou le Vice-président pendant une délégation présidentielle active, peut révoquer l'autorisation de gestion d'un autre gestionnaire. Le Vice-président délégué ne peut jamais révoquer, suspendre ou réduire les droits du Président titulaire.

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
6. La révocation d'un rôle retire les droits correspondants sans supprimer le compte personnel, les autres rôles ni l'historique des opérations passées. Pour les accès de gestion de l'entité, cette révocation relève exclusivement du Président et exige un motif obligatoire.
7. Aucun gestionnaire ne peut révoquer, suspendre ou diminuer les droits du Président. Le transfert de la présidence suit la procédure distincte de transfert acceptée par le Président entrant.

## 4. Responsable principal et transfert (mécanisme proposé)

Le responsable principal est la fonction de gouvernance de référence de l'entité. Le transfert doit être une opération explicite, confirmée par le responsable sortant et acceptée par le responsable entrant. L'opération conserve l'identité des deux personnes, l'entité, la date et l'auteur de l'initiative.

La règle de continuité validée est qu'une entité doit conserver un Président (responsable principal) actif et que les quatre fonctions obligatoires doivent être réparties entre au moins deux personnes distinctes, selon les règles de cumul validées. La perte effective de qualité d'adhérent constitue l'exception opérationnelle : l'accès est retiré immédiatement et l'entité passe temporairement en « Gouvernance à régulariser ». Le Président ne peut pas simplement supprimer son compte ou abandonner sa fonction : il doit d'abord transférer la présidence à une personne qui l'accepte. La révocation d'un autre gestionnaire ne peut être effectuée que par le Président, avec un motif obligatoire. Si cette révocation ferait passer l'entité sous le seuil minimal de deux personnes distinctes, un remplaçant doit d'abord avoir accepté son accès ; le système bloque la révocation tant que le seuil ne peut pas être respecté.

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
- le statut de Président et le nombre de gestionnaires actifs ;
- chaque révocation d'accès de gestion, son motif obligatoire, son auteur (qui doit être le Président), sa date et la personne concernée ;
- le motif d'une révocation ou d'une intervention administrative, lorsque requis.

Les événements d'audit ne doivent pas être modifiables par les responsables ordinaires de l'entité.

## 7. Points restant à définir

1. Le catalogue métier détaillé des permissions pour chaque domaine fonctionnel.
2. Les profils de mission prédéfinis pour les gestionnaires secondaires et collaborateurs.
3. Les opérations sensibles nécessitant une confirmation renforcée ou une double validation.

Les justificatifs, contrôles documentaires, délais et voies de réexamen liés à la vérification administrative des entités sont reportés à une version ultérieure. Dans le périmètre actuel, seule la distinction fonctionnelle entre brouillon, vérifié, actif, suspendu et clôturé est conservée.

Aucune attribution de rôle ne doit être implémentée comme une simple valeur de profil modifiable par le navigateur. Les opérations de gouvernance devront être autorisées côté serveur et journalisées.

## 9. Responsable informatique et administration des accès

- Le Responsable informatique assure les opérations techniques de l'Organisation : consultation, exploitation et configuration des services techniques.
- Il ne dispose d'aucun droit financier ni d'un pouvoir autonome de nomination/révocation des responsables.
- L'administration des accès d'une Organisation peut lui être ouverte uniquement par une autorisation explicite du Président titulaire ou du Vice-président pendant une délégation présidentielle active. Cette autorisation doit être motivée, historisée, limitée à l'Organisation concernée et révocable par cette même autorité présidentielle.
- L'autorisation vise l'affectation précise du Responsable informatique en fonction. Elle ne se transmet pas automatiquement à son remplaçant.
- Le Responsable informatique ne peut ni s'autoriser lui-même, ni étendre ses droits à un autre compte, ni agir dans une autre Organisation/Fédération, ni supprimer ou suspendre le compte personnel Archery Manager d'une personne.
- Le périmètre « accès à l'espace d'une entité » doit rester distinct de l'adhésion à cette entité et du compte personnel. Bloquer un accès applicatif ne doit pas mettre fin à l'adhésion, fermer le compte personnel ni affecter les autres entités de la personne.
- La base V2 contient désormais l'enregistrement de cette autorisation et son contrôle serveur (migrations 046–047). Les opérations effectives de création, blocage et retrait des accès restent à construire sur un objet dédié d'affectation d'accès à l'entité ; aucune mutation des adhésions ou des comptes personnels n'est accordée par la seule autorisation.

## 8. Processus différencié de création et de vérification — règle validée

Le processus fonctionnel distingue la préparation d'une Organisation et l'activation d'une Fédération. Les modalités administratives de vérification sont hors du périmètre de conception actuel et seront précisées dans une version ultérieure.

### Organisation
- Le compte personnel peut créer une fiche Organisation en état « Brouillon ».
- La fiche et son espace de préparation sont accessibles au créateur, qui devient responsable principal provisoire. Ce statut provisoire ne vaut pas validation de l'entité.
- L'Organisation peut compléter ses informations et déposer une demande de vérification.
- Avant vérification, elle ne figure pas dans l'annuaire public comme organisation vérifiée et ne peut pas initier une affiliation fédérale ni effectuer d'opérations réservées à une Organisation reconnue.
- Après traitement du processus de vérification défini dans une version ultérieure, son état passe à « Vérifiée » ou reste en attente/refusée. La vérification autorise l'accès aux fonctions réservées aux Organisations vérifiées, sous réserve des autres conditions métier.

### Fédération
- La création d'une fiche Fédération est également possible en brouillon.
- L'activation de l'espace Fédération et des fonctions Information/Gestion est conditionnée à l'état fonctionnel « Vérifiée ». Les critères et modalités administratives qui permettent d'atteindre cet état seront définis dans une version ultérieure.
- Le créateur devient responsable principal lorsque la création est approuvée ; avant cela, il reste demandeur et ne dispose pas de droits de gestion fédérale actifs.

### Règles de séparation des états
Le statut de vérification est distinct du statut d'activité de l'entité et de son affiliation à d'autres entités. Une Organisation peut être vérifiée par Archery Manager tout en n'étant affiliée à aucune Fédération, et une suspension d'affiliation fédérale ne doit pas annuler sa vérification plateforme. Une entité vérifiée peut ensuite être suspendue ou clôturée selon un cycle de vie distinct.

Les justificatifs, contrôles précis, délais, motifs normalisés de refus et voies de réexamen sont explicitement reportés à une version ultérieure. La vérification ne remplace ni les règles d'affiliation fédérale ni les contrôles d'accès par adhésion.


## 9. Accès à l'espace d'une Organisation ou Fédération par ses adhérents (règles validées)

### Principe proposé par l'utilisateur

L'accès à l'espace Archery Manager d'une Organisation ou d'une Fédération est réservé aux personnes que l'entité désigne parmi ses propres adhérents enregistrés. Les quatre fonctions sont attribuées nominativement et peuvent être cumulées, mais elles doivent toujours être couvertes par au moins deux personnes distinctes : le Président est unique ; le Trésorier et le Responsable informatique doivent chacun être une personne différente du Président ; le Secrétaire peut être le Président ou une autre personne. Le Trésorier et le Responsable informatique peuvent être la même personne.

Le gestionnaire habilité dispose d'une liste des adhérents de son entité et peut sélectionner, au moyen de cases à cocher, la ou les personnes auxquelles l'accès doit être accordé. La sélection porte sur une personne déjà présente dans le registre des adhérents de l'entité ; elle ne crée pas un compte partagé.

### Parcours recommandé

1. Un gestionnaire déjà habilité ouvre la rubrique « Gestion des accès ».
2. Il consulte la liste des adhérents de l'entité et sélectionne les personnes à autoriser.
3. Le système vérifie que chaque personne est bien un adhérent actif et identifie sans ambiguïté son dossier.
4. Une invitation nominative est envoyée à l'adresse e-mail vérifiée associée à l'adhérent.
5. La personne accepte l'invitation avec son compte personnel Archery Manager, ou crée d'abord ce compte.
6. L'accès n'est actif qu'après acceptation et rattachement confirmé entre le compte personnel et le dossier adhérent.
7. Le Président doit obligatoirement disposer d'un accès de gestion nominatif. Le Trésorier et le Responsable informatique doivent chacun être distincts du Président, mais peuvent être la même personne. Il dispose par défaut de l'ensemble des droits fonctionnels, financiers et administratifs de son entité, y compris les droits de gouvernance. Il attribue et modifie les droits des autres gestionnaires selon les fonctions définies. Le Responsable informatique dispose de droits d'administration applicative dans un périmètre séparé, sans droits métier et sans pouvoir d'attribution ou de modification des autorisations.
8. La fin de l'adhésion, le retrait de l'autorisation ou la révocation du rôle entraîne la suspension/révocation de l'accès à l'espace concerné, sans supprimer le compte personnel ni ses autres accès.

### Garanties de sécurité

- Une case cochée ne suffit jamais à ouvrir immédiatement une session ou à créer un compte au nom de la personne.
- Le compte personnel doit être authentifié ; l'adresse e-mail doit être vérifiée.
- Une personne ne peut pas s'autoriser elle-même ni modifier ses propres rôles.
- Seul un responsable déjà habilité, disposant de la permission de gestion des accès, peut envoyer ou retirer une invitation.
- Chaque attribution, acceptation, changement de rôle et révocation est historisé avec l'acteur, la date, l'entité et le motif éventuel.
- Les autorisations sont limitées à l'entité concernée : l'accès à l'espace d'une Organisation ne donne aucun droit dans une autre Organisation ou une Fédération.
- La liste des adhérents et les rôles techniques sont deux notions distinctes. Être adhérent, Président, trésorier ou membre du bureau ne donne pas automatiquement accès à l'espace ; l'autorisation technique doit être attribuée explicitement.
- Lorsqu'un adhérent perd sa qualité d'adhérent, son accès à l'espace de cette entité est automatiquement révoqué, sans supprimer son compte personnel ni ses autres accès. Les éventuels droits dans une autre organisation ou fédération restent indépendants.

### Seuil minimal et pouvoir de révocation — règles validées

- Les quatre fonctions doivent être attribuées nominativement et couvertes par au moins deux personnes distinctes : le Président, un Trésorier distinct du Président et un Responsable informatique distinct du Président ; le Secrétaire peut être le Président ou une autre personne.
- Le Président titulaire, ou le Vice-président pendant une délégation présidentielle active, peut révoquer l'accès de gestion d'un autre gestionnaire. Un motif est obligatoire et la révocation est historisée. Le Vice-président délégué ne peut jamais révoquer, suspendre ou réduire les droits du Président titulaire.
- Aucun autre adhérent autorisé à gérer l'espace ne peut révoquer, suspendre ou réduire les droits du Président.
- Une révocation volontaire par le Président qui ferait passer l'entité sous le seuil minimal de deux personnes distinctes est bloquée jusqu'à l'activation d'un remplaçant.
- En revanche, la perte effective de qualité d'adhérent entraîne immédiatement la révocation automatique de l'accès concerné, même si le seuil minimal de deux personnes distinctes n'est temporairement plus atteint.
- Dans ce cas, l'entité passe à l'état « Gouvernance à régulariser ». Le Président et les gestionnaires restants sont alertés ; les opérations sensibles de gouvernance sont bloquées, tandis que les autres fonctions restent accessibles selon les permissions déjà attribuées.
- Le retour à l'état normal intervient dès qu'un nouvel adhérent a accepté son invitation et que son accès de gestion est actif.
- Le système affiche en permanence le nombre de gestionnaires actifs et alerte le Président en cas de risque de non-respect du seuil.
- La procédure exceptionnelle de récupération par Archery Manager reste distincte : elle ne constitue pas un droit de révocation accordé aux autres gestionnaires.

### Perte de qualité d'adhérent — règle validée

La fin effective de l'adhésion (démission, radiation ou échéance non renouvelée selon les règles de l'entité) déclenche automatiquement la révocation de l'accès de gestion attaché à cette adhésion. Cette révocation automatique ne dépend pas d'une décision du Président et ne peut pas être empêchée pour préserver artificiellement le seuil minimal.

Si cette révocation fait passer l'entité sous le minimum de deux personnes distinctes, l'entité prend l'état « Gouvernance à régulariser ». Le Président et les gestionnaires restants reçoivent une alerte. Les opérations sensibles de gouvernance — notamment les nominations, révocations et transferts de présidence — sont suspendues jusqu'à régularisation ; les autres fonctions de l'espace restent accessibles selon les permissions existantes. L'état est levé dès qu'un nouvel adhérent accepte son invitation et dispose effectivement de son accès de gestion.

La perte d'adhésion dans une entité ne modifie pas les accès éventuellement détenus dans une autre Organisation ou Fédération.

### Distinction importante

La sélection dans la liste des adhérents constitue la source de désignation des personnes autorisées par l'entité. Elle ne remplace ni la vérification initiale de l'existence de l'entité par Archery Manager, ni les contrôles de gouvernance, ni les permissions serveur/RLS.

## 10. Droits par défaut du Président et délégation des permissions — règles validées

### Droits du Président

- Le Président dispose par défaut de l'ensemble des droits fonctionnels et administratifs de son Organisation ou de sa Fédération, dans le périmètre de cette entité.
- Ces droits comprennent la gestion des adhérents, des activités, des documents, des contenus et des paramètres de l'entité, ainsi que la gestion des accès et les pouvoirs de gouvernance.
- Pour une Fédération, ils couvrent les domaines Information et Gestion. Le Président peut donc administrer les deux domaines même si des responsables distincts sont nommés pour les prendre en charge au quotidien.
- Ces droits ne s'étendent jamais à une autre Organisation, une autre Fédération ou à l'administration globale de la plateforme Archery Manager.

### Délégation aux autres gestionnaires et collaborateurs

- Le Président peut attribuer à chaque gestionnaire secondaire ou collaborateur un ensemble déterminé de permissions, adapté à sa mission.
- Les permissions peuvent être regroupées en profils pratiques (par exemple : adhésions, cotisations, activités, feuilles de marque, résultats, contenus, affiliations, licences, catégories/tarifs, compétitions, statistiques et exports) et ajustées individuellement.
- Le Secrétaire dispose de tous les droits opérationnels non financiers, sauf révocation ; il consulte les finances en lecture seule. Le Trésorier dispose des opérations financières. Le Responsable informatique assure l'administration technique de l'application, sans droits métier implicites.
- Les prérogatives présidentielles peuvent être exercées temporairement par le Vice-président pendant une délégation active. La seule exception absolue est l'interdiction pour le Vice-président délégué de révoquer, suspendre ou réduire les droits du Président titulaire.
- Aucun gestionnaire secondaire ne peut s'accorder des permissions supplémentaires, modifier les droits du Président, le suspendre ou le révoquer.

### Sécurité et traçabilité

- Le système présente au Président les permissions effectives de chaque personne et permet d'en consulter l'historique.
- Toute attribution, modification ou suppression de permission est historisée avec l'auteur, la personne concernée, l'entité, la date et le détail du changement.
- Les opérations sensibles (données médicales d'urgence, opérations financières, paramètres de sécurité, publication officielle des résultats, suppression définitive) doivent être identifiées séparément. Elles sont incluses dans les droits par défaut du Président dans son entité ; pour les autres personnes, elles exigent une attribution explicite et peuvent nécessiter une confirmation renforcée.
- Les droits sont contrôlés côté serveur à chaque opération, en tenant compte du rôle, des permissions, de l'adhésion active et de l'état de gouvernance. L'interface ne constitue jamais une frontière de sécurité.

### Profils métier indicatifs

Pour une Organisation : gestion des adhérents/adhésions, gestion des cotisations, gestion des activités, gestion des feuilles et résultats, gestion des contenus et communications.

Pour une Fédération : gestion des affiliations d'organisations, gestion des archers/licences, gestion des catégories et tarifs, gestion des compétitions et résultats, gestion des contenus Information, statistiques et exports.

Ces profils sont des regroupements pratiques de permissions, pas des rôles hiérarchiques supplémentaires. Le catalogue exact des opérations et les restrictions légales ou fonctionnelles éventuelles restent à définir.


## 11. Architecture fonctionnelle des permissions — cadre technique validé

Le système d'autorisation repose sur trois niveaux complémentaires :

1. **Rôle** : définit la fonction de la personne dans un périmètre donné (Président, gestionnaire, responsable Information, responsable Gestion, collaborateur, Archer, etc.).
2. **Permission** : définit une capacité précise sur un domaine et un type de ressource (consulter, créer, modifier, supprimer, gérer, valider, publier, exporter, administrer les accès).
3. **Périmètre** : définit l'entité et, si nécessaire, le domaine ou les ressources sur lesquels la permission s'applique.

Une décision d'accès est évaluée côté serveur à partir du compte authentifié, de l'attribution active, du rôle, des permissions effectives, du périmètre, de la relation d'adhésion/affiliation et de l'état de la ressource ou de la gouvernance. Le refus est la règle par défaut.

Le rôle ne doit pas être confondu avec une permission : deux personnes portant le même rôle peuvent avoir des permissions déléguées différentes, dans les limites des prérogatives de gouvernance. Les profils de mission sont des ensembles pratiques de permissions, pas des rôles globaux ni des comptes distincts.

Le modèle de données devra distinguer au minimum :
- le catalogue des permissions disponibles ;
- les profils de mission regroupant des permissions ;
- les attributions de rôles à un compte dans une entité ;
- les permissions effectivement accordées à cette attribution, directement ou via un profil ;
- l'historique des changements et leur auteur.

Le Président conserve ses droits fonctionnels et administratifs dans son entité. En cas de délégation présidentielle active, le Vice-président peut exercer les prérogatives présidentielles, sous la seule réserve qu'il ne peut révoquer, suspendre ou réduire les droits du Président titulaire. Hors cette délégation, un gestionnaire secondaire ne peut ni étendre ses propres droits, ni modifier les attributions de gouvernance, ni accéder à une autre entité par simple changement d'identifiant.

Les contrôles doivent être appliqués uniformément dans les Server Actions, Route Handlers, services serveur, requêtes de données et politiques RLS/Storage. Masquer un bouton ou une page dans l'interface ne constitue jamais un contrôle d'autorisation.


## 11. Composition minimale du bureau et périmètre des quatre fonctions — règle validée

Chaque Organisation et chaque Fédération doit couvrir les quatre fonctions suivantes : Président, Secrétaire, Trésorier et Responsable informatique. Elles sont attribuées nominativement à des personnes disposant chacune de leur compte personnel. Les fonctions peuvent être cumulées selon les contraintes précisées ci-dessous, mais au moins deux personnes distinctes doivent toujours les exercer. Le Président reste le responsable principal de l'entité.

### Président
- Dispose de tous les droits fonctionnels, financiers et administratifs dans l'entité.
- Est, par défaut, le seul à pouvoir attribuer, modifier ou retirer les autorisations et droits des autres fonctions et gestionnaires.
- Conserve les pouvoirs exclusifs de gouvernance déjà définis.

### Secrétaire
- Dispose d'un droit de regard (consultation) sur l'ensemble des domaines et informations de l'entité.
- Pour les données financières, son droit de regard est limité à la consultation ; il ne peut effectuer aucune opération financière, modifier une écriture, gérer un paiement ou produire une opération financière.
- Ne peut pas révoquer un adhérent, mettre fin à son adhésion ou supprimer son accès à ce titre. Il ne dispose d'aucun pouvoir de révocation individuelle des adhérents.
- Ne peut administrer ou configurer l'application Archery Manager que si le Président lui a expressément accordé cette autorisation.

### Trésorier
- Dispose de l'ensemble des droits opérationnels du domaine financier de son entité, y compris les recettes et dépenses liées aux concours organisés par celle-ci.
- Le domaine comprend notamment cotisations, frais de participation des archers externes, achats, subventions, donations, remboursements, participations à des frais externes, frais de fonctionnement, abonnements, locations, licences et toute autre recette ou dépense.
- Ne dispose d'aucun droit fonctionnel hors du domaine financier au titre de sa fonction.

### Responsable informatique
- Est le gestionnaire principal de l'application Archery Manager pour l'entité : administration technique et gestion applicative dans le périmètre autorisé.
- N'exerce aucune fonction métier de l'entité et ne dispose d'aucun droit fonctionnel sur les adhérents, finances, affiliations, activités, compétitions, résultats, contenus ou autres domaines métier.
- Ne peut pas s'attribuer ou modifier les autorisations des autres gestionnaires.

### Attribution et modification des droits
Par défaut, seul le Président attribue, modifie ou retire les autorisations et droits associés aux fonctions ci-dessus et aux autres gestionnaires. Pendant une délégation présidentielle active, le Vice-président peut exercer ces pouvoirs, sauf toute action visant à révoquer, suspendre ou réduire les droits du Président titulaire. Une autorisation particulière peut permettre au Secrétaire d'effectuer certaines opérations d'administration de l'application, mais uniquement après décision explicite du Président. Le Responsable informatique administre l'application dans son périmètre technique sans pouvoir modifier la gouvernance ni les droits métier. Toute attribution ou modification est historisée.

La répartition des fonctions est contrôlée côté serveur. Un cumul par une même personne n'est jamais présumé : chaque fonction nécessite une attribution explicite et les droits résultent de chaque attribution séparément. Les quatre fonctions doivent toujours être couvertes par au moins deux personnes distinctes ; toute rupture temporaire de cette condition, notamment après perte de qualité d'adhérent, place l'entité en « Gouvernance à régulariser ».


### Clarification des quatre fonctions minimales et de l'administration applicative — règle validée

Les quatre fonctions obligatoires sont identifiées séparément : Président, Secrétaire, Trésorier et Responsable informatique. Elles sont attribuées nominativement dans chaque Organisation et Fédération, mais peuvent être cumulées par une même personne dans les limites de la règle définitive de répartition ci-dessous.

L'administration de l'application Archery Manager est un domaine séparé des fonctions métier de l'entité. Le Responsable informatique assure la gestion principale de l'application dans ce périmètre technique/applicatif, sans droit métier implicite sur les adhérents, affiliations, licences, finances, activités, parcours, feuilles de marque, résultats, compétitions, contenus ou documents. Il ne peut pas attribuer, modifier ou retirer les droits des autres gestionnaires. Par défaut, seul le Président attribue, modifie ou retire les autorisations et droits ; pendant une délégation présidentielle active, le Vice-président peut exercer ces pouvoirs, sauf à l'encontre du Président titulaire. Le Secrétaire peut intervenir sur l'administration de l'application uniquement sur autorisation explicite du Président ou du Vice-président délégué.

Les détails opérationnels de ce que recouvre l'administration applicative (assistance aux utilisateurs, gestion des comptes techniques, paramètres de fonctionnement, intégrations et diagnostic) restent à préciser avant implémentation ; cette précision ne modifie pas la séparation des droits déjà validée.


## 11. Périmètre complet du Responsable informatique — règle validée

Le Responsable informatique est chargé de **tout ce qui est technique et relatif à l'utilisation ou au fonctionnement de l'application Archery Manager dans son entité**. Cette responsabilité couvre notamment :

- **Comptes et accès techniques dans l'entité** : préparer et administrer les accès techniques des adhérents déjà autorisés par l'entité ; déclencher ou accompagner les invitations techniques ; activer, désactiver ou dépanner un accès à l'espace de l'entité lorsque la décision métier d'attribution ou de retrait a été prise par l'autorité compétente ; gérer les problèmes d'authentification, de connexion et de session. Il ne peut ni créer une identité personnelle à la place de l'utilisateur, ni accéder à son compte personnel, ni s'attribuer ou attribuer un rôle métier.
- **Configuration technique** : paramètres techniques de l'espace, préférences d'intégration, configuration des fonctionnalités et outils techniques mis à disposition de l'entité.
- **Exploitation** : suivi du fonctionnement de l'application, diagnostic des dysfonctionnements, incidents, disponibilité et remontée des anomalies.
- **Données et services techniques** : suivi des opérations techniques de sauvegarde, restauration, import, export, synchronisation et intégration, uniquement dans les limites des fonctions autorisées et sans accès métier général aux données.
- **Équipements et environnement** : accompagnement des utilisateurs pour leurs navigateurs, appareils, périphériques et conditions techniques d'accès.
- **Support** : assistance de premier niveau aux utilisateurs de l'entité et coordination avec le support Archery Manager.

Cette fonction **ne confère aucun droit métier ou financier par elle-même**. Le Responsable informatique ne peut pas attribuer, modifier ou retirer les rôles et permissions métier, modifier la gouvernance, révoquer un gestionnaire, ni exercer les pouvoirs réservés au Président. Il ne peut pas consulter le contenu des dossiers métier au seul motif qu'il administre techniquement l'application. Les opérations techniques sensibles et leurs accès éventuels sont journalisés et limités au strict besoin d'intervention.

La gestion technique d'un accès ne vaut donc jamais décision d'autorisation métier : le droit d'une personne à accéder à l'espace doit avoir été accordé selon le processus de gouvernance et les règles d'adhésion déjà validées.


### Règle définitive de répartition des quatre fonctions — validée par l'utilisateur

Les quatre responsabilités applicatives de gouvernance et d'administration dans Archery Manager sont requises pour chaque espace Organisation et Fédération : **Président, Secrétaire, Trésorier et Responsable informatique**. Elles doivent être attribuées nominativement, mais elles ne nécessitent pas quatre titulaires différents.

Les contraintes de répartition sont impératives :
- **Président** : une seule personne exerce la présidence de l'entité. Le Président dispose de tous les droits fonctionnels, financiers et administratifs dans le périmètre de son entité.
- **Trésorier** : son titulaire doit obligatoirement être une personne différente du Président.
- **Responsable informatique** : son titulaire doit obligatoirement être une personne différente du Président.
- **Secrétaire** : cette fonction peut être exercée par le Président ou par une autre personne.
- **Cumul Trésorier / Responsable informatique** : autorisé ; une même personne autre que le Président peut exercer les deux fonctions.
- **Secrétaire** : peut être cumulé avec la présidence, la trésorerie ou la responsabilité informatique, sous réserve de conserver au moins deux personnes distinctes pour l'ensemble des quatre fonctions.
- Tout autre cumul est possible dès lors qu'il respecte les contraintes ci-dessus et que chaque fonction est attribuée explicitement.

Il doit donc toujours y avoir **au moins deux personnes physiques distinctes** parmi les titulaires des quatre fonctions. Une seule personne ne peut jamais cumuler les quatre fonctions. Selon les cumuls retenus, les quatre fonctions peuvent être réparties entre deux, trois ou quatre personnes (ou davantage si des fonctions supplémentaires sont attribuées).

Le contrôle de ces contraintes est effectué côté serveur à chaque nomination, modification, transfert ou révocation. Une opération qui laisserait le Président sans titulaire, attribuerait la trésorerie ou la responsabilité informatique au Président, ou laisserait les quatre fonctions exercées par une seule personne doit être refusée. Le seuil de continuité de gouvernance est celui d'au moins deux personnes distinctes couvrant les quatre fonctions, et non de quatre gestionnaires distincts.



## 12. Séparation entre gouvernance statutaire et responsabilités applicatives — règle validée

Les quatre fonctions décrites dans ce document (Président, Secrétaire, Trésorier et Responsable informatique) sont des **responsabilités applicatives Archery Manager**. Elles servent exclusivement à définir les droits, les périmètres d'administration et les pouvoirs dans l'application. Elles ne constituent pas une définition du bureau légal ou statutaire de l'association.

La gouvernance statutaire de l'entité est un référentiel distinct. Elle décrit les personnes physiques déclarées comme dirigeants ou titulaires de fonctions conformément aux statuts et aux règles applicables à cette entité. Les fonctions, cumuls, conditions d'éligibilité et éventuelles obligations de composition dépendent du cadre juridique et statutaire effectivement applicable ; l'application ne doit pas déduire ces obligations des règles de rôles applicatifs ni imposer universellement une composition légale unique.

En conséquence :
- une personne peut être dirigeant statutaire sans disposer d'un accès de gestion à Archery Manager ;
- une personne peut recevoir une responsabilité applicative sans occuper la fonction statutaire de même intitulé ;
- une nomination, un cumul, une modification ou une révocation applicative ne modifie jamais automatiquement le bureau statutaire ;
- une modification statutaire ne modifie pas automatiquement les autorisations applicatives : celles-ci doivent suivre leur propre procédure ;
- les deux référentiels sont reliés aux personnes physiques concernées, mais conservent leurs propres dates, sources, statuts et historiques.

La séparation s'applique aux Organisations comme aux Fédérations. Toute vérification de conformité statutaire ou réglementaire doit être distincte du contrôle serveur des responsabilités applicatives défini dans les sections précédentes.


## 13. Droits opérationnels du Secrétaire — clarification validée

Le Secrétaire peut effectuer, par défaut, toutes les opérations fonctionnelles et métier de l'entité dans Archery Manager, à l'exception des opérations financières et des opérations de révocation. Il peut consulter l'intégralité des domaines, y compris les finances, en lecture seule. Il ne peut ni révoquer un adhérent ou un gestionnaire, ni révoquer ou réduire les accès d'une personne. Il ne peut pas non plus attribuer, modifier ou retirer les rôles et permissions, ces pouvoirs de gouvernance étant réservés au Président. La responsabilité de l'administration technique complète de l'application reste portée par le Responsable informatique ; toute intervention technique du Secrétaire est soumise à l'autorisation explicite du Président.
## 15. Séparation des responsabilités et continuité par suppléance — règles validées

### Séparation des responsabilités individuelles

Les responsabilités applicatives sont attribuées nominativement à des personnes physiques et leurs périmètres doivent rester distincts. Chaque fonction donne uniquement les droits nécessaires à son exercice, sauf la Présidence qui constitue l'exception et dispose de tous les droits dans l'entité.

- **Président** : tous les droits fonctionnels, financiers, administratifs et de gouvernance dans l'entité.
- **Secrétaire** : toutes les opérations fonctionnelles et métier non financières, à l'exception des opérations de révocation ; consultation de tous les domaines, finances comprises en lecture seule. Il ne peut pas attribuer ou modifier les rôles et permissions.
- **Trésorier** : opérations financières complètes dans l'entité ; aucun droit métier non financier au titre de cette fonction.
- **Responsable informatique** : administration technique complète de l'application dans le périmètre de l'entité ; aucun droit métier ou financier implicite et aucun pouvoir de gouvernance.
- Les cumuls de fonctions sont explicites, nominatifs et historisés. Ils ne sont jamais déduits d'une fonction statutaire.

### Redondance des droits et continuité

Chaque fonction doit disposer d'une couverture de continuité : en plus de son titulaire, au moins une autre personne physique doit être préalablement habilitée à assurer les opérations relevant de cette fonction. Cette habilitation de suppléance donne les droits nécessaires à la continuité, sans transférer automatiquement le titre ni la responsabilité principale du titulaire.

La suppléance est définie par fonction et par entité. Une même personne peut être désignée suppléante de plusieurs fonctions si chaque attribution est explicite et si les règles de séparation et de cumul restent respectées. Les titulaires, suppléants, périmètres, dates d'effet et changements sont historisés. Le système doit signaler toute fonction qui ne dispose plus de couverture de continuité.

### Vice-président obligatoire et délégation de la Présidence

Chaque Organisation et Fédération doit désigner nominativement un **Vice-président dans l'application dès le début de son fonctionnement**. Cette désignation préalable est obligatoire et distincte de l'activation d'une délégation.

Le Vice-président est le suppléant désigné pour la Présidence. Tant que la délégation n'est pas activée, sa seule qualité de Vice-président ne lui confère pas automatiquement tous les droits du Président.

Lorsque le Président ne peut plus exercer ses fonctions (indisponibilité, incapacité ou autre empêchement), il peut activer dans l'application une délégation au Vice-président désigné. Pendant la délégation :

- le Vice-président peut exercer l'ensemble des droits fonctionnels, financiers, administratifs et de gouvernance du Président dans l'entité ;
- il ne peut jamais révoquer, suspendre ou réduire les droits du Président ;
- il ne devient pas titulaire de la Présidence : le Président reste identifié comme titulaire tant que la succession n'a pas été régulièrement réalisée ;
- la délégation ne donne aucun droit dans une autre entité ni dans l'administration globale de la plateforme.

La délégation, son motif ou contexte, son auteur, le Vice-président bénéficiaire, sa date d'activation, sa date de fin et les opérations réalisées sous délégation sont historisés. Sa fin est enregistrée explicitement.

### Démission et succession

En cas de démission du Président, la délégation de suppléance ne remplace pas l'élection ou la procédure de désignation du nouveau Président. Le nouveau Président régulièrement élu et enregistré dans l'application devient le titulaire de la fonction et reçoit l'ensemble des droits présidentiels. La délégation de l'ancien Président prend fin et l'historique de la succession est conservé.

La désignation obligatoire d'un Vice-président doit être maintenue après chaque succession. Le nouveau Président doit donc disposer d'un Vice-président désigné dans l'application.

La délégation présidentielle est une délégation temporaire de l'exercice des pouvoirs, non un transfert de la fonction. Les règles de récupération exceptionnelle par Archery Manager restent applicables si le Président est dans l'incapacité d'activer lui-même la délégation ou si aucun accès opérationnel n'est possible ; cette procédure doit être sécurisée, vérifiée et journalisée.

## 16. Activation exceptionnelle de la délégation présidentielle sur alerte de l'entité — règle validée

Lorsque le Président est indisponible et ne peut pas activer lui-même la délégation, le Vice-président désigné ne s'accorde aucun droit de sa propre initiative. **Si une alerte provient directement de l'entité concernée**, l'équipe centrale Archery Manager peut activer la délégation temporaire au Vice-président.

L'alerte peut être transmise au nom de l'entité par son Secrétaire, son Trésorier ou son Responsable informatique. Chacun de ces trois responsables est habilité à déclencher cette alerte, sans que cela lui confère un pouvoir d'activation de la délégation. Archery Manager vérifie l'origine et la légitimité de l'alerte, identifie le Président titulaire et le Vice-président désigné, puis enregistre le motif, les vérifications, l'auteur de l'activation, la date et l'heure, le périmètre et la durée ou la condition de fin. L'activation et les opérations réalisées pendant la délégation sont historisées. Le Président titulaire est informé lorsque cela est possible.

Cette activation exceptionnelle est une mesure de continuité : elle ne transfère pas la présidence et ne permet jamais au Vice-président délégué de révoquer, suspendre ou réduire les droits du Président titulaire. Les modalités précises de vérification de l'alerte, les personnes habilitées à la transmettre et les modalités de fin de délégation restent à formaliser dans le workflow détaillé.


### Canaux de transmission de l'alerte — précision validée

L'alerte peut être transmise soit au moyen d'une fonction dédiée dans l'espace sécurisé de l'entité, accessible après authentification personnelle au Secrétaire, au Trésorier ou au Responsable informatique, soit par voie directe auprès de l'équipe centrale Archery Manager, en dehors de cette fonction dédiée. La voie directe devra permettre de vérifier l'identité de l'émetteur et son rattachement à l'entité. Quel que soit le canal, un historique consigne les faits rapportés, les circonstances, l'auteur, la date et l'heure, le canal utilisé, les vérifications effectuées, la décision prise et l'activation éventuelle. Les justificatifs éventuels sont protégés par des droits d'accès restreints.

## 14. Notification du Président lors d'une délégation exceptionnelle — règle validée

## 13 bis. Information obligatoire de tout bénéficiaire d'une délégation — règle validée

Toute personne à qui Archery Manager attribue une délégation de pouvoirs ou de droits doit être personnellement notifiée de cette attribution, quelle que soit sa fonction, son entité ou le périmètre concerné. La notification précise au minimum la nature de la délégation, son périmètre et sa date de prise d'effet. Elle est informative : le bénéficiaire n'a aucune acceptation, confirmation, réponse ou autre démarche à effectuer. Les droits prennent effet conformément à la décision d'attribution et ne sont pas subordonnés à la lecture, à la réception effective ou à une réponse du bénéficiaire. L'envoi et son état sont historisés. Cette règle générale s'applique à toutes les délégations ; elle ne remplace pas les notifications spécifiques dues au Président titulaire lors de l'activation ou de la fin de sa délégation.

Lorsqu'une délégation présidentielle est activée exceptionnellement par l'équipe centrale Archery Manager à la suite d'une alerte émise au nom de l'entité, le Président titulaire doit être informé dès que cela est possible. Son injoignabilité au moment de l'activation ne bloque pas la décision ni sa prise d'effet.

Le Président reçoit également une notification lorsque la délégation prend fin. La notification d'activation précise au minimum qu'une délégation a été activée, l'identité du Vice-président bénéficiaire, la date de prise d'effet et le motif communiqué, dans les limites des informations pouvant lui être communiquées de manière sécurisée. La notification de fin confirme la clôture de la délégation et la date de fin.

L'historique central conserve, pour chacune de ces notifications, l'événement déclencheur, le destinataire, le contenu ou la référence du message, le canal utilisé, les dates de préparation et d'envoi, ainsi que l'état de remise lorsqu'il est disponible. Une impossibilité de remise ou une absence de réponse est consignée et ne remet pas en cause rétroactivement l'activation ou la fin de délégation. Pour l'activation comme pour la fin de délégation, deux notifications sont déclenchées simultanément : une notification dans l'espace personnel Archery Manager du Président et un courriel à son adresse enregistrée. L'envoi par les deux canaux est tracé séparément. En cas d'échec d'envoi du courriel, trois nouvelles tentatives automatiques sont effectuées après l'envoi initial : 15 minutes, 2 heures, puis 24 heures après l'échec initial. Après ces trois tentatives, les envois automatiques cessent et l'échec définitif est signalé à l'équipe centrale Archery Manager, qui procède à une vérification humaine des coordonnées et peut tenter une prise de contact par un autre moyen. La notification dans l'application demeure indépendante des tentatives par courriel. L'échec ou l'impossibilité de remise d'un canal est historisé et ne bloque ni l'activation ni la fin de délégation.

## 15. Fin de la délégation présidentielle — modalités validées

La délégation présidentielle prend fin selon l'une des trois modalités suivantes :

1. **Reprise par le Président titulaire** : lorsqu'il est de nouveau en mesure d'exercer ses fonctions, le Président titulaire met fin lui-même à la délégation depuis son espace authentifié.
2. **Prise de fonction d'un nouveau Président** : après renouvellement du bureau, le Président en fonction (sortant) et le Secrétaire transmettent séparément à Archery Manager leurs signalements sur la nouvelle composition du bureau et l'identité du nouveau Président ou du Président reconduit. Lorsque le Président exerce également la fonction de Secrétaire, la seconde confirmation indépendante est demandée, dans cet ordre de priorité, au Secrétaire adjoint, puis au Trésorier, puis au Trésorier adjoint. Le déclarant secondaire doit toujours être une personne distincte du Président. Si aucun de ces titulaires n'est disponible et habilité, le dossier reste en attente d'une procédure de régularisation et la nouvelle présidence n'est pas enregistrée automatiquement. Après rapprochement des deux déclarations et vérification de leur concordance, Archery Manager enregistre la nouvelle présidence ; les droits présidentiels sont alors attribués au nouveau Président et la délégation antérieure prend fin.
3. **Décision de l'équipe centrale Archery Manager** : l'équipe centrale peut mettre fin à la délégation après vérification et par décision motivée lorsque les circonstances le justifient.

La date initialement prévue lors de l'activation reste un repère de suivi uniquement : elle ne constitue jamais, à elle seule, une modalité de fin ni une date d'expiration des droits. Le Vice-président bénéficiaire ne peut pas mettre fin lui-même à sa délégation pour modifier ses propres droits.

Chaque fin de délégation, prolongation ou intervention de l'équipe centrale est datée, attribuée à son auteur, motivée et historisée. L'historique conserve notamment le mode de fin, la date et l'heure effectives, le décideur lorsqu'il y en a un, le motif et les éventuelles opérations de clôture des droits temporaires.

Le Président titulaire est notifié de la fin de délégation dès que possible. Une impossibilité de remise de la notification est consignée sans empêcher la clôture effective de la délégation.

### Demande de prolongation de la délégation — règle validée

Lorsqu'une prolongation de la délégation temporaire est nécessaire, le Secrétaire de l'entité et le Vice-président bénéficiaire informent **séparément et directement** Archery Manager. Il s'agit de deux signalements indépendants : chacun est effectué par son propre auteur ; un signalement unique transmis par l'un au nom de l'autre ne remplace pas cette double information.

Les deux signalements portent sur la demande de prolongation, sa durée souhaitée, les circonstances qui la motivent et tout élément utile à son examen. Archery Manager rapproche les deux déclarations, vérifie leur concordance et consigne les éventuelles divergences ou demandes de complément. La demande et les deux signalements sont historisés avec l'identité et le rôle de chaque émetteur, le canal, les dates et heures de réception, le contenu, les vérifications et la décision finale.

Les signalements indépendants du Secrétaire et du Vice-président ainsi que la procédure d'examen décrite ci-dessous servent à documenter une demande ou une situation nécessitant un réexamen. Ils ne conditionnent pas le maintien des droits : aucune nouvelle demande, aucun signalement renouvelé et aucune approbation périodique ne sont nécessaires pour que la délégation continue après la date initialement prévue. Le Vice-président ne peut toutefois ni s'auto-désigner ni modifier seul sa propre habilitation. La décision d'autoriser ou de refuser la prolongation relève de l'équipe centrale Archery Manager, après rapprochement des deux signalements indépendants, vérification de leur concordance et examen des motifs et éléments communiqués. Cette compétence centrale est couverte par au moins deux personnes nominativement habilitées, selon le principe de redondance : un titulaire et un suppléant. L'un ou l'autre peut instruire et prendre la décision dans le cadre de son habilitation ; une décision conjointe n'est pas obligatoire. Le Vice-président bénéficiaire ne participe pas à la décision sur sa propre demande. Le décideur, les contrôles, les motifs, la durée accordée ou le refus et la date d'effet sont enregistrés. Les sept critères précédemment définis constituent des éléments de contrôle lorsqu'une demande ou un signalement appelle un réexamen par l'équipe centrale ; ils ne sont pas des conditions de renouvellement périodique et ne limitent pas la continuité des droits déjà actifs. En cas de divergence, de doute ou de dossier incomplet, l'équipe centrale demande les vérifications ou compléments nécessaires. Ces vérifications n'interrompent pas les droits déjà actifs : la délégation demeure en vigueur jusqu'à notification officielle de sa fin.

## Information séparée d'Archery Manager lors du renouvellement du bureau — règle validée

Lorsqu'un renouvellement ou une modification du bureau de l'entité intervient, le Président en fonction et le Secrétaire de l'entité informent **séparément** Archery Manager. Il s'agit de deux signalements distincts, effectués chacun par leur auteur auprès d'Archery Manager ; un signalement unique transmis par l'un au nom de l'autre ne remplace pas cette double information. Lorsque le Président exerce également la fonction de Secrétaire, la seconde confirmation indépendante est demandée, dans cet ordre de priorité, au Secrétaire adjoint, puis au Trésorier, puis au Trésorier adjoint. Le déclarant secondaire doit toujours être une personne distincte du Président. Si aucun de ces titulaires n'est disponible et habilité, le dossier reste en attente d'une procédure de régularisation et la nouvelle présidence n'est pas enregistrée automatiquement.

Chaque signalement porte sur la nouvelle composition du bureau et l'identité de la personne appelée à exercer la présidence. Archery Manager rapproche les deux informations, vérifie leur concordance et enregistre la nouvelle composition ainsi que l'identité du nouveau Président ou du Président reconduit. En cas de divergence ou d'information incomplète, le changement de présidence ne doit pas être considéré comme confirmé automatiquement : une vérification complémentaire est nécessaire.

Après l'enregistrement de la nouvelle présidence, le nouveau Président ou le Président reconduit décide librement de conserver ou de modifier les nominations et les droits applicatifs de l'entité, dans le respect des règles de gouvernance validées. Le renouvellement du bureau ne doit donc pas provoquer, à lui seul, une reconduction ou une révocation automatique de toutes les nominations applicatives. Les deux signalements, leur auteur, leur date, leur contenu, les vérifications, la décision d'enregistrement et les changements applicatifs ultérieurs sont historisés.

## 16. Règles générales de délégation des pouvoirs et des tâches — règle validée

Le Président établit les délégations temporaires de pouvoirs, de droits ou de tâches au sein de l'entité. Il désigne nominativement chaque bénéficiaire et définit le périmètre de la délégation, dans le respect des responsabilités, des habilitations et des règles de séparation des fonctions. Les délégations restent actives sans durée prédéfinie et sans renouvellement périodique ; elles demeurent en vigueur jusqu'à ce que le Président les modifie ou y mette fin. Aucun autre titulaire de fonction ne crée ou ne modifie de sa propre initiative une délégation de droits ou de pouvoirs. Le système de redondance fonctionnelle assure en amont qu'une autre personne est habilitée à assurer la continuité de chaque fonction ; la délégation décidée par le Président organise l'exercice effectif des pouvoirs, droits ou tâches concernés. Les opérations financières restent soumises aux réserves déjà définies et ne peuvent être confiées à un bénéficiaire qui n'est pas autorisé à les exercer. Toute création, modification ou fin de délégation, toute notification au bénéficiaire et toute opération réalisée dans le cadre de la délégation sont intégralement tracées. Le bénéficiaire est informé ; aucune acceptation ni démarche de sa part n'est requise.
