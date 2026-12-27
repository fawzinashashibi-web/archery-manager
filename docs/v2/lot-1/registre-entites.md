# Lot 1 — Registres initiaux des entités

**État :** socle commun, registres Organisation, adhésions, gouvernance applicative et contrôle des accès livrés et validés par CI. Le présent document conserve l'inventaire des règles et des évolutions associées.  
**Migration :** `20261225000300_v2_entity_registry_foundation.sql`

## Périmètre livré

Les tables `organizations` et `federations` constituent les registres privés des entités. Elles comportent un identifiant UUID, un nom d'affichage, une dénomination légale facultative, le compte personnel à l'origine de la création et les horodatages.

La création passe par deux fonctions RPC sécurisées du schéma privé :

- `app_private.create_organization(display_name, legal_name)`
- `app_private.create_federation(display_name, legal_name)`

Chaque fonction :
1. exige une session authentifiée ;
2. vérifie que le compte personnel existe et que son état est `active` ;
3. crée l'entité avec l'identité issue de `auth.uid()`, jamais avec un identifiant fourni par le navigateur ;
4. écrit un événement dans `audit_events` ;
5. retourne l'identifiant de la nouvelle entité.

Les tables n'accordent aucun privilège direct à `anon` ou `authenticated`. RLS est activé et forcé. L'accès direct est réservé au rôle serveur de confiance.

## Frontière fonctionnelle volontaire

Le compte créateur reste conservé comme information de provenance. Depuis la migration 0012, la création d'une Organisation en brouillon crée atomiquement une adhésion fondatrice active et attribue au créateur la responsabilité applicative de Président à titre provisoire, afin qu'il puisse préparer la fiche avant vérification. Cette attribution est distincte du registre des mandats statutaires. Les autres responsabilités ne sont pas inventées ni attribuées automatiquement. Pour une Fédération, le créateur reste un demandeur : aucun droit de gestion fédérale n'est attribué avant vérification et activation.

Aucune visibilité publique n'est créée. Aucune donnée d'adhérent, licence ou paiement n'est encore stockée par ces registres.

## Tests associés

Le test pgTAP vérifie notamment :
- RLS activé et forcé sur les deux registres ;
- absence de politiques d'accès direct ;
- absence de privilèges de table pour les rôles navigateur ;
- privilèges explicites du rôle serveur ;
- exposition des RPC à l'utilisateur authentifié seulement ;
- impossibilité pour un utilisateur authentifié d'écrire directement dans le journal d'audit.

Les tests doivent être exécutés par le workflow GitHub Actions avant de considérer cette migration validée.

## API boundary hardening

La migration 0004 ajoute les deux fonctions publiques `public.create_organization` et `public.create_federation`, seules entrées RPC exposées à PostgREST. Elles appellent les implémentations du schéma non exposé `app_private` et conservent le contrôle de l'identité via `auth.uid()`.

La migration 0005 retire les droits d'exécution des rôles API sur les fonctions internes et retire l'usage du schéma privé aux comptes authentifiés. Seuls les wrappers publics sont exécutables par `authenticated`. Les tests pgTAP vérifient explicitement cette séparation.


## Registre des adhésions aux Organisations

La migration 0006 ajoute deux structures privées :

- `organization_memberships` conserve les périodes d'adhésion confirmées d'un compte personnel à une Organisation, avec dates d'effet et état actif/terminé ;
- `organization_membership_events` conserve l'historique métier append-only des admissions enregistrées, renouvellements, démissions déclarées, fins d'adhésion et corrections.

Une contrainte unique partielle empêche deux périodes d'adhésion actives simultanées pour le même compte dans la même Organisation. Une nouvelle période peut être enregistrée après la clôture de la précédente. L'historique des événements ne peut être ni modifié ni supprimé par les privilèges SQL ordinaires.

Cette migration ne crée volontairement aucun formulaire de candidature ni RPC accessible au navigateur. Elle ne permet pas de déduire qu'un Secrétaire a le pouvoir de décider une admission : la décision collégiale préalable et sa preuve doivent être vérifiées dans le workflow métier à venir. L'acteur qui enregistre administrativement un événement est distinct de la source de décision déclarée. Les accès restent réservés au serveur de confiance jusqu'à la mise en place des autorisations métier et des politiques RLS adaptées.

Les tests pgTAP associés contrôlent RLS, les privilèges, l'unicité d'une adhésion active et la protection de l'historique.


## Registre des décisions collégiales d'adhésion

