// Farben der Retro-Optik (identisch zur Unity-Version).
export const T = {
  bg: '#1C1733', bgDot: '#2E2752', card: '#2B2448', ink: '#0B0816', text: '#F6EEDB',
  muted: '#A9A0CB', paper: '#F7F0DC', grid: 'rgba(92,140,217,0.22)',
  yellow: '#FFC83D', red: '#FF5A5F', green: '#2FC57F', blue: '#3FA2F0', purple: '#9B6BFF', gray: '#5D5484',
};

const PLAYER = ['#E63946', '#1D7FE0', '#25A55A', '#F28C28', '#8A4FFF', '#00A3A3', '#E0479E', '#8B5A2B'];
export const playerColor = i => PLAYER[((i % PLAYER.length) + PLAYER.length) % PLAYER.length];

export function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = ([r, g, b]) => '#' + [r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

/** Etwas hellere Variante (für Namen auf dunklem Grund). */
export const light = hex => toHex(rgb(hex).map(v => v + (255 - v) * 0.25));
/** Dunklere Variante. */
export const dark = (hex, f = 0.78) => toHex(rgb(hex).map(v => v * f));
/** Heller Hintergrund → dunkle Schrift. */
export const isLight = hex => { const [r, g, b] = rgb(hex); return (r * 0.299 + g * 0.587 + b * 0.114) / 255 > 0.62; };
