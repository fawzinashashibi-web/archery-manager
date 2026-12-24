# Lot 0 — Audit ciblé du modèle V1 en vue de V2

Date : 24 décembre 2026  
Référence : branche `feature/v2-lot0-foundation`, héritage de `feature/v1-lot4-hardening`  
État : audit documentaire du code ; aucune migration de données exécutée.

## 1. Persistance actuelle

La V1 repose sur IndexedDB côté navigateur :
- base : `archery-manager-local` ;
- version de schéma relevée : 7 ;
- magasins séparés par domaine : activités, participants, parcours, cibles, feuilles, résultats, archers, organisations, fédérations, adhésions, licences, équipements, règlements et médias ;
- migration de clés historiques localStorage vers IndexedDB, avec conservation d'une copie brute dans `legacyCollections` lorsque possible.

Les services sont explicitement orientés navigateur et IndexedDB. Ils ne constituent pas une couche d'accès multi-utilisateur côté serveur. La V2 devra créer des repositories serveur distincts et ne pas synchroniser aveuglément tous les magasins locaux vers PostgreSQL.

## 2. Modèles métier observés

### Identités et affiliations
- `Person` porte l'identité civile (prénom, nom, date de naissance, sexe facultatif, e-mail, téléphone, photo).
- `ArcherProfile` référence `Person` par `personId`.
- `Organization` et `Federation` sont des entités métier distinctes.
- `Membership` relie un `ArcherProfile` à une `Organization`.
- `OrganizationFederationAffiliation` relie une organisation à une fédération avec dates et statut.
- Le modèle V1 `License` référence un `membershipId` et un `federationId`, et stocke numéro/saison/statut.

**Conséquence V2 :** la licence doit être rattachée conceptuellement à l'Archer et à la Fédération, pas dépendre exclusivement d'une adhésion donnée. L'adhésion organisationnelle et la licence fédérale sont deux relations indépendantes. Les paiements de l'adhésion et les remises de licence devront également être séparés.

### Activités et participants
- `Activity` gère les types individuel/collectif/ouvert/compétition/amical, statuts, dates, organisation facultative et historique de clôture/réouverture.
- `ActivityParticipant` référence un profil Archer ou une identité visiteur sans profil permanent ; il conserve un instantané d'identité.
- Les inscriptions en compétition peuvent conserver un instantané du club et du numéro de licence.

**Conséquence V2 :** conserver l'identité historique du participant et les instantanés d'inscription ; distinguer participant authentifié, Archer non connecté et invité temporaire sans compte.

### Parcours, règlements et configurations
Les modèles séparent activités, parcours, cibles, composants, positions, formats de tir, configurations et instantanés de parcours/règlement.

**Conséquence V2 :** préserver les références immuables utilisées pour le calcul d'une feuille. Les versions de règlements et configurations ne doivent pas être modifiées rétroactivement.

### Feuilles et résultats
- `ScoreSheet` distingue les saisies individuelles, les rôles marqueur/contre-marqueur, les révisions et plusieurs états de workflow.
- `OfficialScore` est distinct des feuilles sources.
- Les corrections, contestations, notifications, réceptions et résolutions sont des objets dédiés.
- Les feuilles conservent des références d'instantanés et des identités historiques.

**Conséquence V2 :** ne pas fusionner feuilles, résultats officiels, publications et Score Cards. Conserver les chaînes de révision et la provenance des résultats.

### Médias
- `MediaAsset` conserve actuellement un `Blob` dans IndexedDB.
- Le service valide le type MIME, la signature du fichier et une limite de taille ; il crée des URL objet temporaires révoquées explicitement.
- Les références aux images sont utilisées par les organisations, activités, cibles et instantanés.

**Conséquence V2 :** stocker le binaire dans Supabase Storage privé par défaut ; PostgreSQL conserve métadonnées, propriétaire, périmètre, clé Storage et références. Les politiques Storage doivent vérifier les mêmes droits que les tables.

## 3. Écarts structurels entre V1 et V2

1. **Absence de compte propriétaire central :** les modèles V1 n'ont pas de lien systématique vers un compte Auth unique et ses rôles multi-espaces.
2. **Identifiants locaux non suffisants :** un UUID métier n'est pas une preuve d'identité ni d'autorisation.
3. **Licence dépendante d'une adhésion :** à revoir pour exprimer une licence stable Archer–Fédération, même en cas de changement d'organisation.
4. **Données locales partagées sur un appareil :** IndexedDB ne fournit pas le cloisonnement multi-comptes requis.
5. **Autorisations non centralisées :** les contrôles d'interface/services navigateur devront être réimplémentés et testés côté serveur/RLS.
6. **Médias locaux :** les Blob IndexedDB devront être migrés ou réimportés dans un stockage distant avec des ACL dédiées.
7. **Données de démonstration et références :** les fixtures V1 ne doivent pas être importées comme des données réelles ni considérées comme des identités authentifiées.

## 4. Stratégie de réutilisation

- Réutiliser les règles métier validées, les états, les instantanés et les invariants de calcul après audit.
- Reconcevoir les tables et contraintes PostgreSQL pour les relations multi-utilisateurs.
- Garder les modèles TypeScript métier lorsque leur sémantique reste valide, mais introduire des DTO et repositories adaptés au serveur.
- Conserver V1 comme référence et ne pas supprimer son fonctionnement IndexedDB pendant le développement V2.
- Prévoir une stratégie de migration explicite seulement après définition du périmètre, des propriétaires, des doublons et des consentements. Aucun transfert automatique des données locales n'est autorisé à ce stade.

