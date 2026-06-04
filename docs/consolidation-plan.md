# Plan — Consolidation + Perf + Vision

> Alternative **assumée** à un rewrite from-scratch (écarté : l'archi est déjà propre, ~180 tests back / ~90 front verts, c'est live en prod, et la valeur est dans les intégrations externes durement gagnées). Approche incrémentale, séquencée autour du hotspot `map.component.ts` et du travail en vol (D1, R, fix).

## Principe directeur
On ne refactore pas `map.component.ts` tant que D1/P/Q sont en vol. L'ordre compte autant que le contenu.

---

## Axe 1 — Vision / ADR (zéro code) — *réponse directe à « direction floue »*
- [x] `docs/VISION.md`
- [x] ADR initiaux (`docs/adr/0001`..`0004`)
- [ ] Compléter les ADR au fil des décisions non-évidentes futures.
**Effort faible · zéro conflit · démarrable tout de suite.**

## Axe 2 — Perf génération
**Root cause confirmée par profilage (worktree `fix`, 2026-06-04) : Overpass = 90–94 % du temps**, pas ORS. L'instance publique `overpass-api.de` est surchargée (même requête : 3,5 s → 18,3 s). ORS = 200–780 ms seulement. Décimer les points est inutile (Overpass = 1 requête bbox).
- [x] Paralléliser les variantes ORS (fix #2, gain marginal vs Overpass).
- [ ] **Découpler les POI de la génération** : renvoyer la trace en ~500 ms, charger les POI en 2ᵉ appel async front. → **plus gros gain UX**.
- [ ] **Durcir Overpass** (corrige aussi le bug #1) : fallback miroir FR (`overpass.openstreetmap.fr` ≈ 3,3 s stable), retry/backoff 429/504, requête resserrée `[name]`, timeout dur court → échec rapide = warning.
- [ ] Cache court par bbox.
- [ ] Front : lazy-load maplibre (bundle 1,4 Mo).
*Séquence : le volet Overpass touche `OverpassPoiProvider` (terrain D1) → après merge D1.*

## Axe 3 — Découpage de `map.component.ts`
Hotspot de merge **et** puits de complexité. Scinder en :
- `MapComponent` = shell (init, cycle de vie, scale, recherche lieu).
- `TrackRenderer` / `StageRenderer` / `PoiRenderer` = chacun possède ses source/layers.
→ D1/P/Q éditeraient des fichiers distincts = fin de la contention. + tests par renderer.
⚠️ **À faire APRÈS D1 + P** (derniers gros consommateurs map).

## Axe 4 — Hardening process
La perte échelle/recherche (merge `48a30f2` qui a réverté en silence) = trou de process.
- [ ] Check post-merge : `grep ScaleControl` + `app-location-search` + tests front (outiller le mémo existant).
- [ ] Tests front+back verts exigés avant merge.

---

## Séquencement
1. **Maintenant (zéro conflit)** : Axe 1 ✅ + Axe 2 profilage ✅.
2. **Merger D1 + R** → débloque fix **#1/#3** + volet Overpass de l'Axe 2.
3. **P** (variantes sur la carte).
4. **Axe 3** (découpage map) une fois D1+P posés.
5. **Axe 4** en continu.
6. Élargissement : **G** (train/bus, débloqué par Docker), **L** (saison/score).
