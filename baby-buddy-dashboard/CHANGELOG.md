# Changelog

# 1.7.5

## Français

- Si la session Home Assistant expire, le formulaire de repas garde la saisie et permet de vérifier la connexion sans renvoyer le repas. Le message distingue ce cas d’un refus de Baby Buddy.
- La vue Journée passe au jour suivant à minuit ou au réveil de la tablette. Si vous consultez une autre date, elle reste sélectionnée.
- Dans Croissance, un biberon entièrement refusé compte pour 0 mL dans le graphique et la moyenne. Une tétée sans quantité reste distincte.
- Le formulaire signale quand le total du lait non bu dépasse la quantité du biberon. Les saisies existantes sont conservées.
- L’âge affiché tient compte de la longueur réelle des mois et des changements d’heure.
- Mise à jour de la dépendance de compilation `semver` vers la version 6.3.2.

## English

- If your Home Assistant session expires, the feeding form keeps your draft and lets you check the connection without resubmitting. The message distinguishes this from Baby Buddy denying access.
- The Day view rolls over at midnight or when the tablet wakes up. If you’re looking at a different date, it stays selected.
- In Growth, a fully refused bottle counts as 0 mL in the chart and the average. Nursing sessions without a measured amount remain separate.
- The form warns you when the total uneaten milk exceeds the amount in the bottle. Existing entries are kept.
- The displayed age now accounts for the actual length of each month and daylight saving changes.
- Updated the `semver` build dependency to 6.3.2.

# 1.7.4

## Français

- Une actualisation ne bloque plus la modification de l’heure de début d’un minuteur resté inchangé.
- Quand un autre appareil arrête le minuteur, il disparaît de la liste à la prochaine synchronisation. Si le formulaire est ouvert, il garde la saisie et explique pourquoi l’enregistrement est bloqué.
- Renvoyer la même saisie de lait non bu ne crée plus de doublon. Les données existantes restent inchangées.
- Si la photo est inaccessible, le tableau de bord affiche l’icône du profil.

## English

- Refreshing no longer blocks edits to a timer’s start time when it hasn’t changed.
- When another device stops a timer, it disappears from the list on the next sync. An open form keeps your draft and explains why you can no longer save it.
- Resending the same uneaten milk entry no longer creates a duplicate. Existing records are unchanged.
- If a photo is unavailable, the dashboard shows the profile icon instead.

# 1.7.3

## Français

- Modifier une note, une mesure ou une quantité ne réécrit plus les autres champs. Les horaires non modifiés gardent leurs secondes, et les notes facultatives peuvent être effacées.
- Deux appareils peuvent corriger des champs différents d’une occurrence de lait non bu sans se réécrire mutuellement. Un stock non chargé s’affiche comme indisponible plutôt qu’à zéro.
- Les sommeils à cheval sur minuit sont répartis entre les jours concernés. Les dates de poids et de taille ne reculent plus d’un jour selon le fuseau. La journée distingue le lait proposé du lait bu, et les solides ne gonflent plus les totaux de lait.
- Les détails techniques des formulaires sont copiables et incluent la version du dashboard, sans reprendre les notes, les identifiants ni les horaires exacts.
- Les graphiques tiennent sur un écran de 320 px. Les occurrences éditables et les dialogues se pilotent au clavier ; l’abandon d’un minuteur demande une confirmation.
- Le guide Home Assistant corrige l’authentification du capteur et garde les informations du minuteur jusqu’à vérification de l’enregistrement.

## English

- Editing a note, measurement or amount no longer rewrites unrelated fields. Unchanged times retain their seconds, and optional notes can be cleared.
- Editing separate fields of the same uneaten-milk entry from two devices no longer overwrites the other change. Stock that has not loaded is shown as unavailable, not zero.
- Sleep that crosses midnight is split between calendar days. Weight and height dates no longer slip back a day in some time zones. Day view distinguishes offered milk from consumed milk, and solid meals no longer inflate milk totals.
- Copyable form diagnostics include the dashboard version without sharing notes, identifiers or exact times.
- Charts fit 320 px screens. Editable entries and dialogs support keyboard use; discarding a timer requires confirmation.
- The Home Assistant guide fixes sensor authentication and keeps the timer details until its entry has been verified.

