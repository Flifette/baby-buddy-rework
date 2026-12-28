# Exemples Home Assistant pour Baby Buddy

Ce document présente une base générique pour créer dans Home Assistant des formulaires Lovelace reliés à Baby Buddy, indépendamment de l’add-on Baby Buddy Dashboard Rework. Les cartes peuvent être insérées dans une vue existante, un tableau de bord dédié ou des popups.

> **Important — Français :** ces exemples ne remplacent ni Baby Buddy ni son intégration Home Assistant. Ils nécessitent une instance Baby Buddy fonctionnelle **et** l’intégration communautaire Home Assistant Baby Buddy.
>
> **Important — English:** these examples replace neither Baby Buddy nor its Home Assistant integration. They require both a working Baby Buddy instance **and** the community Home Assistant Baby Buddy integration.
> In `secrets.yaml`, use `Token <your key>` for the REST sensor and check that `sensor.baby_buddy_api_children` has the expected `results` before testing the buttons. Put the script definitions under a single `script:` key in your package. After finishing a timer, check the activity in Baby Buddy before clearing it.

La configuration permet d’enregistrer les repas, tirages, changes, sommeils, temps sur le ventre, mesures, notes et activités chronométrées. La liste des enfants est récupérée automatiquement depuis l’API Baby Buddy : aucun nom d’enfant n’est codé en dur.

> Les adresses, noms et jetons sont uniquement des exemples. Ne publiez jamais un jeton API réel. Testez d’abord chaque action depuis **Outils de développement > Actions**.

