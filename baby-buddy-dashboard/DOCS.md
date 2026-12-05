# Baby Buddy Dashboard Rework

[English](#english) · [Français](#français)

## English

### Requirements

This add-on runs on Home Assistant OS with Home Assistant Core 2026.4.0 or newer. It does not replace Baby Buddy. To display your own records, you need a working Baby Buddy instance reachable from Home Assistant, its base URL and its API key.

The separate community Home Assistant Baby Buddy integration is **not required** for this Dashboard add-on, which communicates directly with the Baby Buddy API. It is required only if you also want to use the example Lovelace cards, helpers, and HAOS scripts provided in the repository.

### Connection

- **Baby Buddy URL**: base URL reachable from the add-on, including `http://` or `https://`, without `/api` at the end. A local hostname or address works if the add-on can reach it. `localhost` points to the add-on itself, not another app or machine.
- **API key**: the token from your Baby Buddy account settings. Paste just the key here, without the `Token ` prefix used by the separate Lovelace REST sensor example.
- **Refresh interval**: delay between refreshes, from 5 to 300 seconds.
- **Demo mode**: fictional data without a Baby Buddy connection.
- **Unit system**: metric or imperial labels.

After saving the configuration, start the add-on and use **Open Web UI** or its sidebar entry.

### Connection interruptions

If a refresh fails, the dashboard keeps any data it has already loaded for the selected view. Use the refresh button to check again. The dashboard also refreshes when you return to the app or your connection is restored.

If a save could not be confirmed, check the activity in **Day** or check the active timers before trying again. The dashboard never automatically repeats a write whose outcome is unknown.

For diagnostics, the authenticated `/api/ready` route checks that the Dashboard can reach the Baby Buddy API and returns only a readiness status. `/healthz` reports whether the Dashboard process is running.

### Day view and feeding times

In **Day**, tap the date to open the calendar and jump directly to a past day. Use the arrows to move day by day or **Today** to return to the current date.

Feeding times are entered in your device’s local time. If you edit only the end time or the amount, the dashboard leaves the original start time untouched, including seconds not shown in the form. When the clocks change, choose a different time if the one entered is skipped or occurs twice.

If an error offers **Technical details**, open it and use **Copy details**. This can help with feedings, sleep, pumping, tummy time and diaper changes. The report tells us which action failed and whether the form reached the request stage. For feeding times it can include the browser’s UTC offsets, not the actual times. The report leaves out dates, notes and raw server responses. Review the copied text before sharing it with your Baby Buddy and dashboard versions. Please don’t include API keys or full logs.

### Language selection

Use the compact **FR / EN** selector in the dashboard header to change the interface language immediately. Views, cards, forms, buttons, charts, tooltips, dates, times, activity labels, and validation or error messages are translated together.

The preference is stored locally in the browser, so each device or browser profile can keep its own language. This setting changes only the displayed interface; it does not translate or alter Baby Buddy records or the technical values sent to its API. French is the default until a preference is saved.

The labels shown on the add-on **Configuration** tab are also available in English and French and follow the language selected in Home Assistant.

### Display units

On installation, the dashboard displays values as before. Open the **settings gear** and select the **Display units** tab, next to **Overview** and **Growth**, to choose separate units for weight, length, temperature and milk volume. The selection applies to cards, graphs and tooltips in this browser. It never changes entry forms or writes to Baby Buddy.

If you choose a display unit, first confirm the unit already used for those readings. The dashboard cannot tell kilograms from pounds by looking at the saved number. Leave the recorded unit unspecified if you are unsure or if your history mixes storage units. **As recorded** displays the original values again. Milk conversion supports mL records (and US fluid ounces for display); stock math still uses the original volumes, and mixed food totals are not treated as liquid.

### Direct breastfeeding

When the feeding method is the left breast, right breast, or both breasts, the form does not request or send an estimated amount. Direct breastfeeding therefore never removes milk from the estimated stock.

The Growth view still records these feedings as occurrences. In the Day period they appear as individual pink points, while measured feedings remain orange. Longer periods show the daily breastfeeding count in pink alongside measured feeding volumes without adding the two values together. Any amount stored on an older direct-breastfeeding record is ignored by dashboard totals, charts, and stock calculations.

### Uneaten milk persistence

Uneaten-milk occurrences belong only to this dashboard and are saved in the add-on's persistent `/data` storage. They never create another feeding in Baby Buddy.

When logging uneaten milk, choose the matching breast-milk bottle, including one from before midnight. The consumed volume is corrected on the bottle’s date, even if you record the leftover the next day. The leftover itself stays on the date you recorded for it. If you leave it unlinked, it stays visible without reducing any meal. Older entries keep the previous matching rule until you edit the link.

- amount actually consumed = feeding amount − associated uneaten milk;
- estimated stock = pumped milk − breast milk put in bottles;
- uneaten milk is not deducted from stock a second time.

The historical `baby-buddy-dashboard` slug preserves compatibility with existing installations. Do not install this fork alongside the original add-on on the same Home Assistant instance.

### Backup

Include the add-on data in your Home Assistant backups. Never publish your API key or a copy of the `/data` directory.

---

## Français

### Prérequis

Cet add-on s’installe sur Home Assistant OS avec Home Assistant Core 2026.4.0 ou plus récent. Il ne remplace pas Baby Buddy. Pour afficher vos relevés, il faut une instance Baby Buddy fonctionnelle et joignable depuis Home Assistant, son URL de base et sa clé API.

L’intégration communautaire Home Assistant Baby Buddy séparée n’est **pas obligatoire** pour cet add-on Dashboard, qui communique directement avec l’API Baby Buddy. Elle devient obligatoire uniquement si vous souhaitez également utiliser les exemples de cartes Lovelace, helpers et scripts HAOS fournis dans le dépôt.

### Connexion

- **URL de Baby Buddy** : URL de base joignable depuis l’add-on, avec `http://` ou `https://`, sans `/api` à la fin. Un nom ou une adresse locale convient si l’add-on peut y accéder. `localhost` désigne l’add-on lui-même, pas une autre application ou machine.
- **Clé API** : jeton disponible dans les réglages du compte Baby Buddy. Collez uniquement la clé, sans le préfixe `Token ` utilisé dans l’exemple de capteur REST Lovelace séparé.
- **Intervalle d’actualisation** : délai entre deux actualisations, de 5 à 300 secondes.
- **Mode démonstration** : données fictives sans connexion à Baby Buddy.
- **Système d’unités** : libellés métriques ou impériaux.

Après enregistrement de la configuration, démarrez l’add-on et utilisez **Ouvrir l’interface Web** ou l’entrée de la barre latérale.

### Coupures de connexion

Si l’actualisation échoue, le dashboard conserve les données déjà chargées pour la vue sélectionnée. Utilisez le bouton d’actualisation pour vérifier de nouveau. Le dashboard s’actualise aussi au retour dans l’application ou au rétablissement de la connexion.

Si un enregistrement n’a pas pu être confirmé, vérifiez l’occurrence dans **Journée** ou consultez les minuteurs actifs avant de réessayer. Le dashboard ne renvoie jamais automatiquement une écriture dont le résultat est inconnu.

Pour le diagnostic, la route authentifiée `/api/ready` vérifie que le Dashboard peut joindre l’API Baby Buddy et renvoie uniquement un état de disponibilité. `/healthz` indique si le processus du Dashboard fonctionne.

### Vue Journée et horaires des repas

Dans **Journée**, touchez la date pour ouvrir le calendrier et accéder directement à une journée passée. Les flèches avancent ou reculent d’un jour ; **Aujourd’hui** revient à la date du jour.

Les horaires de repas se saisissent dans le fuseau local de votre appareil. Si vous modifiez seulement la fin ou la quantité, le dashboard ne touche pas à l’heure de début enregistrée, même si le formulaire n’affiche pas les secondes. Lors d’un changement d’heure, choisissez une autre heure si celle que vous saisissez n’existe pas ou se répète.

Si une erreur propose **Détails techniques**, ouvrez-les puis utilisez **Copier les détails**. Cela peut aider pour les repas, les sommeils, les tirages, le temps sur le ventre et les changes. Le rapport indique l’action tentée et si le formulaire a atteint l’étape de la requête. Pour les horaires d’un repas, il peut indiquer les décalages UTC du navigateur sans inclure les heures elles-mêmes. Il ne contient ni dates, ni notes, ni réponse brute du serveur. Relisez le texte copié avant de le partager avec les versions de Baby Buddy et du dashboard. N’incluez pas de clé API ni de journaux complets.

### Choix de la langue

Le sélecteur compact **FR / EN** placé dans l’en-tête change immédiatement la langue du dashboard. Les vues, tuiles, formulaires, boutons, graphiques, infobulles, dates, heures, libellés d’activités et messages de validation ou d’erreur sont traduits ensemble.

La préférence est mémorisée localement dans le navigateur : chaque appareil ou profil de navigateur peut donc conserver sa propre langue. Ce réglage modifie uniquement l’interface affichée ; il ne traduit ni ne modifie les occurrences Baby Buddy ou les valeurs techniques envoyées à son API. Le français est utilisé par défaut jusqu’à l’enregistrement d’un choix.

Les libellés de l’onglet **Configuration** de l’add-on sont également disponibles en anglais et en français et suivent la langue choisie dans Home Assistant.

### Unités d’affichage

À l’installation, l’affichage reste inchangé. Ouvre la **roue crantée**, puis l’onglet **Unités d’affichage**, à côté d’**Aperçu** et **Croissance**, pour choisir séparément les unités du poids, de la taille, de la température et du volume de lait. Les cartes, graphiques et infobulles de ce navigateur suivent tes choix. Ni les formulaires de saisie ni les relevés Baby Buddy ne sont modifiés.

Pour convertir, confirme d’abord l’unité dans laquelle tes relevés ont été saisis. Un nombre seul ne permet pas de reconnaître des kilos ou des livres. Si tu as un doute ou si tes anciens relevés mélangent les unités, ne confirme pas d’unité d’origine. **Comme enregistré** réaffiche les valeurs d’origine. Pour le lait, la conversion part de relevés en mL (affichage possible en onces liquides US) ; le calcul du stock ne change pas et les totaux qui incluent des aliments solides ne sont pas convertis en volume liquide.

### Allaitement au sein

Lorsque la méthode choisie est sein gauche, sein droit ou les deux seins, le formulaire ne demande et n’envoie aucune quantité estimée. L’allaitement au sein ne retire donc jamais de lait du stock estimé.

La vue Croissance conserve néanmoins chaque allaitement comme une occurrence. En temporalité Jour, il apparaît sous forme de point rose indépendant tandis que les repas mesurés restent orange. Les périodes plus longues affichent le nombre quotidien d’allaitements en rose à côté des volumes mesurés, sans additionner ces deux valeurs. Toute quantité présente sur un ancien allaitement est ignorée dans les totaux, graphiques et calculs de stock du dashboard.

### Persistance du lait non bu

Les occurrences de lait non bu sont propres au dashboard et enregistrées dans le stockage persistant `/data` de l’add-on. Elles ne créent jamais de repas dans Baby Buddy.

En enregistrant du lait non bu, choisissez le biberon de lait maternel correspondant, même s’il date de la veille. Le volume bu est corrigé à la date du biberon, même si vous saisissez le reste le lendemain. Le lait non bu reste visible à la date saisie. Sans biberon associé, il ne réduit aucun repas. Les anciennes saisies conservent l’ancienne règle d’association tant que vous ne changez pas le lien.

- quantité réellement bue = quantité du repas − lait non bu associé ;
- stock estimé = lait tiré − lait maternel mis au biberon ;
- le lait non bu n’est pas déduit une seconde fois du stock.

La conservation du slug `baby-buddy-dashboard` maintient la compatibilité avec les installations existantes. N’installez pas ce fork en parallèle de l’add-on d’origine sur la même instance.

### Sauvegarde

Incluez les données de l’add-on dans vos sauvegardes Home Assistant. Ne publiez jamais votre clé API ou une copie des données `/data`.