# 1.7.2

## Français

- La roue crantée sépare les réglages en trois onglets : Aperçu, Croissance et Unités d’affichage.

## English

- The settings gear groups options under three tabs: Overview, Growth and Display units.

# 1.7.1

## Français

- La roue crantée permet de choisir les unités d’affichage du poids, de la taille, de la température et du lait pour ce navigateur. Les formulaires et les relevés Baby Buddy ne sont pas modifiés.
- Si un repas ne s’enregistre pas, les détails à copier distinguent la vérification locale de la requête serveur et indiquent les décalages UTC du navigateur sans révéler les horaires. Si Baby Buddy ne précise pas quel horaire est en cause, aucun champ n’est surligné à tort.
- Le lait non bu peut être rattaché au bon biberon, même après minuit. Il corrige la quantité bue de ce repas quelle que soit la période affichée, sans toucher au stock.

## English

- The settings gear lets you choose display units for weight, length, temperature and milk in this browser without changing entry forms or Baby Buddy records.
- When a feeding won’t save, the copyable details distinguish a local check from a server request and show the browser’s UTC offsets without revealing the actual times. If Baby Buddy doesn’t name a time field, the form no longer highlights one by guesswork.
- You can link uneaten milk to its bottle, even after midnight. It adjusts what was drunk for that feeding in every period, without changing stock.

# 1.7.0

## Français

- Dans la vue Journée, touchez la date pour ouvrir le calendrier et retrouver directement une journée passée. Les flèches et le bouton « Aujourd’hui » restent disponibles. Les sommeils y affichent leur durée.
- Les formulaires transmettent les dates et heures avec un fuseau : repas, tirages, changes, sommeils, temps sur le ventre, notes, lait non bu et réglages de minuteur. Cela corrige un décalage possible entre le navigateur et Baby Buddy, y compris pour un biberon saisi après coup.
- Quand on modifie un repas, seuls les champs modifiés sont envoyés. Un changement de quantité ou d’heure de fin ne réécrit plus le début enregistré, même si le formulaire n’affiche pas les secondes. Déplacer le début d’un repas conserve sa durée. Les horaires impossibles ou ambigus lors d’un changement d’heure sont signalés avant l’envoi.
- Le formulaire de repas explique les refus courants de Baby Buddy : heure future, ordre des horaires, chevauchement ou quantité invalide. Les messages sont disponibles en français et en anglais, sans recopier la réponse brute de l’API.
- Les dépendances de sécurité du backend et les outils de build du frontend ont été mis à jour.
- Les tirages dont le début et la fin sont identiques restent modifiables. La modification n’envoie que les champs changés et ne duplique pas l’indication du sein dans la note.
- Après une actualisation lente ou partielle, le dashboard garde les données déjà chargées. Il relance la synchronisation après une coupure ou un retour dans l’application, sans laisser les réponses d’une ancienne vue ou d’un autre enfant remplacer l’affichage.
- Un minuteur reste affiché tant que l’enregistrement de son activité n’est pas confirmé. En cas de coupure, le dashboard indique quoi vérifier avant de réessayer. Pour un sommeil lancé par minuteur, un chevauchement est signalé avec le type et les horaires du sommeil ou de la sieste en conflit.
- Le stock estimé indique le stock actuel, quelle que soit la période sélectionnée. Les volumes tirés, donnés au biberon ou non bus restent propres à la période. Dans la vue Croissance en période Jour, les durées de sommeil sont arrondies à une décimale.
- L’affichage des longues périodes demande moins de calculs, même avec un minuteur actif. Des tests mobiles couvrent la reprise et l’enregistrement, et un contrôle de disponibilité vérifie la connexion à Baby Buddy.

## English

