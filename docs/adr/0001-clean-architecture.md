# 0001 — Clean Architecture côté backend

**Statut :** Accepté

## Contexte
Le backend orchestre plusieurs intégrations externes (ORS, Overpass, Wikidata, Open-Meteo) et de la logique métier (génération de trace, scoring patrimoine, découpage en étapes). Sans frontière nette, ces dépendances externes contamineraient le domaine et rendraient les tests dépendants du réseau.

## Décision
Découpage en couches :
- **`TrekFr.Core`** — `Domain` (entités : `Track`, `Stage`, `Coordinate`, `Profile`…), `UseCases` (`GenerateRoundTrip`, `ProposeDestination`, `SplitIntoStages`…), `Abstractions` (interfaces : `IRoutingProvider`, `IElevationProvider`, `IMhPoiProvider`…). **Aucune dépendance externe.**
- **`TrekFr.Infrastructure`** — implémentations concrètes des abstractions (clients ORS, Overpass, Wikidata, Open-Meteo).
- **`TrekFr.Api`** — endpoints minimal API, DTOs (`TrackResponse`…), composition.
- **`TrekFr.Data`** — persistance (PostGIS, quand requis).

## Conséquences
- ✅ Les UseCases se testent avec des fakes d'abstractions, sans réseau (~180 tests).
- ✅ Remplacer une source externe = une nouvelle implémentation, le domaine ne bouge pas.
- ⚠️ Un peu de cérémonie (interface + impl) pour chaque intégration — acceptable vu le nombre de sources externes.
