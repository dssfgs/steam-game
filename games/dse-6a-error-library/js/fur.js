/* Cat fur colour, shared by the bookshelf page and the 3D hall. */

const FUR_KEY = 'dse6a-cat-fur';
export const FUR_OPTIONS = [
  { hex: '#1e1a21', label: '墨黑' },
  { hex: '#e8d4b0', label: '奶油' },
  { hex: '#d4834a', label: '橘貓' },
  { hex: '#8a858c', label: '灰貓' },
  { hex: '#f2efe8', label: '白貓' },
  { hex: '#5c3a2e', label: '朱古力' },
  { hex: '#e8a882', label: '桃斑' },
  { hex: '#7a9e8e', label: '薄荷' },
  { hex: '#9a8ab8', label: '淡紫' },
  { hex: '#2a3a5c', label: '深藍' },
];
export function loadFur() {
  const saved = localStorage.getItem(FUR_KEY);
  return FUR_OPTIONS.some((o) => o.hex === saved) ? saved : FUR_OPTIONS[0].hex;
}
export function saveFur(hex) {
  localStorage.setItem(FUR_KEY, hex);
}