- In the Day view, tap the date to open the calendar and jump straight to a past day. The arrows and Today button are still there. Sleep entries now show their duration.
- Forms send time-zone-aware timestamps for feedings, pumping, diaper changes, sleep, tummy time, notes, uneaten milk, and timer settings. This fixes a possible offset between the browser and Baby Buddy, including when logging a bottle after the fact.
- Editing a feeding sends only the fields you change. Changing the amount or end time keeps the original start, including any seconds not shown in the form. Moving the start preserves the feeding’s duration. The form flags ambiguous or nonexistent times around daylight-saving changes before saving.
- The feeding form explains common Baby Buddy rejections, such as a future time, invalid time order, an overlap, or an invalid amount. Messages are available in English and French and do not display the raw API response.
- Updated the backend and frontend build dependencies to address security advisories.
- Pumping records with the same start and end time can still be edited. The form sends only changed fields and no longer duplicates the breast selection in the note.
- The dashboard keeps loaded data when a refresh is slow or incomplete. It refreshes again after reconnecting or returning to the app, and ignores late responses for a previous view or another child.
- A timer stays visible until its activity is confirmed saved. If the connection drops, the dashboard tells you what to check before trying again. A sleep timer that overlaps sleep already logged shows the conflicting entry’s type and times.
- Estimated milk stock shows the current balance, regardless of the period selected. Pumped, bottled, and uneaten amounts still follow the selected period. The daily Growth chart rounds sleep durations to one decimal place.
- Long periods take less work to display, even with a running timer. Mobile tests cover reconnecting and saving, and a readiness check verifies the connection to Baby Buddy.

# 1.6.1

- Les allaitements au sein sont désormais enregistrés sans quantité estimée et ne réduisent jamais le stock de lait maternel.
- La vue Croissance comptabilise les allaitements même sans volume : points roses indépendants en temporalité Jour et courbe rose quotidienne sur les périodes plus longues.
- Les repas mesurés restent orange et conservent leur quantité en mL, sans addition artificielle avec les occurrences d’allaitement.
- Les axes du graphique Jour ne sont affichés que lorsqu’ils sont utiles, notamment pour distinguer une journée mixte allaitement et repas mesurés.
- Les anciennes quantités éventuellement présentes sur des allaitements sont ignorées dans les totaux, graphiques et calculs de stock.
- Mise à jour de la dépendance de développement `nanoid` vers la version 3.3.18 et retrait d’un ancien fichier de travail VS Code.

# 1.6.0

- Clarification bilingue des prérequis : le Dashboard nécessite une instance Baby Buddy existante, mais pas l’intégration Home Assistant Baby Buddy séparée.
- Distinction explicite avec les exemples de cartes, helpers et scripts HAOS, qui nécessitent à la fois Baby Buddy et l’intégration communautaire Home Assistant.
- Première publication regroupée depuis l’ouverture publique du dépôt et la mise en place des branches protégées.

# 1.5.9

- Harmonisation du symbole français des heures en `h` minuscule dans les tuiles, listes, graphiques et durées relatives.
- Documentation Home Assistant désormais bilingue anglais/français et explication du sélecteur de langue persistant.

# 1.5.8

- Adaptation de la couleur de la barre du minuteur au type d’occurrence actif : orange pour les repas, violet pour le sommeil et rose pour le temps sur le ventre.

# 1.5.7

- Application du cadre de largeur maîtrisée à tous les contrôles temporels natifs, y compris les champs de date des formulaires Poids et Taille.

# 1.5.6

- Encadrement indépendant des contrôles date/heure natifs afin que leur largeur interne propre au navigateur ne puisse plus dépasser visuellement des formulaires.

# 1.5.5

- Compensation ciblée de la largeur intrinsèque ajoutée par iPadOS aux champs date/heure afin de les aligner exactement avec les autres champs.

# 1.5.4

- Renforcement de la mise en page des champs date/heure natifs sur Safari/iPadOS afin de conserver la marge intérieure des formulaires.

# 1.5.3

- Traduction explicite des bulles natives de validation selon la langue sélectionnée dans le dashboard, indépendamment de la langue du navigateur ou de l’appareil.
- Correction du dépassement horizontal des champs, notamment les sélecteurs de date et d’heure sur Safari/iPadOS.

# 1.5.2

