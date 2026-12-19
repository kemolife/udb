/**
 * Color styles. Each has a light and a dark variant (Light / Dark / System picks one); their colors are the
 * `:root[data-style=…]` blocks in styles.css. Blue is the default and needs no attribute.
 */
export const COLOR_STYLES = [
  { value: 'blue', label: 'Blue', swatch: '#3a6db5', hint: 'cool blue-gray, the default' },
  { value: 'warm', label: 'Warm', swatch: '#c96442', hint: 'beige and terracotta' },
  { value: 'catppuccin', label: 'Catppuccin', swatch: '#b48ef0', hint: 'Mocha; light: Latte' },
  { value: 'onedark', label: 'One Dark', swatch: '#61afef', hint: 'One Dark Pro; light: One Light' },
  { value: 'dracula', label: 'Dracula', swatch: '#bd93f9', hint: 'Dracula; light: Alucard' },
  { value: 'tokyonight', label: 'Tokyo Night', swatch: '#7aa2f7', hint: 'Tokyo Night; light: Tokyo Night Day' },
  { value: 'github', label: 'GitHub', swatch: '#4493f8', hint: 'GitHub light and dark' },
  { value: 'nightowl', label: 'Night Owl', swatch: '#7fdbca', hint: 'Night Owl; light: Light Owl' },
  { value: 'monokai', label: 'Monokai', swatch: '#e6db74', hint: 'classic Monokai; light: same accents, darkened' },
] as const;

export type ColorStyle = (typeof COLOR_STYLES)[number]['value'];

export const isColorStyle = (v: unknown): v is ColorStyle => COLOR_STYLES.some((s) => s.value === v);
