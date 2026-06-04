# 0004 — Traces sauvegardées côté client (localStorage)

**Statut :** Accepté (transitoire)

## Contexte
L'utilisateur veut sauvegarder/retrouver/renommer les traces qu'il génère (feature F). Une persistance serveur impliquerait une DB et des comptes utilisateurs — or les comptes (feature N) sont un gros chantier et la DB n'était pas disponible au moment de F.

## Décision
Persistance **100 % côté client en `localStorage`** (`saved-tracks.service.ts` : list/save/rename/delete), UI dans `saved-tracks-panel` + modale « Nommer la trace ». Aucun appel backend.

## Conséquences
- ✅ Feature livrée vite, sans dépendre de la DB ni de l'auth.
- ✅ Cohérent avec la vision « trek-fr propose, ne reçoit pas » : pas de stockage serveur des traces tierces.
- ⚠️ Traces liées au navigateur (pas de sync multi-appareils, perdues si le storage est vidé).
- 🔜 Migration possible vers le serveur **si** la feature N (comptes / partage) se fait — la DB est désormais débloquée (Docker OK). À ce moment, `localStorage` devient le cache/fallback hors-ligne.
