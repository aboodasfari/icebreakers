const paths = {
  camera: '<path d="m8 6 1.5-2h5L16 6h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="4"/><path d="M17.5 9h.01"/>',
  sound: '<path d="M11 4 6 8H3v8h3l5 4Z"/><path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  muted: '<path d="M11 4 6 8H3v8h3l5 4Zm5 6 5 5m0-5-5 5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  flip: '<path d="M4 10a8 8 0 0 1 14-5l2 2m0-4v4h-4M20 14a8 8 0 0 1-14 5l-2-2m0 4v-4h4"/><circle cx="12" cy="12" r="2"/>',
  replay: '<path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
  play: '<path d="m8 4 12 8-12 8Z" fill="currentColor" stroke="none"/>',
  save: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  left: '<path d="m14 5-7 7 7 7"/>',
  right: '<path d="m10 5 7 7-7 7"/>',
  gallery: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 4 4 3-7 6 8"/>',
  colony: '<path d="M9 10c0-5 6-5 6 0v5c0 5-6 5-6 0Zm-5 1c-3 0-3 7 0 7h3m13-7c3 0 3 7 0 7h-3M10 21h4M3 21h3m12 0h3"/><path d="M12 9h.01"/>',
  crown: '<path d="m3 6 5 4 4-6 4 6 5-4-2 13H5Z"/><path d="M5 15h14"/>',
  penguin: '<path d="M6 13V9a6 6 0 0 1 12 0v4c4 5 1 8-1 5-2 4-8 4-10 0-2 3-5 0-1-5Z"/><path d="M9 9h.01M15 9h.01m-4 3 1 1 1-1M8 22h2m4 0h2"/>',
  fish: '<path d="M3 12c5-8 11-8 15-2l3-3v10l-3-3C14 20 8 20 3 12Z"/><path d="M8 10h.01m4-4-2-3m2 15-2 3"/>',
  ice: '<path d="m4 7 8-4 8 4v10l-8 4-8-4Zm0 0 8 4 8-4M12 11v10M8 5l8 4"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/>',
  rainbow: '<path d="M3 19v-5a9 9 0 0 1 18 0v5m-14 0v-5a5 5 0 0 1 10 0v5m-6 0v-5a1 1 0 0 1 2 0v5M2 19h6m8 0h6"/>',
  pizza: '<path d="m5 5 5 17L22 9A24 24 0 0 0 5 5Zm1 4a22 22 0 0 1 13 3"/><circle cx="10" cy="12" r="1"/><circle cx="13" cy="16" r="1"/>',
  balloon: '<path d="M18 9c0 4-3 7-6 8-3-1-6-4-6-8a6 6 0 0 1 12 0ZM12 17l-2 3h4Zm0 3c-3 4 3 2 0 5M9 7l1-1"/>',
  unicorn: '<path d="m13 7 4-5-1 8 4 5-2 4-6-1-2 3H4l2-8 4-7Zm-3-1 2-3 1 4M6 13l4-2m5 2h.01"/>',
  doughnut: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="m6 8 1 1m8-3 1 1m1 9 1-1M8 17l1 1"/>',
  rocket: '<path d="M10 6c3-4 6-4 9-4 0 3 0 6-4 9l-5 4-4-4Zm-1 1H5l-3 6 5-1m6 0-1 5 6-3v-4M5 16l-3 5 5-3"/><circle cx="14" cy="7" r="1.5"/>',
  cactus: '<path d="M9 21V5a3 3 0 0 1 6 0v16M9 14H6a3 3 0 0 1-3-3V8m12 3h3a3 3 0 0 0 3-3V6M6 21h12"/>',
  guitar: '<path d="m13 9 5-6 3 3-6 5c3 5-1 11-6 10-6-1-8-7-4-10 2-2 3-1 4-4 1-2 3-1 4 2Z"/><circle cx="10" cy="14" r="2"/><path d="m7 17 2 2m10-15 2-2"/>',
}

export function iconSVG(name) {
  if (!paths[name]) throw new Error(`Unknown illustration: ${name}`)
  return `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`
}

export const GROUP_BADGES = ['penguin', 'fish', 'ice', 'star', 'rainbow', 'pizza', 'balloon', 'unicorn', 'doughnut', 'rocket', 'cactus', 'guitar']
// Keep existing rooms compatible; these wire values are drawn, never rendered as emoji.
const legacyBadges = ['🐧', '🐟', '🧊', '⭐', '🌈', '🍕', '🎈', '🦄', '🍩', '🚀', '🌵', '🎸']
export function groupBadge(value) {
  const index = legacyBadges.indexOf(value)
  const name = index >= 0 ? GROUP_BADGES[index] : value
  return iconSVG(GROUP_BADGES.includes(name) ? name : 'penguin')
}
