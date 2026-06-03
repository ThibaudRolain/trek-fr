# Merge Feature D — POI OSM Overpass + Panneau détail — 2026-06-03

**Commit** : `ed3f62d` • **Branche** : `main` (travail direct) • **Push** : origin/main

POI OSM à la demande via Overpass, markers colorés par catégorie, panneau slide-in avec photo Wikidata/Wikipedia. Inclut aussi : échelle carte MapLibre, recherche de lieu Nominatim.

## Contexte

Slice 3 de la feature POI le long du tracé (roadmap 2026-06-03). Les slices 1-2 livraient les MH via dataset local (MhPoiProvider). Cette slice ajoute des POI en temps réel depuis OpenStreetMap — monuments historiques, sites touristiques, sommets, plans d'eau, forêts, abris — via l'API Overpass. Elle unifie l'affichage (MH + OSM dans la même liste `poisOnRoute`, triée par distance depuis le départ) et enrichit le panneau latéral avec des photos issues de Wikidata P18 et Wikipedia.

## Ce qui a été livré

### Backend — domaine

**`TrekFr.Core/Abstractions/IPoiProvider.cs`**
- Enum `PoiCategory` : `Cultural | Natural | Viewpoint | Shelter | All`
- Record `Poi(Id, Name, Location, Category, Description, Url, WikidataId?)` — WikidataId extrait du tag OSM `wikidata`

### Backend — infrastructure Overpass

**`TrekFr.Infrastructure/Osm/OverpassOptions.cs`**
- `BaseUrl` = `https://overpass-api.de`, `BufferMeters` = 3000, `MaxResults` = 60, `QueryTimeoutSeconds` = 10

