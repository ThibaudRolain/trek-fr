# Merge feature/saved-tracks-ui — 2026-06-03

**Commit** : `590b1fc` (fast-forward sur `main` depuis `028711a`) • **Worktree `wt-saved-tracks/`** à retirer

Complète le MVP de sauvegarde de traces (tâche F du backlog) : la liste et la suppression existaient déjà, ce merge ajoute le **renommage** et un **« Tout effacer »**, et remplace les boîtes de dialogue natives du navigateur (`window.prompt` / `window.confirm`) par des modales in-app cohérentes avec le design.

## Contexte

Le `SavedTracksService` (localStorage, signal-based) et un panneau « Mes traces sauvées » minimal étaient déjà en place : on pouvait sauver une trace et la recharger, mais pas la renommer, et la sauvegarde passait par un `window.prompt()` natif — moche et hors-page. La tâche F demandait l'« UI de gestion » complète : liste / suppression / **rename**. Le retrait des dialogues natifs a été une demande explicite en cours de route (« éviter une boîte de dialogue moche et extérieure à la page »).

Contrainte produit rappelée par la mémoire projet : trek-fr **propose** les traces, l'app ne reçoit pas d'upload GPX → la persistance reste purement locale (localStorage), pas de compte ni de backend de stockage à ce stade.

## Ce qui a été livré

### `saved-tracks.service.ts` — méthode `rename`
```ts
rename(id: string, name: string): void
```
Trim du nom, **no-op silencieux** si vide ou id introuvable (ne blanchit jamais un nom existant), mise à jour immuable du signal puis `persist()` (réutilise la logique anti-quota localStorage déjà présente). `savedAt` et `track` intacts.

### `saved-tracks-panel.component.ts` — rename inline + « Tout effacer »
- Bouton **✎** par ligne → bascule la rangée en édition : `<input>` pré-rempli + **✓**/**✕**, **Entrée** valide / **Échap** annule, autofocus, une seule ligne éditable à la fois (`editingId = signal<string|null>`).
- Lien **« Tout effacer »** en en-tête → ouvre une **modale de confirmation** (« Tout effacer ? » + nombre de traces, bouton destructif accent rose). Remplace `window.confirm`.
- `aria-label` FR sur tous les boutons (renommer / confirmer / annuler / supprimer).

### `track-stats-panel.component.ts` — modale de sauvegarde
- Le bouton **Sauver** ouvre désormais une **modale in-app** (`role="dialog"` `aria-modal`) au lieu de `window.prompt()` : overlay sombre, carte centrée `w-80`, input nom pré-rempli (chaîne de fallback `proposedDestinationName ?? name ?? « Trace N km »`) et autofocus, **Entrée** valide / **Échap** ou clic backdrop annule, bouton « Sauver » désactivé tant que le nom est vide.
- Comportement `justSaved` (label « Sauvegardée ✓ » pendant 2 s) conservé.

### Tests
- Nouveau `saved-tracks.service.spec.ts` (TestBed + stub `TrackResponse`, `localStorage.clear()` entre tests) : save/rename/rename-vide/rename-id-inconnu/remove/clear + assertions de persistance localStorage.
- `track-stats-panel.component.spec.ts` étendu (ouverture modale → confirm appelle le service / `justSaved`).
- Suite front : **63/63 verte**.

## Décisions prises

- **Modale in-app plutôt que prompt natif** : choix utilisateur explicite. Trois options présentées (champ inline / sauve-direct-puis-renomme / modale stylée) → modale retenue. Les deux modales (sauvegarde + effacer) partagent le même squelette (backdrop `fixed inset-0 z-50`, carte slate/emerald, Échap + clic-dehors pour annuler) pour la cohérence.
- **`rename` no-op sur nom vide** plutôt que fallback vers un nom par défaut : éviter d'écraser silencieusement un nom valide si l'utilisateur vide le champ par erreur.
- **Modale inline dans le composant** (pas de composant modale partagé extrait) : deux usages seulement, l'extraction prématurée n'apportait rien — à reconsidérer si une 3ᵉ modale apparaît.
- **Persistance localStorage inchangée** : pas de migration de schéma, la clé `trek-fr:saved-tracks:v1` et la logique de trim anti-quota restent celles du MVP.

## Suivis / limitations connues

- Pas de backend : les traces vivent dans le localStorage du navigateur (perte au clear cache, pas de sync multi-appareils). Cohérent avec la vision produit actuelle.
- Pas de composant modale réutilisable : duplication assumée du squelette entre les deux modales (cf. décision ci-dessus).
- Prolongement naturel : tâche **P** (comparer plusieurs traces / galerie de variantes) réutiliserait ce panneau et la sélection de traces sauvées.

## Cleanup associé

- Fichiers de config ports **volontairement non commités** (laissés modifiés dans le worktree) : `.claude/dev-ports.json`, `frontend/proxy.conf.json`, `backend/TrekFr.Api/Properties/launchSettings.json`.
- Worktree `.claude/worktrees/wt-saved-tracks` et branche `feature/saved-tracks-ui` à retirer après ce merge.