La migration 0007 ajoute `organization_membership_decisions`, un registre privé et append-only des décisions du corps collégial compétent concernant une première admission ou un renouvellement. Chaque entrée identifie l'Organisation, le compte concerné, la nature et le résultat de la décision, sa date, le corps compétent, le compte qui l'a transcrite et une référence restreinte vers la source faisant autorité.

La personne qui enregistre la décision n'est pas assimilée à l'organe qui l'a prise. Le champ `recorded_by_account_id` ne confère donc aucun pouvoir de décision. Le registre ne stocke pas le procès-verbal complet ni de données personnelles superflues.

Ce registre prépare le contrôle métier : une première adhésion ne pourra être administrativement enregistrée qu'après vérification d'une décision préalable d'admission favorable. Pour les renouvellements, l'absence de décision contraire ne doit pas être interprétée comme une nouvelle décision négative ; le workflow appliquera la règle de renouvellement validée. La démission reste un événement distinct, fondé sur la déclaration de l'adhérent, et ne dépend pas d'une autorisation présidentielle.

Aucune interface ni RPC utilisateur n'est encore exposée. Les vérifications d'autorité, la concordance entre décision et période d'adhésion, ainsi que l'administration par le Secrétaire seront ajoutées dans le service métier avec les contrôles d'accès correspondants.

Le test pgTAP vérifie le cloisonnement, l'append-only, les privilèges du serveur et les contraintes de typologie des décisions.


## Responsabilités applicatives des Organisations

La migration 0008 ajoute le registre privé `organization_office_assignments` et son historique append-only `organization_office_assignment_events`. Les responsabilités applicatives représentées sont le Président, le Secrétaire, le Trésorier, le responsable informatique et le Vice-président. Elles définissent les habilitations dans Archery Manager et ne constituent pas le registre des mandats statutaires de l'association.

Les contraintes structurelles appliquent les règles déjà définies :

- une seule attribution active par fonction et par Organisation ;
- toute personne nommée doit être membre actif de l'Organisation ;
- le Président ne peut pas cumuler la fonction de Trésorier ni celle de responsable informatique ;
- le Secrétaire peut également être Président ;
- le Trésorier et le responsable informatique peuvent être la même personne ;
- une attribution terminée est conservée ; sa suppression est interdite et son historique est append-only.

Le Vice-président est enregistré comme responsabilité applicative distincte ; sa désignation nominative est obligatoire, mais cette seule attribution ne lui confère aucun droit applicatif de Président. Les adjoints ne sont pas des titulaires statutaires : leurs missions, délégations et activations temporaires seront conservées dans des registres distincts.

La migration ne crée aucun droit d'accès navigateur ni RPC. Le rôle serveur peut créer et terminer les attributions, mais ne peut pas les supprimer. Le service métier devra contrôler l'autorité du Président pour les nominations et révocations, conserver le motif, et appliquer les règles de continuité (notamment le maintien d'au moins deux personnes autorisées à gérer l'espace). La modification de la composition du bureau ne sera activée qu'après les notifications indépendantes requises du Président et du Secrétaire. Ces contrôles ne sont pas réputés satisfaits par la simple présence d'une ligne dans le registre. Lorsque le Président exerce également la fonction de Secrétaire, la seconde confirmation indépendante est demandée, dans cet ordre, au Secrétaire adjoint, puis au Trésorier, puis au Trésorier adjoint. La personne qui confirme doit être distincte du Président ; le rapprochement des deux déclarations reste obligatoire.

Le test pgTAP vérifie le cloisonnement RLS, les privilèges, l'unicité des responsabilités actives, les contraintes de compatibilité et la protection de l'historique.


## Adjoints et activations temporaires

La migration 0009 ajoute des registres distincts pour les adjoints du Secrétaire et du Trésorier, les missions qui leur sont confiées, leurs activations temporaires et la délégation présidentielle au Vice-président.

Les règles structurelles appliquées par la base sont les suivantes :

- seul le titulaire actif du Secrétariat ou de la Trésorerie peut nommer son propre adjoint ;
- l'adjoint doit être membre actif de la même Organisation ;
- les missions sont enregistrées comme descriptions historiques et ne constituent pas, à elles seules, des permissions exécutables ;
- l'activation d'un adjoint est explicite, datée et motivée ; elle ne découle pas automatiquement de l'absence du titulaire ;
- la délégation au Vice-président est séparée des adjoints et exige soit une demande explicite du Président en fonction, soit une procédure exceptionnelle centrale référencée ;
- le Vice-président ne peut jamais déclencher lui-même sa propre activation ;
- les activations et désactivations produisent un historique append-only ;
- une adhésion, une responsabilité applicative ou une nomination d'adjoint ne peut être clôturée tant que les délégations qui en dépendent sont encore actives.

