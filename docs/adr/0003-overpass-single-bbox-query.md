# 0003 — POI OSM via une requête Overpass bbox unique

**Statut :** Accepté (à durcir — voir Conséquences)

## Contexte
On veut les POI OpenStreetMap le long d'une trace. Deux approches : une requête par point/segment, ou une seule requête sur la bounding box de la trace.

## Décision
**Une seule requête Overpass sur la bbox** de la trace (`OverpassPoiProvider.ComputeBbox` = min/max lat/lon + buffer), puis filtrage côté serveur sur la distance au tracé (seuil ~3 km). MH (Mérimée, en mémoire) et Overpass sont lancés **en parallèle** (`TracksEndpoints.cs`).

## Conséquences
- ✅ Une seule aller-retour réseau, réponse compacte (~14 KB).
- ✅ Décimer `track.Points` ne change rien au coût (même bbox) — piège à éviter.
- ⚠️ **Bottleneck de perf identifié (profilage 2026-06-04) : Overpass = 90–94 % du temps de génération.** Ce n'est ni le réseau ni le parsing : c'est le temps serveur de l'instance publique `overpass-api.de`, surchargée et à variance énorme (même requête : 3,5 s → 18,3 s). Même cause racine que les erreurs POI intermittentes (bug #1).
- 🔜 **À durcir** (worktree `fix`, après merge D1) : découpler les POI de la génération (charger en 2ᵉ appel async), fallback miroir FR (`overpass.openstreetmap.fr`), retry/backoff, cache court par bbox.