**`TrekFr.Infrastructure/Osm/OverpassPoiProvider.cs`** — implémentation `IPoiProvider` :
- Requête **bounding box** (remplace l'approche `around:polyline` initiale qui causait des 504 systématiques sur les serveurs publics Overpass — trop coûteux côté serveur)
- Filtres : `[historic]`, `[tourism]`, `[natural=peak]`, `[natural=water][name]`, `[natural=wood][name]`, `[amenity=shelter]`
- `DetermineCategory` : `tourism=viewpoint` → Viewpoint, `natural=*` → Natural, `amenity=shelter` → Shelter, reste → Cultural
- Envoi via `FormUrlEncodedContent` (URL-encoding correct de la requête QL)
- User-Agent : `trek-fr/1.0 (opensource hiking planner)` pour respecter la politique Overpass
- `ParseResponse` : extrait lat/lon depuis `lat`/`lon` (nodes) ou `center` (ways/relations), ignore les éléments sans nom

**`TrekFr.Infrastructure/Osm/PolylineSimplifier.cs`** — utilitaire conservé pour Haversine

**`TrekFr.Infrastructure/Osm/OverpassException.cs`** — exception typée pour les erreurs Overpass

### Backend — API

**`TrackResponse.cs`** — `PoiOnRouteDto` étendu :
- Champs ajoutés : `Id`, `Source` (`"mh"` | `"osm"`), `Category`, `Name`, `Description`, `WikipediaTitle`, `WikidataId`
- `MonumentCount` rendu nullable
- Factory `From(Poi, distanceFromStart, distanceFromTrack)` pour les POI OSM

**`TracksEndpoints.cs`** — `GenerateAsync` :
- Injection `IPoiProvider osmPois`
- MH POIs + OSM POIs lancés en **parallèle** (`Task.WhenAll`) — aucune latence cumulée
- Filtre distance côté .NET : POI OSM à plus de 3 km du tracé réel exclus (compense la bbox moins précise que l'`around` polyline)
- Fusion des deux listes, triée par `DistanceFromStartMeters`
- Échec OSM → `WarningDto` non-bloquant (pattern établi)

**`Program.cs`** — enregistrement `IPoiProvider → OverpassPoiProvider` via `AddHttpClient`

### Frontend

**`track.models.ts`** — `PoiOnRoute` étendu : `id?`, `source?`, `category?`, `name?`, `description?`, `wikipediaTitle?`, `wikidataId?`

**`map.component.ts`**
- `poiLookup : Map<string, PoiOnRoute>` pour retrouver le POI complet depuis l'id GeoJSON
- `renderPois()` : markers colorés par `category` via expression `match` MapLibre (`cultural`=#f59e0b, `natural`=#22c55e, `viewpoint`=#3b82f6, `shelter`=#6b7280)
- `poiClicked = output<PoiOnRoute>()` — click sur marker émet le POI complet
- Suppression de la layer texte `pois-label` (trop de bruit visuel avec Overpass)
- `ScaleControl` MapLibre ajouté

**`poi-detail-panel.component.ts`** (nouveau) — panneau slide-in :
- Cascade photo en `Promise.all` : **Wikidata P18** (image officielle via `wikidata.org/w/api.php?property=P18`) → **Wikipedia par titre** (thumbnail de l'article lié) → **Wikipedia par nom** (fallback : search par `p.name`)
- Lien "Voir sur Wikipedia" résolu dynamiquement (`resolvedWikiTitle` signal)
- Badge catégorie coloré, description, animation slide-in CSS

**`location-search.component.ts`** (nouveau) — recherche Nominatim + zoom carte

**`app.ts` / `app.html`** — `selectedPoi` signal, binding `(poiClicked)` / `[poi]` / `(closed)`

## Décisions prises

**Bbox plutôt que around-polyline.** L'approche `around:{radius},{polyline}` force Overpass à calculer une distance pour chaque élément candidat — trop coûteux sur les serveurs publics (504 systématiques, timeout 9 s). La bbox est un index spatial simple : réponse en < 1 s. La précision est compensée par un filtre Haversine côté .NET (`distTrack > 3000 → skip`).

**Parallélisation MH + OSM.** Les deux enrichissements étaient séquentiels, ajoutant ~10 s à chaque génération quand Overpass était lent. `Task.WhenAll` les rend non-cumulatifs.

**Cascade photo parallèle.** Les 3 sources (Wikidata, Wikipedia titre, Wikipedia nom) sont toutes fetched simultanément via `Promise.all` — pas de latence en cascade. La priorité est appliquée à la réception.

**Pas de filtre min-pertinence à ce stade.** La bbox ramène beaucoup de badges (prévu). Le scoring/filtrage est parké dans `feature_poi_scoring.md` pour une itération ultérieure.

## Miroirs Overpass testés

| Miroir | Résultat |
|--------|---------|
| `overpass-api.de` | 200 ✅ (actuel) |
| `z.overpass-api.de` | 504 (surchargé lors des tests) |
| `lz4.overpass-api.de` | 200 ✅ (backup) |
| `overpass.openstreetmap.fr` | 403 (liste blanche obligatoire) |
| `overpass.kumi.systems` | timeout |
| `overpass.private.coffee` | timeout |

## Suivis / limitations connues

- **Densité badges** — bbox ramène tout le rectangle, pas seulement ce qui est proche du tracé. Un score de pertinence (type × distance × Wikipedia) est nécessaire pour filtrer. Parké dans `feature_poi_scoring.md`.
- **Filtre catégorie sur la carte** — toggle par catégorie (cultural/natural/viewpoint/shelter) à ajouter côté front. Parké avec le scoring.
- **Clustering** — les badges se chevauchent à faible zoom. MapLibre supporte le clustering natif (option `cluster: true` sur la source GeoJSON). À combiner avec le scoring.
- **Miroir Overpass fragile** — serveur public, pas de SLA. Si `overpass-api.de` répond 504, fallback manuel sur `lz4.overpass-api.de`. Un retry automatique serait utile.
- **Wikipedia par nom** — taux de faux positifs non mesuré. Un site nommé "Château de la Tour" peut matcher un article générique. À surveiller.