Ces tables restent privées, sous RLS forcé, sans accès direct des rôles navigateur. Le rôle serveur peut gérer les cycles de vie autorisés, mais ne peut pas supprimer les enregistrements historiques.

**Limites à traiter dans le service métier avant toute ouverture fonctionnelle :** contrôle de l'acteur qui demande une activation d'adjoint ; vérification de l'alerte émise par l'entité et de l'équipe centrale dans le cas exceptionnel de délégation présidentielle ; application effective des permissions temporaires ; interdiction pour l'adjoint du Trésorier d'exécuter des encaissements ou paiements ; révocation réservée au Président ; maintien d'au moins deux gestionnaires autorisés ; notifications indépendantes du Président et du Secrétaire et rapprochement de leurs déclarations.

Le test pgTAP associé vérifie le cloisonnement, les privilèges, les déclencheurs de validation, les unicités actives et les protections de cycle de vie. La migration doit être considérée comme validée uniquement après réussite du workflow de tests de base de données.


## Signalements indépendants lors d'un changement de bureau

La migration 0010 ajoute un cycle de changement de bureau, deux déclarations immuables et un historique append-only. Le Président en fonction ouvre le cycle et transmet le premier signalement. Le second déclarant est contrôlé à partir des fonctions et nominations actives de l'Organisation.

Si le Président et le Secrétaire sont deux personnes différentes, le second signalement doit provenir du Secrétaire. S'ils sont la même personne, le système applique l'ordre de priorité validé : Secrétaire adjoint, Trésorier, puis Trésorier adjoint. Le déclarant doit être une personne distincte du Président. En l'absence de tout déclarant alternatif actif et habilité, le dossier est bloqué pour régularisation ; aucune confirmation automatique n'est possible.

Les deux compositions sont comparées exactement. Le contenu de l'instantané reste générique : les champs des mandats statutaires ne sont pas figés à ce stade, conformément à la décision de définir ultérieurement ces mandats selon le type d'entité. Seule l'identité du nouveau Président est identifiée séparément pour le contrôle du changement de présidence. Si elles concordent, le cycle conserve la composition confirmée et l'identité du nouveau Président. En cas de divergence, le cycle est placé en état divergent et aucune nouvelle présidence n'est confirmée. Les rapports et événements restent historisés et ne peuvent pas être modifiés ou supprimés. La confirmation du bureau ne modifie pas automatiquement les responsabilités applicatives, les nominations d'adjoints ni leurs délégations : leur conservation ou leur modification relève du nouveau Président selon les règles de gouvernance. La seule clôture automatique prévue à cette étape est celle de la délégation présidentielle temporaire au Vice-président, conformément à la règle validée de fin de délégation lors de l'enregistrement d'une nouvelle présidence.

Les registres sont privés, sous RLS forcé et sans lecture directe depuis le navigateur. Les RPC authentifiées d'ouverture et de dépôt dérivent l'identité du déclarant de `auth.uid()` ; les contrôles de fonction, d'adhésion et d'indépendance sont exécutés en base. La migration 0011 ajoute une RPC de lecture participant-scoped : le Président et le second déclarant éligible peuvent consulter l'état du cycle, mais chacun ne voit que sa propre déclaration avant rapprochement. Le second déclarant ne peut pas soumettre avant l'enregistrement du signalement du Président. La composition finale n'est visible qu'après confirmation, par les deux déclarants et le nouveau Président. Les autres comptes, même titulaires d'une autre fonction, n'ont aucun accès à ce cycle ; un compte non autorisé ne peut pas non plus sonder l'existence d'un cycle.


Le service TypeScript `lib/v2/organizations/board-change-service.ts` fournit les appels typés d'ouverture, de dépôt et de lecture. Il n'accepte jamais d'identifiant de déclarant : l'identité est portée par la session Auth et contrôlée par les RPC et déclencheurs SQL. Les tests unitaires couvrent les appels, les erreurs, les instantanés JSON génériques et la validation du payload de lecture. La migration 0011 et ses assertions pgTAP sont intégrées à la suite complète. Le scénario complémentaire vérifie le recours au Trésorier lorsque le Président cumule également le Secrétariat et qu'aucun Secrétaire adjoint actif n'est disponible.


## Création et accès provisoire du créateur d'une Organisation