## 5. Points à vérifier avant clôture de l'audit

- Champs complets et contraintes de tous les modèles d'identité, affiliation, licence, activité, feuille et résultat.
- Services de correction/contestation et transitions exactes des workflows.
- Règles de suppression du compte Archer et séparation entre copie personnelle et archive organisateur/fédération.
- Conservation historique et accès restreint après fin d'affiliation.
- Relations entre comptes de connexion, personnes civiles, profils Archer et rôles organisationnels/fédéraux.

## 6. Conclusion provisoire

La V1 fournit un socle métier riche, notamment pour activités, parcours, feuilles, résultats, licences et instantanés. Elle n'est pas une architecture multi-utilisateur prête à publier : la couche identité, les relations de propriété, les permissions serveur, les politiques RLS et le stockage distant doivent être conçus pour V2.

Aucune table SQL ni politique RLS n'est générée dans le cadre de cet audit.


## 7. Complément d'audit — champs et relations vérifiés dans les modèles TypeScript

Les fichiers suivants ont été relus directement dans la branche de référence V2. Cet inventaire décrit les modèles V1 observés ; il ne signifie pas que leurs champs doivent être recopiés tels quels dans PostgreSQL.

### Identité et rattachement Archer

- `Person` : identifiant, prénom, nom, date de naissance facultative, sexe facultatif, e-mail, téléphone, photo, dates de création et de mise à jour.
- `ArcherProfile` : identifiant, `personId`, statut actif/inactif, dates de création et de mise à jour.
- Aucun lien direct vers un compte Auth n'est porté par ces deux modèles. V2 doit donc distinguer explicitement le compte de connexion, la personne civile et le profil Archer. Un Archer peut avoir un profil métier sans que ce profil soit assimilé à l'identité d'authentification.

### Organisation, Fédération et affiliation

- `Organization` : nom, nom court, ville, code pays, type d'organisation, statut juridique facultatif, description, référence du logo, état actif/inactif et horodatages.
- `Federation` : nom, code pays, abréviation, site web, URL de référence des règlements, état actif/inactif et horodatages.
- `OrganizationFederationAffiliation` : relation Organisation–Fédération, dates de début/fin et statut actif/inactif/terminé.
- L'affiliation est une relation datée autonome. V2 devra préserver son historique et distinguer l'affiliation d'une organisation de la licence personnelle d'un Archer.

### Adhésions et licences

- `Membership` : référence ArcherProfile et Organisation, dates de début/fin, saison, statut actif/inactif/terminé et horodatages.
- `License` : référence `membershipId` et `federationId`, numéro, saison, dates de validité, statut actif/inactif/expiré et horodatages.
- Le lien V1 entre licence et adhésion est trop contraignant pour le fonctionnement V2 validé : une licence fédérale doit rester rattachée à l'Archer et à la Fédération, indépendamment d'un changement d'organisation. L'historique des adhésions et celui des licences doivent rester distincts.

### Activités, participants et instantanés

- `Activity` : organisation facultative, logo propre à l'événement, titre, type, statut, description, lieu, dates de début/fin, activation de la saisie des scores, historique append-only des clôtures/réouvertures et horodatages.
- `ActivityParticipant` : activité, statut d'inscription/présence/retrait/participation terminée, arrivée éventuelle, catégories déclarée et confirmée, instantané d'identité, instantané d'inscription en compétition, rattachement éventuel à un profil Archer ou identité visiteur.
- L'instantané d'inscription en compétition conserve notamment l'organisation déclarée, son nom, le numéro de licence et les dates/auteurs de mise à jour. Ces données historiques ne doivent pas être recalculées depuis les affiliations actuelles.

### Feuilles de marque et résultats officiels

- `ScoreSheet` : activité, parcours, participant, rôle de saisie (simple/marqueur/contre-marqueur), liens de contre-marque et de révision, identifiants de correction/litige, numéro de révision, total, spots, cibles et flèches tirées, cibles validées, instantanés d'inscription, de parcours et de règlement, format de tir, catégorie de score, peloton, état de workflow, auteur de saisie et horodatages du cycle.
- `OfficialScore` : participant et parcours, identité figée, instantanés d'inscription/parcours/règlement, format et catégorie de score, références des feuilles sources, méthode de consolidation, peloton, score sportif et score officiel distincts, spots, état, litiges et corrections en attente, auteur et dates de réception/validation.
- Les modèles dédiés de réception, notification et résolution conservent la provenance des saisies, les divergences et les décisions de l'organisateur. Les feuilles sources et le résultat officiel consolidé sont des objets distincts ; leur fusion ferait perdre la traçabilité.

### Conséquences de conception V2 confirmées

1. Ajouter une relation explicite entre compte Auth et personne civile, sans confondre compte, ArcherProfile, adhésion et licence.
2. Prévoir des relations datées et historisées pour les adhésions, licences et affiliations Organisation–Fédération.
3. Préserver les instantanés d'identité et d'inscription attachés aux activités, feuilles et résultats.
4. Conserver une provenance explicite des saisies et des consolidations officielles, avec historique append-only des révisions et décisions.
5. Appliquer les permissions au niveau serveur à chaque lecture et écriture ; les identifiants de personne ou de profil présents dans une requête ne prouvent jamais que l'utilisateur connecté peut agir au nom de cette personne.
6. Définir les règles de conservation et de suppression avant de traduire ces objets historiques en tables et politiques RLS.

Cet audit reste à compléter sur les services de workflow, les transitions détaillées de litiges/corrections, les archives et suppressions de comptes, les données médicales d'urgence et les règles de conservation.