# Archery Manager V2 — recherche transversale

État : cadrage fonctionnel à conserver pour une version ultérieure. Cette fonctionnalité n'est pas intégrée au Lot 0 et ne doit pas retarder la validation ni l'intégration des fondations déjà développées.

## 1. Objectif

Mettre à disposition une recherche intelligente, simple d'accès et cohérente dans les quatre espaces d'Archery Manager :

- Visiteur ;
- Archer ;
- Organisation ;
- Fédération.

La recherche doit permettre de retrouver des personnes, des entités et des informations ou ressources métier, selon le périmètre autorisé à l'utilisateur. Elle doit être accessible depuis le menu général et depuis l'espace actif, sans multiplier des moteurs indépendants.

## 2. Expérience attendue

- Une barre de recherche commune, visible depuis le menu général sur ordinateur, tablette et smartphone.
- Un accès équivalent dans chaque espace, avec un périmètre et des suggestions adaptés au contexte courant.
- Une recherche progressive dès la saisie, avec suggestions classées par type : personnes/archers, organisations, fédérations, activités/événements, parcours, résultats, documents et contenus, selon les droits.
- Une page ou un panneau de résultats complet, avec filtres par catégorie, pertinence et éventuellement période.
- Des libellés compréhensibles, des extraits de contexte et une navigation directe vers les ressources autorisées.
- Une recherche tolérante aux accents, à la casse, aux variantes usuelles et aux petites erreurs de saisie.
- Des messages explicites lorsqu'aucun résultat autorisé ne correspond à la requête.

La recherche doit rester utilisable au clavier et au tactile, être accessible et ne pas imposer une interaction conversationnelle ou un assistant IA.

## 3. Périmètres par espace

### Visiteur

Recherche dans les informations explicitement publiques : organisations et fédérations ayant une fiche publique, événements publiés, actualités et documents publiés, ainsi que les cartes publiques des Archers inscrits (prénom, nom et ville par défaut, sous réserve de leurs réglages de visibilité). Un visiteur peut retrouver un Archer et, après authentification, lui adresser un message interne. L'adresse e-mail de l'Archer n'est jamais affichée publiquement. Aucune autre coordonnée privée, information interne ou ressource non publiée ne doit apparaître.

### Archer

Recherche dans ses propres informations et ressources, ses activités et résultats accessibles, les contenus publics, ainsi que les informations d'organisations ou de fédérations auxquelles il peut accéder selon ses relations actives et les règles métier. La recherche ne doit pas révéler l'existence de dossiers privés auxquels il n'a pas accès.

### Organisation

Recherche dans le périmètre de l'organisation concernée : membres et dossiers accessibles, responsables, activités, compétitions, parcours, feuilles, résultats, documents et contenus, en appliquant les droits précis du rôle, de la mission, de l'état de la ressource et de la relation active. Les espaces d'autres organisations restent cloisonnés.

### Fédération

Recherche dans le périmètre de la fédération : organisations affiliées et informations auxquelles la fédération a effectivement accès, archers affiliés selon les règles de visibilité et de partage, compétitions, résultats, documents et contenus fédéraux. Les données privées propres aux organisations ou aux archers ne deviennent pas consultables par le seul fait qu'ils sont affiliés.

## 4. Principes de sécurité impératifs

1. La recherche n'est jamais un droit d'accès supplémentaire : elle applique exactement les autorisations métier existantes.
2. Chaque résultat est autorisé côté serveur avant d'être renvoyé ; masquer un résultat uniquement dans l'interface est insuffisant.
3. Les règles RLS et les contrôles métier restent applicables aux résultats, aux suggestions, aux compteurs, aux extraits et aux filtres.
4. Aucun résultat ne doit permettre de déduire l'existence d'une ressource privée par un compteur, un message d'erreur ou une suggestion.
5. Les changements d'adhésion, d'affiliation, de rôle, de délégation, de publication ou de partage doivent immédiatement modifier le périmètre des résultats.
6. Les données sensibles, notamment les informations médicales d'urgence, les contacts privés, les secrets d'authentification et les éléments internes d'audit, sont exclues de l'index de recherche général.
7. Les recherches et consultations sensibles sont journalisées uniquement dans la mesure nécessaire à la sécurité et à l'audit, sans conserver inutilement le texte libre des requêtes.

## 5. Approche technique recommandée

Pour une première version, privilégier une recherche déterministe côté PostgreSQL : index plein texte, normalisation des accents et, si nécessaire, tolérance aux fautes via index adaptés. L'API de recherche est centralisée côté serveur et retourne des références typées vers les ressources, sans exposer de colonnes non nécessaires.

Ne pas introduire immédiatement de moteur externe, de vecteurs, d'embeddings ou de traitement par IA. Une recherche sémantique ou conversationnelle pourra être évaluée plus tard, après mesure des usages, des volumes, des coûts et des garanties de confidentialité.

L'index de recherche ne doit pas devenir une copie autonome des autorisations. Les droits sont recalculés ou vérifiés au moment de la requête et de l'ouverture de chaque résultat.

## 6. Découpage de réalisation proposé

1. Définir le catalogue des types de ressources recherchables et leurs règles d'accès.
2. Construire un service serveur unique et ses tests d'isolation entre Visiteur, Archer, Organisation et Fédération.
3. Ajouter la barre commune et les suggestions dans la navigation générale.
4. Ajouter les filtres et résultats détaillés dans chaque espace.
5. Mesurer pertinence, temps de réponse et absence de fuite inter-entités avant ouverture à l'ensemble des utilisateurs.
6. Envisager ensuite seulement une recherche sémantique, si un besoin réel le justifie.

## 7. Impact sur les fondations V2 actuelles

Aucune refonte des comptes, rôles, appartenances, entités, délégations ou déclarations de gouvernance n'est nécessaire. Aucune migration de base de données du Lot 0 ne doit être modifiée uniquement pour anticiper cette fonctionnalité.

La recherche réutilisera les identités, relations, périmètres et autorisations déjà construits. Son développement sera planifié dans un lot fonctionnel ultérieur, après stabilisation des règles d'accès nécessaires. Le présent document fixe le principe et les garde-fous sans engager une implémentation prématurée.