La migration 0012 ajoute un état de vérification distinct (draft, pending_verification, verified, rejected) aux Organisations et Fédérations. La création d'une Organisation reste en brouillon et réalise dans une seule transaction :

- l'enregistrement de l'entité avec son créateur ;
- l'enregistrement d'une adhésion fondatrice active ;
- l'événement append-only correspondant, identifié comme événement de fondation système ;
- l'attribution provisoire de la responsabilité applicative de Président au créateur ;
- l'événement d'audit de création.

Cette responsabilité est une habilitation applicative provisoire et ne prétend pas désigner le Président statutaire de l'association. Les autres responsabilités obligatoires doivent être nommées selon les règles de gouvernance ; elles ne sont pas artificiellement affectées au créateur. La création d'une Fédération reste une demande en brouillon et ne confère pas de droits de gestion fédérale.

La RPC public.get_my_organizations() ne retourne que les Organisations pour lesquelles le compte authentifié possède simultanément une adhésion active et une responsabilité applicative active. Aucun identifiant de compte n'est fourni par le navigateur et aucune lecture directe des tables n'est ouverte.

La migration 0013 ajoute public.update_my_organization_draft(...). Seul le Président applicatif provisoire actif peut modifier le nom d'affichage et la dénomination légale d'une fiche en brouillon. Le RPC refuse les comptes tiers, les responsables non autorisés et toute modification après vérification. Chaque modification produit un événement dans le journal d'audit append-only. Aucune mise à jour directe des tables n'est accordée au navigateur.

Les migrations 0012 et 0013 sont validées par la CI Supabase locale. La migration 0012 ajoute 15 assertions pgTAP ; la migration 0013 ajoute 8 assertions. Le total est de 158 assertions réussies sur 12 fichiers de test, validation sur le commit 8ef63c4.


## Durcissement du cycle de changement de bureau — 27 décembre 2026

Les migrations de durcissement ajoutées après la première version du workflow précisent les conditions d'habilitation :

- Une nomination d'adjoint ne suffit jamais à lui donner le rôle de déclarant de remplacement. Le Secrétaire adjoint ou le Trésorier adjoint ne devient éligible qu'au cours d'une activation temporaire explicitement enregistrée, dont la période couvre l'instant de l'opération.
- Les nominations et activations doivent être en vigueur à la date/heure de l'opération. Une nomination future ou une activation terminée ne peut ni autoriser la lecture du cycle, ni être retenue comme déclarant, ni permettre le dépôt d'une déclaration.
- La recherche du second déclarant suit l'ordre métier validé et saute les personnes non encore en fonction, les comptes inactifs, les adhésions inactives, les accès d'espace suspendus et les adjoints non activés. Si aucun déclarant indépendant effectif n'existe, le workflow reste bloqué pour régularisation ou examen central.
- Les deux déclarations d'un cycle divergent restent conservées sans modification. Le Président peut ouvrir un nouveau cycle après cette divergence ; les nouvelles déclarations sont attachées au nouvel identifiant de cycle et ne remplacent jamais les précédentes.

Migrations de durcissement : 20261226002200, 20261226002300, 20261227002200, 20261227002300 et 20261227002400. Les tests pgTAP couvrent notamment l'activation temporaire des adjoints, les nominations futures et le redémarrage d'une procédure après divergence. Le test de régression du redémarrage couvre la conservation des deux déclarations divergentes et l'ouverture d'un nouveau cycle indépendant. La suite complète a été exécutée avec succès le 27 décembre 2026 sur le commit `0e7d334` : les contrôles applicatifs et les tests de base de données ont tous réussi.


## Calendrier des activités de l'Organisation

L'espace Organisation comprend un calendrier collectif mensuel qui distingue les entraînements de l'Organisation, les compétitions et les événements. Il permet de créer, modifier et annuler une activité, avec motif d'annulation et historique d'état. Les dates sont saisies et affichées selon l'heure locale de Paris. La consultation du calendrier ne donne jamais accès aux entraînements individuels, feuilles de marque ou analyses privées des archers. La publication est réservée au Président ou au Vice-président pendant une délégation présidentielle active.

## Notifications personnelles

La page « Mes notifications » est accessible depuis le compte personnel. Elle présente les notifications destinées exclusivement au compte connecté, leur date, leur état de lecture et l'accès à la démarche concernée. Le marquage comme lu est réalisé par une RPC qui vérifie le destinataire en base. Les notifications liées à une demande de fermeture de compte sont adressées aux responsables concernés de chaque Organisation ; aucune notification ne révèle les données d'un autre espace ou d'un autre compte.