Les noms d’actions et leurs champs ont été contrôlés avec l’intégration communautaire [jcgoette/baby_buddy_homeassistant](https://github.com/jcgoette/baby_buddy_homeassistant). Ils peuvent évoluer avec cette intégration.

## Table des matières

- [Aperçu](#aperçu)
- [1. Prérequis](#1-prérequis)
- [2. Secrets](#2-secrets)
- [3. Helpers](#3-helpers)
- [4. Capteur REST des enfants](#4-capteur-rest-des-enfants)
- [5. Synchronisation automatique du sélecteur](#5-synchronisation-automatique-du-sélecteur)
- [6. Résolution dynamique de l’enfant](#6-résolution-dynamique-de-lenfant)
- [7. Préparation des formulaires](#7-préparation-des-formulaires)
- [8. Scripts d’enregistrement](#8-scripts-denregistrement)
- [9. Formulaires Lovelace](#9-formulaires-lovelace)
- [10. Minuteur](#10-minuteur)
- [11. Organisation conseillée](#11-organisation-conseillée)

## Aperçu

<table>
  <tr>
    <td align="center"><strong>Menu d’actions</strong><br><img src="screenshots/action-menu.jpg" alt="Menu des actions Baby Buddy" width="500"></td>
    <td align="center"><strong>Minuteurs</strong><br><img src="screenshots/quick-actions.jpg" alt="Minuteurs Baby Buddy" width="500"></td>
  </tr>
  <tr>
    <td align="center"><strong>Formulaire de repas</strong><br><img src="screenshots/feeding-form.jpg" alt="Formulaire Home Assistant pour ajouter un repas" width="500"></td>
    <td align="center"><strong>Activité chronométrée</strong><br><img src="screenshots/activity-timer.jpg" alt="Minuteur Baby Buddy dans Home Assistant" width="500"></td>
  </tr>
</table>

## 1. Prérequis

Obligatoires :

- Home Assistant ;
- une instance Baby Buddy accessible depuis Home Assistant ;
- l’intégration communautaire Home Assistant Baby Buddy et ses actions `babybuddy.add_*` ;
- un jeton API Baby Buddy ;
- une entité par enfant exposant l’attribut stable `id`.

Facultatifs pour les popups et une présentation avancée :

- Button Card ;
- Browser Mod ;
- Card Mod ;
- Layout Card ;
- Vertical Stack In Card.

Les exemples minimaux utilisent les cartes natives `entities`, `grid`, `vertical-stack` et `button`.

Ces exemples supposent une seule instance Baby Buddy configurée dans l’intégration communautaire. Si vous ajoutez le Dashboard à côté, ses prérequis sont séparés : sur Home Assistant OS, l’add-on demande Core 2026.4.0 ou plus récent.

## 2. Secrets

À placer dans `secrets.yaml` :

```yaml
babybuddy_children_api_url: "https://baby-buddy.example.com/api/children/?limit=100"
babybuddy_api_token: "Token REMPLACER_PAR_LE_JETON_API"
```

Gardez le mot `Token` et l’espace qui le suit : le capteur envoie cette valeur telle quelle dans l’en-tête `Authorization`. La clé seule ne suffit pas. Dans la configuration de l’add-on Dashboard, en revanche, saisissez la clé seule.

## 3. Helpers

Ces blocs peuvent être placés dans un package, par exemple `packages/babybuddy_forms.yaml`. Utilisez [les packages Home Assistant](https://www.home-assistant.io/docs/configuration/packages/) si vous ne les avez pas encore activés.

Dans ce fichier, collez les blocs des sections 3 à 8 et les scripts de la section 10. Gardez un seul `script:` en tête de section : pour les sections 7, 8 et 10, copiez uniquement le contenu indenté sous le `script:` déjà créé à la section 6. Les blocs de cartes des sections 9 et 10 vont dans l’éditeur YAML du dashboard, jamais dans le package. Ajoutez la clé de la section 2 à `secrets.yaml` et fusionnez l’exclusion du Recorder dans la configuration existante si vous l’utilisez.

```yaml
input_select:
  babybuddy_enfant:
    name: Enfant Baby Buddy
    options: [Chargement...]
    icon: mdi:baby-face-outline

  babybuddy_change_type:
    name: Type de change
    options: [Humide, Solide, Humide et solide]
    initial: Humide
    icon: mdi:water

  babybuddy_change_couleur:
    name: Couleur du change
    options: [Non précisée, Noir, Marron, Vert, Jaune]
    initial: Non précisée
    icon: mdi:palette

  babybuddy_alimentation_type:
    name: Type de repas
    options: [Lait maternel, Lait infantile, Lait maternel enrichi, Aliment solide]
    initial: Lait maternel
    icon: mdi:bottle-baby

  babybuddy_alimentation_methode:
    name: Méthode d’alimentation
    options: [Biberon, Sein gauche, Sein droit, Les deux seins, Nourri par un parent, Autonome]
    initial: Biberon
    icon: mdi:baby-bottle-outline

  babybuddy_tirage_sein:
    name: Sein utilisé pour le tirage
    options: [Sein gauche, Sein droit, Les deux seins]
    initial: Les deux seins
    icon: mdi:human-female

input_boolean:
  babybuddy_siest:
    name: Sieste
    icon: mdi:sleep

input_datetime:
  babybuddy_debut:
    name: Début
    has_date: true
    has_time: true
  babybuddy_fin:
    name: Fin
    has_date: true
    has_time: true
  babybuddy_date_mesure:
    name: Date de mesure
    has_date: true
    has_time: false

input_text:
  babybuddy_note:
    name: Note
    initial: ""
    max: 255
  babybuddy_tags:
    name: Étiquettes
    initial: ""
    max: 255
  babybuddy_jalon_ventre:
    name: Jalon temps sur le ventre
    initial: ""
    max: 255
    icon: mdi:baby
  babybuddy_timer_session:
    name: Session du minuteur Baby Buddy
    max: 255

input_number:
  babybuddy_quantite_repas:
    name: Quantité du repas
    min: 0.1
    max: 500
    step: 0.1
    unit_of_measurement: mL
    mode: box
  babybuddy_quantite_tirage:
    name: Quantité du tirage
    min: 0.1
    max: 500
    step: 0.1
    unit_of_measurement: mL
    mode: box
  babybuddy_poids:
    name: Poids
    min: 0.1
    max: 100
    step: 0.01
    unit_of_measurement: kg
    mode: box
  babybuddy_taille:
    name: Taille
    min: 0.1
    max: 250
    step: 0.1
    unit_of_measurement: cm
    mode: box
  babybuddy_temperature:
    name: Température
    min: 30
    max: 45
    step: 0.1
    unit_of_measurement: °C
    mode: box
  babybuddy_perimetre_cranien:
    name: Périmètre crânien
    min: 0.1
    max: 100
    step: 0.1
    unit_of_measurement: cm
    mode: box
  babybuddy_imc:
    name: IMC
    min: 0.1
    max: 100
    step: 0.1
    mode: box

timer:
  babybuddy_activite:
    name: Activité Baby Buddy
    duration: "24:00:00"
    restore: true
```

Ne définissez pas d’`initial` pour `input_text.babybuddy_timer_session` : Home Assistant doit pouvoir restaurer la session du minuteur après un redémarrage. Ne modifiez pas cet état à la main pendant une session.

## 4. Capteur REST des enfants

```yaml
rest:
  - resource: !secret babybuddy_children_api_url
    method: GET
    headers:
      Authorization: !secret babybuddy_api_token
      Accept: application/json
    scan_interval: 60
    sensor:
      - name: Baby Buddy API Children
        unique_id: babybuddy_api_children
        value_template: "{{ value_json.count | default(0) }}"
        json_attributes: [results]
```

Le capteur créé est `sensor.baby_buddy_api_children`. Avant de tester les boutons, utilisez **Outils de développement > États** : le capteur doit être disponible, avec un attribut `results` contenant les enfants attendus. Vérifiez ensuite que `input_select.babybuddy_enfant` propose ces enfants et que `script.babybuddy_resolve_child` résout l’entité de l’enfant choisi. Si la liste est vide ou reste sur « Chargement… », vérifiez l’URL depuis Home Assistant, le préfixe `Token `, la clé API et les journaux REST avant de modifier les cartes.

### Exclusion recommandée du Recorder

Ce capteur est actualisé régulièrement et transporte la liste complète des enfants dans ses attributs. Son historique n’est pas utile au fonctionnement des formulaires : il est donc recommandé de ne pas l’enregistrer dans la base de données Home Assistant.

À ajouter dans `configuration.yaml` :

```yaml
recorder:
  exclude:
    entity_globs:
      - sensor.baby_buddy_api_*
```

Si une section `recorder:` existe déjà, ne la dupliquez pas : ajoutez seulement le motif sous sa section `exclude.entity_globs`. Cette exclusion empêche les futurs enregistrements dans l’historique, mais le capteur reste disponible pour les automatisations et les templates. Elle ne supprime pas les anciennes données déjà présentes dans la base.

## 5. Synchronisation automatique du sélecteur

```yaml
automation:
  - id: babybuddy_sync_children
    alias: Baby Buddy - Synchroniser les enfants
    mode: restart
    triggers:
      - trigger: homeassistant
        event: start
      - trigger: state
        entity_id: sensor.baby_buddy_api_children
      - trigger: time_pattern
        minutes: "/1"
    actions:
      - wait_template: >-
          {{ state_attr('sensor.baby_buddy_api_children', 'results') is not none }}
        timeout: "00:02:00"
        continue_on_timeout: false
      - variables:
          current_child: "{{ states('input_select.babybuddy_enfant') }}"
          api_children: >-
            {{ state_attr('sensor.baby_buddy_api_children', 'results') | default([], true) }}
          child_options: >-
            {% set children = api_children %}
            {% set ns = namespace(options=[]) %}
            {% for child in children %}
              {% set full_name = ((child.first_name | default('')) ~ ' ' ~ (child.last_name | default(''))) | trim %}
              {% set duplicates = namespace(count=0) %}
              {% for peer in children %}
                {% set peer_name = ((peer.first_name | default('')) ~ ' ' ~ (peer.last_name | default(''))) | trim %}
                {% if peer_name == full_name %}
                  {% set duplicates.count = duplicates.count + 1 %}
                {% endif %}
              {% endfor %}
              {% set option = full_name ~ (' (#' ~ (child.id | string) ~ ')' if duplicates.count > 1 else '') %}
              {% if full_name and option not in ns.options %}
                {% set ns.options = ns.options + [option] %}
              {% endif %}
            {% endfor %}
            {{ ns.options | sort }}
      - condition: template
        value_template: "{{ child_options | count > 0 }}"
      - variables:
          selected_option: >-
            {{ current_child if current_child in child_options else child_options[0] }}
      - if:
          - condition: template
            value_template: "{{ state_attr('input_select.babybuddy_enfant', 'options') != child_options }}"
        then:
          - action: input_select.set_options
            target:
              entity_id: input_select.babybuddy_enfant
            data:
              options: "{{ child_options }}"
      - if:
          - condition: template
            value_template: "{{ states('input_select.babybuddy_enfant') != selected_option }}"
        then:
          - action: input_select.select_option
            target:
              entity_id: input_select.babybuddy_enfant
            data:
              option: "{{ selected_option }}"
```

Cette automatisation conserve la sélection, accepte un nombre variable d’enfants et distingue les homonymes avec leur identifiant Baby Buddy.

## 6. Résolution dynamique de l’enfant

```yaml
script:
  babybuddy_resolve_child:
    alias: Baby Buddy - Résoudre l’enfant sélectionné
    mode: parallel
    sequence:
      - variables:
          selected_child: "{{ states('input_select.babybuddy_enfant') }}"
          saved_child_id: "{{ timer_child_id | default(0) | int(0) }}"
          api_children: >-
            {{ state_attr('sensor.baby_buddy_api_children', 'results') | default([], true) }}
      - variables:
          child_id: >-
            {% if saved_child_id > 0 %}
            {{ saved_child_id }}
            {% else %}
            {% set ns = namespace(id='') %}
            {% for child in api_children %}
              {% set full_name = ((child.first_name | default('')) ~ ' ' ~ (child.last_name | default(''))) | trim %}
              {% set duplicates = namespace(count=0) %}
              {% for peer in api_children %}
                {% set peer_name = ((peer.first_name | default('')) ~ ' ' ~ (peer.last_name | default(''))) | trim %}
                {% if peer_name == full_name %}
                  {% set duplicates.count = duplicates.count + 1 %}
                {% endif %}
              {% endfor %}
              {% set option = full_name ~ (' (#' ~ (child.id | string) ~ ')' if duplicates.count > 1 else '') %}
              {% if selected_child == option %}
                {% set ns.id = child.id | default('') %}
              {% endif %}
            {% endfor %}
            {{ ns.id }}
            {% endif %}
      - variables:
          child_entity: >-
            {% set ns = namespace(entity='') %}
            {% for entity in integration_entities('babybuddy') %}
              {% if child_id not in ['', none, 0] and entity.startswith('sensor.')
                    and states(entity) not in ['unknown', 'unavailable']
                    and state_attr(entity, 'id') | string == child_id | string %}
                {% set ns.entity = entity %}
              {% endif %}
            {% endfor %}
            {{ ns.entity }}
      - if:
          - condition: template
            value_template: "{{ child_entity == '' or (expand(child_entity) | count == 0) }}"
        then:
          - action: persistent_notification.create
            data:
              title: Enfant Baby Buddy introuvable
              message: >-
                {% if saved_child_id > 0 %}
                L’enfant du minuteur n’est plus disponible dans l’intégration Baby Buddy.
                {% else %}
                Aucun enfant valide ne correspond à « {{ selected_child }} ».
                {% endif %}
                Aucune donnée n’a été enregistrée.
          - stop: Enfant Baby Buddy introuvable
            error: true
      - variables:
          response:
            child: "{{ child_entity }}"
            id: "{{ child_id }}"
            name: "{{ selected_child }}"
      - stop: Enfant Baby Buddy résolu
        response_variable: response
```

## 7. Préparation des formulaires

```yaml
script:
  babybuddy_prepare_form:
    alias: Baby Buddy - Préparer le formulaire
    mode: restart
    sequence:
      - action: input_datetime.set_datetime
        target:
          entity_id:
            - input_datetime.babybuddy_debut
            - input_datetime.babybuddy_fin
        data:
          timestamp: "{{ now().timestamp() }}"
      - action: input_datetime.set_datetime
        target:
          entity_id: input_datetime.babybuddy_date_mesure
        data:
          date: "{{ now().strftime('%Y-%m-%d') }}"
```

## 8. Scripts d’enregistrement

Tous les scripts résolvent d’abord l’enfant, lisent les helpers puis appellent l’action correspondante.

| Script | Action Baby Buddy |
|---|---|
| `babybuddy_add_feeding` | `babybuddy.add_feeding` |
| `babybuddy_add_pumping` | `babybuddy.add_pumping` |
| `babybuddy_add_diaper_change` | `babybuddy.add_diaper_change` |
| `babybuddy_add_sleep` | `babybuddy.add_sleep` |
| `babybuddy_add_tummy_time` | `babybuddy.add_tummy_time` |
| `babybuddy_add_weight` | `babybuddy.add_weight` |
| `babybuddy_add_height` | `babybuddy.add_height` |
| `babybuddy_add_temperature` | `babybuddy.add_temperature` |
| `babybuddy_add_head_circumference` | `babybuddy.add_head_circumference` |
| `babybuddy_add_bmi` | `babybuddy.add_bmi` |
| `babybuddy_add_note` | `babybuddy.add_note` |

```yaml
script:
  babybuddy_add_feeding:
    alias: Baby Buddy - Ajouter un repas
    mode: queued
    sequence:
      - action: script.babybuddy_resolve_child
        data:
          timer_child_id: "{{ timer_child_id | default(0) }}"
        response_variable: babybuddy_child
      - variables:
          child: "{{ babybuddy_child.child }}"
          feeding_type: >-
            {{ {
              'Lait maternel': 'Breast milk',
              'Lait infantile': 'Formula',
              'Lait maternel enrichi': 'Fortified breast milk',
              'Aliment solide': 'Solid food'
            }[states('input_select.babybuddy_alimentation_type')] }}
          feeding_method: >-
            {{ {
              'Biberon': 'Bottle',
              'Sein gauche': 'Left breast',
              'Sein droit': 'Right breast',
              'Les deux seins': 'Both breasts',
              'Nourri par un parent': 'Parent fed',
              'Autonome': 'Self fed'
            }[states('input_select.babybuddy_alimentation_methode')] }}
      - variables:
          direct_breastfeeding: "{{ feeding_method in ['Left breast', 'Right breast', 'Both breasts'] }}"
          measured_amount: "{{ states('input_number.babybuddy_quantite_repas') | float(0) }}"
          start_at: "{{ timer_start_at | default(states('input_datetime.babybuddy_debut')) }}"
          end_at: "{{ timer_end_at | default(states('input_datetime.babybuddy_fin')) }}"
          notes: >-
            {% set note = states('input_text.babybuddy_note') %}
            {{ '' if note in ['unknown', 'unavailable', 'none'] else note }}
          tags: >-
            {% set tags = states('input_text.babybuddy_tags') %}
            {{ [] if tags in ['unknown', 'unavailable', 'none', ''] else [tags] }}
      - if:
          - condition: template
            value_template: "{{ not direct_breastfeeding and measured_amount <= 0 }}"
        then:
          - stop: Renseignez la quantité du repas avant l’enregistrement.
            error: true
      - action: babybuddy.add_feeding
        data: >-
          {% set payload = dict(child=child, method=feeding_method, start=start_at,
              end=end_at, notes=notes, tags=tags,
              type='Breast milk' if direct_breastfeeding else feeding_type) %}
          {{ payload if direct_breastfeeding else dict(payload, amount=measured_amount) }}

  babybuddy_add_diaper_change:
    alias: Baby Buddy - Ajouter un change
    mode: queued
    sequence:
      - action: script.babybuddy_resolve_child
        response_variable: babybuddy_child
      - variables:
          child: "{{ babybuddy_child.child }}"
          diaper_type: "{{ {'Humide':'Wet','Solide':'Solid','Humide et solide':'Wet and Solid'}[states('input_select.babybuddy_change_type')] }}"
          diaper_color: "{{ {'Non précisée':'','Noir':'Black','Marron':'Brown','Vert':'Green','Jaune':'Yellow'}[states('input_select.babybuddy_change_couleur')] }}"
      - choose:
          - conditions: "{{ diaper_color != '' }}"
            sequence:
              - action: babybuddy.add_diaper_change
                data:
                  child: "{{ child }}"
                  time: "{{ states('input_datetime.babybuddy_debut') }}"
                  type: "{{ diaper_type }}"
                  color: "{{ diaper_color }}"
                  notes: "{{ '' if states('input_text.babybuddy_note') in ['unknown', 'unavailable', 'none'] else states('input_text.babybuddy_note') }}"
                  tags: "{{ [] if states('input_text.babybuddy_tags') in ['unknown', 'unavailable', 'none', ''] else [states('input_text.babybuddy_tags')] }}"
        default:
          - action: babybuddy.add_diaper_change
            data:
              child: "{{ child }}"
              time: "{{ states('input_datetime.babybuddy_debut') }}"
              type: "{{ diaper_type }}"
              notes: "{{ '' if states('input_text.babybuddy_note') in ['unknown', 'unavailable', 'none'] else states('input_text.babybuddy_note') }}"
              tags: "{{ [] if states('input_text.babybuddy_tags') in ['unknown', 'unavailable', 'none', ''] else [states('input_text.babybuddy_tags')] }}"

  babybuddy_add_pumping:
    alias: Baby Buddy - Ajouter un tirage
    mode: queued
    sequence:
      - action: script.babybuddy_resolve_child
        data:
          timer_child_id: "{{ timer_child_id | default(0) }}"
        response_variable: babybuddy_child
      - action: babybuddy.add_pumping
        data:
          child: "{{ babybuddy_child.child }}"
          amount: "{{ states('input_number.babybuddy_quantite_tirage') | float(0.1) }}"
          start: "{{ timer_start_at | default(states('input_datetime.babybuddy_debut')) }}"
          end: "{{ timer_end_at | default(states('input_datetime.babybuddy_fin')) }}"
          notes: >-
            Sein : {{ states('input_select.babybuddy_tirage_sein') }}{% set note = states('input_text.babybuddy_note') %}{% if note not in ['unknown', 'unavailable', 'none', ''] %} — {{ note }}{% endif %}
          tags: "{{ [] if states('input_text.babybuddy_tags') in ['unknown', 'unavailable', 'none', ''] else [states('input_text.babybuddy_tags')] }}"

  babybuddy_add_sleep:
    alias: Baby Buddy - Ajouter un sommeil
    mode: queued
    sequence:
      - action: script.babybuddy_resolve_child
        data:
          timer_child_id: "{{ timer_child_id | default(0) }}"
        response_variable: babybuddy_child
      - action: babybuddy.add_sleep
        data:
          child: "{{ babybuddy_child.child }}"
          start: "{{ timer_start_at | default(states('input_datetime.babybuddy_debut')) }}"
          end: "{{ timer_end_at | default(states('input_datetime.babybuddy_fin')) }}"
          nap: "{{ is_state('input_boolean.babybuddy_siest', 'on') }}"
          notes: "{{ '' if states('input_text.babybuddy_note') in ['unknown', 'unavailable', 'none'] else states('input_text.babybuddy_note') }}"
          tags: "{{ [] if states('input_text.babybuddy_tags') in ['unknown', 'unavailable', 'none', ''] else [states('input_text.babybuddy_tags')] }}"

  babybuddy_add_tummy_time:
    alias: Baby Buddy - Ajouter du temps sur le ventre
    mode: queued
    sequence:
      - action: script.babybuddy_resolve_child
        data:
          timer_child_id: "{{ timer_child_id | default(0) }}"
        response_variable: babybuddy_child
      - action: babybuddy.add_tummy_time
        data:
          child: "{{ babybuddy_child.child }}"
          start: "{{ timer_start_at | default(states('input_datetime.babybuddy_debut')) }}"
          end: "{{ timer_end_at | default(states('input_datetime.babybuddy_fin')) }}"
          milestone: "{{ states('input_text.babybuddy_jalon_ventre') }}"
          tags: "{{ [] if states('input_text.babybuddy_tags') in ['unknown', 'unavailable', 'none', ''] else [states('input_text.babybuddy_tags')] }}"

  babybuddy_add_weight:
    alias: Baby Buddy - Enregistrer le poids
    mode: queued
    sequence:
      - action: script.babybuddy_resolve_child
        response_variable: babybuddy_child
      - action: babybuddy.add_weight
        data:
          child: "{{ babybuddy_child.child }}"
          weight: "{{ states('input_number.babybuddy_poids') | float(0.1) }}"
          date: "{{ states('input_datetime.babybuddy_date_mesure') }}"
          notes: "{{ '' if states('input_text.babybuddy_note') in ['unknown', 'unavailable', 'none'] else states('input_text.babybuddy_note') }}"
          tags: "{{ [] if states('input_text.babybuddy_tags') in ['unknown', 'unavailable', 'none', ''] else [states('input_text.babybuddy_tags')] }}"

  babybuddy_add_height:
    alias: Baby Buddy - Enregistrer la taille
    mode: queued
    sequence:
      - action: script.babybuddy_resolve_child
        response_variable: babybuddy_child
      - action: babybuddy.add_height
        data:
          child: "{{ babybuddy_child.child }}"
          height: "{{ states('input_number.babybuddy_taille') | float(0.1) }}"
          date: "{{ states('input_datetime.babybuddy_date_mesure') }}"
          notes: "{{ '' if states('input_text.babybuddy_note') in ['unknown', 'unavailable', 'none'] else states('input_text.babybuddy_note') }}"
          tags: "{{ [] if states('input_text.babybuddy_tags') in ['unknown', 'unavailable', 'none', ''] else [states('input_text.babybuddy_tags')] }}"

  babybuddy_add_temperature:
    alias: Baby Buddy - Enregistrer la température
    mode: queued
    sequence:
      - action: script.babybuddy_resolve_child
        response_variable: babybuddy_child
      - action: babybuddy.add_temperature
        data:
          child: "{{ babybuddy_child.child }}"
          temperature: "{{ states('input_number.babybuddy_temperature') | float(30) }}"
          time: "{{ states('input_datetime.babybuddy_debut') }}"
          notes: "{{ '' if states('input_text.babybuddy_note') in ['unknown', 'unavailable', 'none'] else states('input_text.babybuddy_note') }}"
          tags: "{{ [] if states('input_text.babybuddy_tags') in ['unknown', 'unavailable', 'none', ''] else [states('input_text.babybuddy_tags')] }}"

  babybuddy_add_head_circumference:
    alias: Baby Buddy - Enregistrer le périmètre crânien
    mode: queued
    sequence:
      - action: script.babybuddy_resolve_child
        response_variable: babybuddy_child
      - action: babybuddy.add_head_circumference
        data:
          child: "{{ babybuddy_child.child }}"
          head_circumference: "{{ states('input_number.babybuddy_perimetre_cranien') | float(0.1) }}"
          date: "{{ states('input_datetime.babybuddy_date_mesure') }}"
          notes: "{{ '' if states('input_text.babybuddy_note') in ['unknown', 'unavailable', 'none'] else states('input_text.babybuddy_note') }}"
          tags: "{{ [] if states('input_text.babybuddy_tags') in ['unknown', 'unavailable', 'none', ''] else [states('input_text.babybuddy_tags')] }}"

  babybuddy_add_bmi:
    alias: Baby Buddy - Enregistrer l’IMC
    mode: queued
    sequence:
      - action: script.babybuddy_resolve_child
        response_variable: babybuddy_child
      - action: babybuddy.add_bmi
        data:
          child: "{{ babybuddy_child.child }}"
          bmi: "{{ states('input_number.babybuddy_imc') | float(0.1) }}"
          date: "{{ states('input_datetime.babybuddy_date_mesure') }}"
          notes: "{{ '' if states('input_text.babybuddy_note') in ['unknown', 'unavailable', 'none'] else states('input_text.babybuddy_note') }}"
          tags: "{{ [] if states('input_text.babybuddy_tags') in ['unknown', 'unavailable', 'none', ''] else [states('input_text.babybuddy_tags')] }}"

  babybuddy_add_note:
    alias: Baby Buddy - Ajouter une note
    mode: queued
    sequence:
      - action: script.babybuddy_resolve_child
        response_variable: babybuddy_child
      - action: babybuddy.add_note
        data:
          child: "{{ babybuddy_child.child }}"
          note: "{{ '' if states('input_text.babybuddy_note') in ['unknown', 'unavailable', 'none'] else states('input_text.babybuddy_note') }}"
          time: "{{ states('input_datetime.babybuddy_debut') }}"
          tags: "{{ [] if states('input_text.babybuddy_tags') in ['unknown', 'unavailable', 'none', ''] else [states('input_text.babybuddy_tags')] }}"
```

## 9. Formulaires Lovelace

Pour un repas mesuré, renseignez la quantité et les horaires réels avant d’enregistrer. Si vous choisissez le sein gauche, le sein droit ou les deux seins, le script ignore le champ quantité, même s’il affiche encore une valeur du dernier biberon.

Exemple minimal de formulaire de repas :

```yaml
type: vertical-stack
cards:
  - type: entities
    title: Ajouter un repas
    entities:
      - entity: input_select.babybuddy_enfant
        name: Enfant
      - entity: input_select.babybuddy_alimentation_type
        name: Type de repas
      - entity: input_select.babybuddy_alimentation_methode
        name: Méthode
      - entity: input_number.babybuddy_quantite_repas
        name: Quantité
      - entity: input_datetime.babybuddy_debut
        name: Début
      - entity: input_datetime.babybuddy_fin
        name: Fin
      - entity: input_text.babybuddy_note
        name: Note
      - entity: input_text.babybuddy_tags
        name: Étiquettes
  - type: button
    name: Enregistrer
    icon: mdi:content-save-check
    tap_action:
      action: perform-action
      perform_action: script.babybuddy_add_feeding
```

Les blocs suivants décrivent les entités et l’action à utiliser dans une carte `entities` ou une popup :

| Formulaire | Entités spécifiques | Action |
|---|---|---|
| Tirage | `babybuddy_tirage_sein`, `babybuddy_quantite_tirage`, début, fin, note, étiquettes | `script.babybuddy_add_pumping` |
| Change | `babybuddy_change_type`, `babybuddy_change_couleur`, début, note, étiquettes | `script.babybuddy_add_diaper_change` |
| Sommeil | `babybuddy_siest`, début, fin, note, étiquettes | `script.babybuddy_add_sleep` |
| Temps sur le ventre | `babybuddy_jalon_ventre`, début, fin, étiquettes | `script.babybuddy_add_tummy_time` |
| Poids | `babybuddy_date_mesure`, `babybuddy_poids`, note, étiquettes | `script.babybuddy_add_weight` |
| Taille | `babybuddy_date_mesure`, `babybuddy_taille`, note, étiquettes | `script.babybuddy_add_height` |
| Température | `babybuddy_debut`, `babybuddy_temperature`, note, étiquettes | `script.babybuddy_add_temperature` |
| Périmètre crânien | `babybuddy_date_mesure`, `babybuddy_perimetre_cranien`, note, étiquettes | `script.babybuddy_add_head_circumference` |
| IMC | `babybuddy_date_mesure`, `babybuddy_imc`, note, étiquettes | `script.babybuddy_add_bmi` |
| Note | `babybuddy_debut`, `babybuddy_note`, étiquettes | `script.babybuddy_add_note` |

Ajoutez `input_select.babybuddy_enfant` à chaque formulaire.

## 10. Minuteur

Au départ, ce minuteur mémorise l’identifiant de l’enfant, l’activité et l’heure de début. Ces valeurs ne dépendent plus des champs d’un formulaire ouvert ensuite sur un autre appareil. Pour un repas ou un tirage, vérifiez tout de même la méthode et la quantité affichées avant de terminer : ces champs sont lus au moment de l’envoi.

```yaml
script:
  babybuddy_timer_control:
    alias: Baby Buddy - Piloter le minuteur
    mode: queued
    fields:
      operation:
        required: true
        selector:
          select:
            options: [start, finish, clear]
      activite:
        selector:
          select:
            options: [Repas, Tirage, Sommeil, Temps sur le ventre]
    sequence:
      - variables:
          raw_session: "{{ states('input_text.babybuddy_timer_session') }}"
          timer_state: "{{ states('timer.babybuddy_activite') }}"
          timer_scripts:
            Repas: script.babybuddy_add_feeding
            Tirage: script.babybuddy_add_pumping
            Sommeil: script.babybuddy_add_sleep
            Temps sur le ventre: script.babybuddy_add_tummy_time
      - if:
          - condition: template
            value_template: "{{ raw_session in ['unknown', 'unavailable'] or timer_state not in ['idle', 'active', 'paused'] }}"
        then:
          - stop: Les helpers du minuteur ne sont pas disponibles.
            error: true
      - variables:
          session: "{{ raw_session[3:] | from_json({}) if raw_session.startswith('v1:') else {} }}"
      - choose:
          - conditions: "{{ operation == 'start' }}"
            sequence:
              - if:
                  - condition: template
                    value_template: "{{ timer_state != 'idle' or raw_session != '' or (activite | default('')) not in timer_scripts }}"
                then:
                  - stop: Choisissez une activité et vérifiez le minuteur précédent avant d’en démarrer un autre.
                    error: true
              - action: script.babybuddy_resolve_child
                response_variable: babybuddy_child
              # Le préfixe garde le résultat au format texte pour input_text.
              - action: input_text.set_value
                target:
                  entity_id: input_text.babybuddy_timer_session
                data:
                  value: "v1:{{ dict(child_id=babybuddy_child.id | int, activity=activite, start=now().isoformat()) | to_json }}"
              - action: timer.start
                target:
                  entity_id: timer.babybuddy_activite
          - conditions: "{{ operation == 'finish' }}"
            sequence:
              - if:
                  - condition: template
                    value_template: >-
                      {{ timer_state not in ['active', 'paused'] or session is not mapping
                         or session.get('end') or session.get('activity') not in timer_scripts
                         or (session.get('child_id') | int(0)) <= 0
                         or as_timestamp(session.get('start'), 0) <= 0
                         or as_timestamp(session.get('start'), 0) >= now().timestamp() }}
                then:
                  - stop: Aucun minuteur valide à envoyer, ou un envoi est déjà à vérifier.
                    error: true
              - variables:
                  end_at: "{{ now().isoformat() }}"
              # Figer la fin avant tout envoi empêche un deuxième envoi au prochain appui.
              - action: input_text.set_value
                target:
                  entity_id: input_text.babybuddy_timer_session
                data:
                  value: "v1:{{ dict(session, end=end_at) | to_json }}"
              - if:
                  - condition: template
                    value_template: "{{ timer_state == 'active' }}"
                then:
                  - action: timer.pause
                    target:
                      entity_id: timer.babybuddy_activite
              - action: persistent_notification.create
                data:
                  notification_id: babybuddy_timer_pending
                  title: Minuteur Baby Buddy à vérifier
                  message: >-
                    Vérifiez dans Baby Buddy que l’activité figure pour le bon enfant
                    avant d’effacer le minuteur. Si elle est absente, utilisez les
                    heures conservées dans input_text.babybuddy_timer_session pour
                    la récupérer manuellement. Aucun renvoi automatique n’est effectué.
              - action: "{{ timer_scripts[session.activity] }}"
                data:
                  timer_child_id: "{{ session.child_id }}"
                  timer_start_at: "{{ session.start }}"
                  timer_end_at: "{{ end_at }}"
          - conditions: "{{ operation == 'clear' }}"
            sequence:
              - if:
                  - condition: template
                    value_template: "{{ timer_state in ['active', 'paused'] }}"
                then:
                  - action: timer.cancel
                    target:
                      entity_id: timer.babybuddy_activite
              - action: input_text.set_value
                target:
                  entity_id: input_text.babybuddy_timer_session
                data:
                  value: ""
              - action: persistent_notification.dismiss
                data:
                  notification_id: babybuddy_timer_pending
        default:
          - stop: Action de minuteur inconnue.
            error: true
```

Exemple de boutons pour une sieste ou un sommeil :

```yaml
type: grid
columns: 3
square: false
cards:
  - type: button
    name: Démarrer le sommeil
    icon: mdi:sleep
    tap_action:
      action: perform-action
      perform_action: script.babybuddy_timer_control
      data:
        operation: start
        activite: Sommeil
  - type: button
    name: Terminer et envoyer
    icon: mdi:timer-stop-outline
    tap_action:
      action: perform-action
      perform_action: script.babybuddy_timer_control
      data:
        operation: finish
  - type: button
    name: Effacer le minuteur
    icon: mdi:timer-off-outline
    tap_action:
      action: perform-action
      perform_action: script.babybuddy_timer_control
      data:
        operation: clear
      confirmation:
        text: Vous annulez un minuteur en cours ou avez vérifié l’activité dans Baby Buddy ? Les horaires conservés seront effacés.
```

**Terminer et envoyer** fige l’heure de fin, met le minuteur en pause et tente l’envoi une seule fois. L’intégration communautaire peut journaliser certains échecs sans les signaler au script : consultez l’activité dans Baby Buddy avant de toucher **Effacer le minuteur**. En cas d’incertitude ou après un redémarrage, les heures restent dans l’état d’`input_text.babybuddy_timer_session` (**Outils de développement > États**). Si vous avez vérifié que l’activité manque, saisissez-la manuellement avec les horaires conservés. Une session expirée n’est jamais envoyée d’office. Pour arrêter sans enregistrer, utilisez **Effacer le minuteur** après avoir confirmé que vous souhaitez l’annuler.

## 11. Organisation conseillée

```text
examples/
└── home-assistant/
    ├── README.md
    └── screenshots/
```

Pour une installation plus structurée, vous pouvez ensuite extraire les blocs vers :

- `babybuddy-package.yaml` pour les helpers, le REST, l’automatisation et les scripts ;
- `babybuddy-dashboard.yaml` pour les cartes Lovelace ;
- `secrets.example.yaml` pour documenter les secrets sans publier de valeur réelle.
