# 0002 — Pré-scale 0.78 des round-trips ORS

**Statut :** Accepté

## Contexte
L'endpoint round-trip d'OpenRouteService produit systématiquement une boucle **plus longue** que la distance demandée (overshoot). Demander 10 km rend une trace nettement au-dessus, hors de la tolérance d'effort qu'on garantit à l'utilisateur.

## Décision
Pré-multiplier la distance cible par une constante avant l'appel ORS :
```
GenerateRoundTrip.OrsPreScale = 0.78   // GenerateRoundTrip.cs:19
```
La 1ʳᵉ variante apprend en plus le ratio d'overshoot réel et ajuste l'`effectiveTarget` des variantes suivantes (raison pour laquelle la variante 0 reste séquentielle, cf. fix perf #2).

## Conséquences
- ✅ Les traces rendues tombent dans la plage de distance demandée.
- ⚠️ `0.78` est empirique (calibré sur le profil pied) — un test verrouille la valeur (`UseCaseTests.cs` : `12_500 * 0.78`). À revérifier si on change de version ORS ou de profil par défaut.
- ⚠️ Constante magique : documentée ici pour qu'elle ne soit pas « nettoyée » par mégarde.
