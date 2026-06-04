# Merge feature/elevation-profile — 2026-06-04

**Merge commit** : `5bb5be8` (--no-ff) • **Commit feature** : `eea7594` • **Worktree `.claude/worktrees/wt-elevation/` conservé**

Profil altimétrique interactif (tâche R du backlog) : un graphe d'altitude SVG en bandeau bas, survol synchronisé carte ↔ graphe, colorable par étape ou par type de voie. Présent sur Komoot et gpx.studio, il manquait à trek-fr.

## Contexte

Le stats-panel n'exposait que les agrégats D+/D-, aucune visualisation du relief le long du tracé. L'exploration a montré deux choses qui ont fortement réduit le périmètre backend :

- **L'altitude par point était déjà dans la réponse** : `TrackResponse.BuildLineStringFeature` émet les coordonnées GeoJSON en `[lon, lat, ele]` (ORS est appelé avec `elevation:true`). Le front lit donc l'altitude depuis `geojson.coordinates[i][2]` sans changement backend.
- **La distance cumulée** (axe X) et le **coloriage par étape** se dérivent côté front (haversine + `stages[].geojson`).

Le seul vrai besoin backend : exposer le détail **par segment** du type de voie. ORS renvoie dans `extras.waytype` un tableau `values` de segments `[startIdx, endIdx, typeId]` indexés sur la géométrie, mais `ParseExtras` ne lisait que le `summary` agrégé.

Choix initial = coloriage par **surface** ; remplacé par **type de voie** sur retour utilisateur (« le type de voie est plus parlant qu'un revêtement »).

## Ce qui a été livré

### Backend — segments de type de voie

- `OpenRouteServiceRouter.cs` : nouveau `ParseSegments(extras, "waytype")` + champ `Values` sur `OrsExtraData`. Type domaine `WayTypeSegment(Start, End, TypeId)` dans `TrackStats.cs`, porté par `TrackExtras` puis `TrackStats` (mêmes points d'injection que les agrégats `Surface`/`WayTypes` dans `GenerateRoundTrip`/`RouteAToB`).
- `TrackResponse.cs` : champ `WayTypeSegments` (`int[][]` compact `[start,end,typeId]`), `null` si ORS n'a pas renvoyé de `values` → **dégradation gracieuse**, jamais d'exception.

### Frontend — graphe + survol synchronisé

- `elevation-chart.component.ts` (nouveau) : SVG sans dépendance de charting, `ChangeDetectionStrategy.OnPush`. Bandeau bas pleine largeur entre les deux panneaux. Bascule **Étape / Type de voie** (visible seulement si `wayTypeSegments` présents) + légende, bouton replier.
- `track-geometry.ts` (nouveau) : `haversineMeters`, `cumulativeDistances`, `indexAtDistance`/`pointAtDistance`/`interpolate` (recherche binaire O(log n)), `lttb` (downsampling Largest-Triangle-Three-Buckets), `stageColor`.
- `waytype-constants.ts` (nouveau) : libellés FR + couleurs, **mutualisé** avec `track-stats-panel` (suppression de sa copie locale dupliquée).
- `map.component.ts` : input `hoverDistanceMeters` → marqueur de survol (source GeoJSON dédiée, jamais la couche de trace) ; `mousemove` → point le plus proche → output `trackHover` (émis seulement si le curseur longe la trace, seuil pixel). rAF-throttlé.
- `app.ts`/`app.html` : signal partagé `hoverDistance` reliant chart ↔ carte.

## Décisions prises

- **Unité de survol partagée = distance-depuis-départ en mètres**, pas l'index de point. En multi-étape la route est découpée en N LineStrings → un index global est ambigu ; la distance cumulée est monotone et est déjà l'axe X du graphe.
- **`wayTypeSegments` exposé uniquement sur le tracé complet**, pas sur `StageDto` — évite le ré-indexage par étape (rabbit-hole pour un gain nul, le graphe rend toujours le tracé complet).
- **LTTB plutôt que sous-échantillonnage naïf ou Douglas-Peucker** : préserve les pics/creux visuels d'un profil d'altitude. Appliqué au rendu uniquement ; la pleine résolution sert au mapping survol → coordonnée (précision du marqueur intacte).
- **Path statique séparé de l'overlay de survol** : le chemin SVG est un `computed` dérivé du seul `track()` ; bouger la souris ne le reconstruit jamais.
- **Type de voie plutôt que surface** comme 2ᵉ option de coloriage (retour utilisateur). Le parsing surface a été entièrement remplacé, pas empilé.
- **Budget bundle initial 1.5 → 1.6 MB** (`angular.json`) : le chart ajoute ~3,5 kB par-dessus le poids maplibre-gl déjà au plafond (cf. `feature_lazy_map`).

## Suivis / limitations connues

- Pas de zoom/pan interactif du graphe (hors périmètre Medium).
- Tracé sans altitude → état vide « Profil altimétrique indisponible » (cas rare, ORS renvoie l'altitude en tout-ou-rien).
- Le coloriage par étape recale les bornes via prorata `total / Σ stage.distance` (les distances d'étape ne somment pas exactement à la distance géométrique).

## Vérification

- Backend **182/182** (xUnit), frontend **90/90** (Vitest), build AOT clean.
- E2E : `/tracks/generate` renvoie l'altitude par point + `wayTypeSegments` alignés sur les coordonnées (15 segments, types Rue/Sentier/Chemin agricole/Route sur un round-trip test).

## Cleanup associé

- Branche `feature/elevation-profile` conservée (worktree `.claude/worktrees/wt-elevation/` toujours monté).
- Fichiers locaux non committés (corrects) : `.claude/dev-ports.json`, `launchSettings.json`, `proxy.conf.json`, `environment.ts`.
