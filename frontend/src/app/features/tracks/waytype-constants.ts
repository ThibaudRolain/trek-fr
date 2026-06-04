/**
 * Mapping des codes « type de voie » OpenRouteService → libellé FR + couleur.
 * Source unique partagée par le breakdown du stats-panel et le coloriage du profil altimétrique.
 * Référence : enum waytype ORS.
 */
export const WAYTYPE_LABELS: Record<number, string> = {
  0: 'Autre',
  1: 'Route nationale',
  2: 'Route',
  3: 'Rue',
  4: 'Sentier',
  5: 'Piste',
  6: 'Piste cyclable',
  7: 'Chemin agricole',
  8: 'Escaliers',
};

export const WAYTYPE_COLORS: Record<number, string> = {
  0: '#64748b',
  1: '#dc2626',
  2: '#f97316',
  3: '#facc15',
  4: '#22c55e',
  5: '#86efac',
  6: '#38bdf8',
  7: '#a78bfa',
  8: '#f472b6',
};

export const WAYTYPE_FALLBACK_COLOR = '#64748b';

export function waytypeLabel(typeId: number): string {
  return WAYTYPE_LABELS[typeId] ?? `Type ${typeId}`;
}

export function waytypeColor(typeId: number): string {
  return WAYTYPE_COLORS[typeId] ?? WAYTYPE_FALLBACK_COLOR;
}
