# trek-fr — Vision produit

> Document de référence. La direction du projet a été floue au démarrage ; ce document la fixe noir sur blanc. À mettre à jour quand la vision évolue (pas à chaque feature).

## En une phrase
**trek-fr propose des itinéraires de trek/rando/vélo en France, enrichis du contexte qui rend une sortie décidable** — patrimoine sur le chemin, météo, retour en transport, découpage en étapes.

## Ce que trek-fr **est**
- Un **générateur** d'itinéraires : on décrit une envie (point de départ, distance, profil), l'app **propose** une ou plusieurs traces.
- Génération **round-trip** (boucle) et **A→B** (avec proposition de destination patrimoniale).
- Enrichissement de la trace : POI le long du chemin (Mérimée + OpenStreetMap), météo, découpage en étapes avec spots de couchage, profil (pied / VTT / route), export GPX.

## Ce que trek-fr **n'est PAS**
- ❌ **Pas un récepteur de traces.** L'upload de GPX n'est pas une feature user-facing : l'app *propose*, elle ne stocke pas les traces des autres. (cf. mémoire `product_vision`)
- ❌ **Pas un Komoot bis.** On ne copie pas l'app sociale de rando. On se différencie par le *contexte décisionnel* : peut-on rentrer en train ? que voit-on en chemin ? quelle météo sur 3 jours d'étapes ?

## Différenciateurs (axes jour 1)
1. **POI sur le tracé** — patrimoine (Monuments Historiques, Plus Beaux Villages, Villes d'Art) + POI OSM, avec fiches Wikidata/Wikipedia.
2. **Météo** sur la trace et sur les spots de couchage.
3. **Retour train/bus** depuis l'arrivée (différenciateur fort, longtemps bloqué par l'infra — débloqué 2026-06).
4. **Étapes** multi-jours avec spots de couchage.
5. **Distance / dénivelé** maîtrisés (tolérances conservatives sur l'effort humain).

## Cible
Randonneurs et **cyclistes** autonomes (dont des tours vélo > 100 km), qui veulent une proposition *prête à partir* plutôt qu'un éditeur de carte vierge.

## Principes d'ingénierie (transverses)
- **Honnêteté sur ce qu'on sait** : distinguer proxy/oracle, lier vers la source fiable pour vérification.
- **Échec d'une feature secondaire = warning, pas 400** : si la trace (primaire) réussit mais qu'un enrichissement échoue (POI, météo, étapes), renvoyer `warnings[]`, jamais bloquer.
- **Tolérances conservatives** sur l'effort : pas de fallback qui double la plage demandée ; on throw et on laisse retuner.

## Stack (résumé)
- **Frontend** : Angular (standalone, signals) + MapLibre GL + tuiles IGN.
- **Backend** : .NET (Clean Architecture — voir `docs/adr/`).
- **Sources externes** : OpenRouteService (routing), Overpass/OSM (POI), Wikidata SPARQL (scoring patrimoine), Open-Meteo (météo), Nominatim (recherche de lieu).
- **Prod** : Docker Compose sur VPS Hetzner (PostGIS + backend + frontend + Caddy).