- Quantité de repas rendue obligatoire avec saisie au millilitre près.
- Détection des chevauchements de sommeil et de sieste avec message détaillé et traduit en français/anglais.
- Effacement immédiat des anciennes erreurs lorsqu’un champ est corrigé.
- Clarification du formulaire de lait non bu sans suggérer une seconde déduction du stock.
- Sélection du type de change rendue explicite et obligatoire.
- Messages d’erreur traduits et différenciés pour les champs incomplets ou invalides, les doublons, les problèmes de connexion, les refus d’accès et les erreurs serveur.

# 1.5.1

- Correction de la soumission tactile des formulaires sur Safari/iPadOS.
- Affichage localisé des heures en anglais dans Journée et Routine, avec indicateurs AM/PM.
- Ajout explicite de la langue active aux contrôles natifs des formulaires.
- Affichage d’un message explicite lorsque Baby Buddy refuse un enregistrement ou que l’heure de fin précède l’heure de début.

# 1.5.0

- Ajout d’un sélecteur de langue compact français/anglais dans l’en-tête.
- Traduction complète des vues, tuiles, formulaires, graphiques, infobulles, fenêtres d’occurrences, réglages et messages d’état.
- Adaptation des dates, heures, durées et libellés Baby Buddy à la langue active.
- Conservation du choix de langue dans les préférences locales du navigateur.
- Séparation stricte entre les traductions d’interface et les identifiants techniques/API afin de préserver les données et les occurrences existantes.
- Ajout de tests garantissant la parité des catalogues français et anglais.

# 1.4.20

- Blocage de la lecture de fichiers hors du frontend compilé.
- Ajout d'une authentification HTTP Basic obligatoire pour les installations autonomes ; l'add-on conserve l'authentification par ingress Home Assistant.
- Limitation de la taille des requêtes et du stockage persistant du lait non bu, avec diffusion progressive des réponses Baby Buddy.
- Mise à niveau des dépendances Python et JavaScript concernées par des avis de sécurité.
- Restriction des serveurs de développement locaux à l'interface de boucle locale.
- Épinglage des actions de publication sur des commits immuables.
- Construction du frontend sur l'architecture native avant l'assemblage de
  l'image aarch64, afin d'éviter l'exécution instable de Node sous QEMU.
- Migration des images de base Home Assistant vers le Dockerfile, conformément au format Supervisor actuel.

# 1.4.19

- Préparation de la distribution publique du fork sans modification du comportement du dashboard.
- Correction des métadonnées du dépôt et ajout de la traduction française des réglages Home Assistant.
- Ajout des installations Docker Compose, Docker autonome et développement local Windows, avec persistance du lait non bu.
- Ajout des validations CI multi-architecture et de la publication optionnelle d’images GHCR.
- Validation du support Home Assistant actuel sur amd64 et aarch64 ; retrait des images 32 bits obsolètes qui n’étaient plus publiées.

## Rework initiale

- Ajout des vues Vue d’ensemble, Croissance, Journée et Routine.
- Ajout du sélecteur de période partagé, des filtres de routine et des cartes configurables.
- Ajout du suivi des tirages de lait, du stock estimé et du choix sein gauche, sein droit ou deux seins.
- Ajout des formulaires d’édition et de suppression avec confirmation pour les occurrences.
- Ajout des indicateurs de repas, sommeil, changes, tirage et temps sur le ventre.
- Amélioration des tooltips, de la chronologie quotidienne et des unités mL/L.
- Correction des libellés français, des unités d’heures et de la compilation JSX.
# 1.3.0

- Ajout d’une occurrence « Lait non bu » qui retire du stock sans créer de repas.
- Correction des données manquantes pour la temporalité « Jour » dans Croissance.
- Optimisation de la temporalité « Total » dans Croissance.
- Masquage des graphiques repas et sommeil de la Vue d’ensemble en temporalité « Jour ».

# 1.4.0

