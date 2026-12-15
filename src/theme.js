// Design tokens: one source for both themes. "auto" follows the operating
// system; an explicit choice is stored as data-theme on the PiP document.
const LIGHT = {
  bg:'#ffffff', elevated:'#ffffff', surface:'#f4f4f6', 'surface-2':'#e9e9ed', line:'rgba(20,20,30,.09)',
  text:'#17171b', 'text-2':'#3e3e46', muted:'#6c6c76', faint:'#a2a2ac', track:'#e8e8ec',
  accent:'#ea1d2c', 'accent-ink':'#c8101e', 'accent-soft':'#fdecee',
  ok:'#17a058', 'ok-soft':'#e3f5ea', warn:'#a85f00', 'warn-fill':'#ef9a12', 'warn-soft':'#fff2dc',
  'info-soft':'#eff0f4', shadow:'0 10px 30px rgba(18,18,28,.16), 0 1px 3px rgba(18,18,28,.08)'
};
const DARK = {
  bg:'#141417', elevated:'#1f1f24', surface:'#1e1e23', 'surface-2':'#2a2a31', line:'rgba(255,255,255,.09)',
  text:'#f2f2f5', 'text-2':'#d3d3db', muted:'#9a9aa6', faint:'#5f5f6a', track:'#2b2b32',
  accent:'#ff4655', 'accent-ink':'#ff6f7a', 'accent-soft':'rgba(255,70,85,.15)',
  ok:'#35c97b', 'ok-soft':'rgba(53,201,123,.15)', warn:'#ffb84d', 'warn-fill':'#f5a83a', 'warn-soft':'rgba(255,184,77,.13)',
  'info-soft':'rgba(255,255,255,.06)', shadow:'0 12px 32px rgba(0,0,0,.5), 0 0 0 1px rgba(255,255,255,.06)'
};
const block = tokens => Object.entries(tokens).map(([name,value]) => `--${name}:${value}`).join(';');
const css = `:root{color-scheme:light;${block(LIGHT)}}`
  + `@media (prefers-color-scheme:dark){:root:not([data-theme=light]){color-scheme:dark;${block(DARK)}}}`
  + `:root[data-theme=dark]{color-scheme:dark;${block(DARK)}}`;
module.exports = {LIGHT, DARK, css};