## Validation CI — 27 décembre 2026

Le dernier passage complet sur le commit `0e7d334` est réussi :
- suite de base de données Supabase locale : succès ;
- suite applicative, contrôle TypeScript, ESLint ciblé, build de production et diagnostic ESLint complet : succès.

La confirmation du marquage des notifications et les tests d'isolation entre destinataires sont ajoutés ensuite ; leur validation est suivie par la CI sur le commit `e6bbe17`.


## Acceptation de la règle de fermeture du compte

La création du compte Archer exige une confirmation explicite de la règle de fermeture différée applicable lorsqu'un compte exerce des responsabilités dans une entité. La version acceptée et l'horodatage sont enregistrés lors de la création du compte personnel. Au moment de demander la fermeture, l'utilisateur doit confirmer à nouveau les conditions : préavis de 30 jours calendaires, information des entités concernées, maintien des accès pendant le préavis et possibilité d'annulation jusqu'à l'échéance. Le registre de la demande conserve l'horodatage de cette seconde confirmation. La fermeture du compte reste distincte d'une demande de suppression des données personnelles.


## Données de profil Archer accessibles aux Organisations d'affiliation

Les Organisations auxquelles l'archer adhère peuvent consulter, pour la gestion de l'adhésion, son adresse e-mail, sa photo, sa date de naissance (ou l'âge calculé) et les numéros de ses licences fédérales. Les numéros de licence sont rattachés à la fédération correspondante et à l'affiliation concernée. L'accès est limité aux Organisations auxquelles l'archer est effectivement affilié ; il ne s'étend pas aux autres Organisations.

Ces mêmes informations restent privées vis-à-vis des visiteurs et des autres archers par défaut. L'archer peut consentir séparément à l'affichage public ou à leur visibilité par les autres archers. Le consentement d'affichage ne conditionne pas l'accès de l'Organisation d'affiliation pour la gestion de l'adhésion. L'adresse e-mail n'est jamais publique par défaut et ne doit pas être exposée aux autres archers ; les prises de contact publiques passent par la messagerie interne.

Lors de toute inscription à une compétition officielle ou amicale, les informations nécessaires sont demandées à l'archer ou confirmées avec lui afin de déterminer la catégorie de tir applicable. La catégorie déclarée et la catégorie confirmée restent enregistrées dans l'instantané de participation, indépendamment des modifications ultérieures du profil.

Le nom, le prénom et la ville restent visibles publiquement par défaut, conformément à la carte d'identité Archer minimale recherchable.


## Clôture du socle commun et de la gestion des accès — 27 décembre 2026

La tranche de fondation est désormais intégrée et validée sur la branche `feature/v2-lot0-foundation`.

- Le compte personnel unique et l'authentification sont communs aux espaces ; les accès Organisation restent liés à une adhésion active et à un accès d'espace effectif.
- Les opérations protégées de l'Organisation contrôlent l'accès effectif, y compris les fonctions de gouvernance, l'administration des adhésions, les consultations financières, les opérations techniques et les notifications liées aux changements de bureau.
- La suspension ou la fin d'un accès d'espace ne supprime ni le compte personnel ni l'historique de l'adhésion ; elle retire les droits et la visibilité sur l'espace concerné.
- Les profils Archer restent cloisonnés par audience. Les données privées de gestion d'adhésion et les photos ne sont accessibles qu'aux Organisations d'affiliation et responsables autorisés selon les règles définies ; elles ne deviennent pas publiques par défaut.
- L'Archer dispose depuis son profil et les paramètres du compte d'une rubrique permanente de sécurité pour modifier son mot de passe. La vérification du mot de passe actuel est requise ; la procédure de récupération par e-mail reste disponible.
- Les notifications de changement de bureau sont adressées indépendamment aux personnes concernées et renvoient vers la démarche de l'Organisation correspondante.

### Validation finale

Commit de code : `0738cd579c5f69b3a42584934af7e98682822061`.

- CI applicative : succès — tests applicatifs, TypeScript, lint ciblé, build de production et diagnostic ESLint complet.
- CI Supabase locale : succès — réinitialisation de la base, application de toutes les migrations et **633 assertions pgTAP réussies sur 65 fichiers de test**.
- Aucun déploiement ni aucune migration n'a été exécuté sur le projet Supabase distant.

Le socle est prêt pour les essais fonctionnels sur l'environnement de développement. Les lots suivants pourront compléter les domaines métier qui ne relèvent pas de cette fondation.