- Ajout d’une icône de biberon barré pour le lait non bu et passage de cette donnée en gris.
- Mise à jour du stock de la Vue d’ensemble et ajout du lait non bu dans la chronologie Journée.
- Nouvelle chronologie Journée en arbre alterné.
- Correction de l’enregistrement en un seul appui dans les formulaires tactiles.
- Affichage permanent des dernières mesures de poids et de taille dans Croissance.
- Adaptation de Croissance en période Jour avec les repas et sommeils positionnés par heure.

# 1.4.1

- Rétablissement des tuiles Repas et Sommeil dans Croissance en période Jour avec des totaux journaliers.
- Étalonnage du graphique de stock de lait sur 24 heures en période Jour.
- Protection contre les réponses de période obsolètes lors d’un changement rapide de temporalité.
- Réparation des réglages de tuiles et ajout des réglages Repas et Sommeil pour Croissance.
- Passage de l’icône et du formulaire Lait non bu au gris.

# 1.4.2

- Ajout du temps sur le ventre à Croissance avec résumé, graphique et réglages dédiés.
- Application des mêmes temporalités que le sommeil, dont l’échelle sur 24 heures en période Jour.
- Ajout du temps sur le ventre à la grille et aux filtres de Routine comme activité chronométrée.
- Épaississement léger des barres horaires du stock de lait en période Jour.

# 1.4.3

- Correction du rendu des barres du stock de lait sur l’axe temporel Jour avec une largeur visuelle fixe.

# 1.4.4

- Réduction de moitié de la largeur des barres horaires du stock de lait en période Jour.

# 1.4.5

- Remplacement du libellé « Vue d’ensemble » par « Aperçu » dans l’onglet et les réglages.

# 1.4.6

- Remplacement de l’icône de l’onglet Aperçu par un œil.

# 1.4.7

- Correction de la sélection des séries Tiré et Lait non bu dans le graphique de stock.
- Ajout du nom du mouvement dans le bandeau de détail sélectionné.
- Correction du chevauchement des onglets Aperçu et Croissance sur mobile.

# 1.4.8

- Activation de la sélection Au biberon avec son libellé et sa quantité dans le graphique de stock.
- Suppression des zones de clic à 0 mL qui pouvaient intercepter une autre occurrence en période Jour.

# 1.4.9

- Refonte du sélecteur d’enfant dans le style visuel sombre de l’add-on.

# 1.4.10

- Déplacement du sélecteur d’enfant à côté du prénom sous la forme d’un chevron compact, sans répétition du prénom actif.

# 1.4.11

- Remplacement du libellé « Au biberon » par « Lait maternel au biberon » dans les affichages de stock.

# 1.4.12

- Traduction complète des types et méthodes de repas provenant de Baby Buddy, dont « parent fed » et « self fed ».
- Traduction des derniers libellés anglais dans les occurrences, les notes, les mesures et le minuteur.

# 1.4.13

- Correction du lait non bu : il réduit désormais les quantités réellement bues sans être déduit une seconde fois du stock.
- Application du calcul net aux résumés et graphiques de repas dans Aperçu et Croissance.
- Remplacement de « to » par « à » dans les plages horaires.

# 1.4.14

- Affichage de la quantité nette et du lait non bu directement dans les repas récents, avec association au dernier biberon de lait maternel de la journée.
- Application de cette association aux totaux, moyennes et graphiques de Croissance pour toutes les temporalités.

# 1.4.15

- Ajout d’une bulle Lait non bu dans Croissance : total pour Jour et moyenne quotidienne pour les autres temporalités.
- Ajout du réglage indépendant « Résumé du lait non bu » dans les réglages de Croissance.

# 1.4.16

- Déplacement de la bulle Lait non bu juste après la bulle Repas dans Croissance et dans l’ordre des réglages.

# 1.4.17

- Définition des réglages initiaux : Temps sur le ventre masqué dans Aperçu, et Lait non bu ainsi que les deux tuiles Temps sur le ventre masqués dans Croissance.
- Conservation des préférences personnalisées de chaque utilisateur après leur premier réglage.

# 1.4.18

- Correction de « Voir les occurrences » dans Aperçu et Croissance grâce à une clé de date stable, indépendante du libellé localisé affiché dans les graphiques.
