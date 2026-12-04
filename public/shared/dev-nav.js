import { iconSVG } from './art.js'

const params = new URLSearchParams(location.search)
if (params.has('mock') || params.get('dev') === '1') {
  const phone = [
    ['Join', 'unjoined'], ['Lobby', 'lobby'], ['Finding a partner', 'waiting'],
    ['Pair', 'quest'], ['Trio', 'trio'], ['Light colour', 'yellow'],
    ['Camera preview', 'camera'], ['Growing up', 'levelup'], ['Emperor', 'emperor'],
    ['New connection', 'xp'], ['Your photos', 'ended'], ['No personal photos', 'ended&nophotos=1'],
    ['Reconnecting', 'offline'], ['Loading', 'boot'],
  ]
  const screen = [
    ['Lobby', 'lobby'], ['Round in progress', 'quests'], ['Game over / podium', 'finale'],
    ['Photo album', 'finale&view=gallery'],
    ['One photo', 'finale&view=gallery&photos=1'], ['Three photos', 'finale&view=gallery&photos=3'],
    ['Lots of photos', 'finale&view=gallery&photos=60'], ['No photos', 'finale&view=gallery&nophotos=1'],
  ]
  const previews = [
    ...phone.map(([label, query]) => ({ label: `Phone / ${label}`, url: `/?mock=${query}&dev=1` })),
    ...screen.map(([label, query]) => ({ label: `Big screen / ${label}`, url: `/screen?mock=${query}&n=40&dev=1` })),
  ]
  const stylesheet = document.createElement('link')
  stylesheet.rel = 'stylesheet'
  stylesheet.href = '/shared/dev-nav.css'
  document.head.append(stylesheet)

  const nav = document.createElement('nav')
  nav.id = 'devNav'
  nav.setAttribute('aria-label', 'Development previews')
  nav.innerHTML = `<span class="dev-label">DEV</span>
    <button data-dev="prev" aria-label="Previous preview" title="Previous preview">${iconSVG('left')}</button>
    <select aria-label="Preview screen"><option value="">Live app</option></select>
    <button data-dev="next" aria-label="Next preview" title="Next preview">${iconSVG('right')}</button>
    <button data-dev="replay" aria-label="Replay preview" title="Replay preview">${iconSVG('replay')}</button>
    <a class="dev-live">Live</a>`
  const select = nav.querySelector('select')
  for (const [label, list] of [['Phone', previews.slice(0, phone.length)], ['Big screen', previews.slice(phone.length)]]) {
    const group = document.createElement('optgroup')
    group.label = label
    for (const preview of list) {
      const option = document.createElement('option')
      option.value = preview.url
      option.textContent = preview.label
      group.append(option)
    }
    select.append(group)
  }
  const isScreen = /^\/screen(?:\.html)?\/?$/.test(location.pathname)
  const current = previews.findIndex(preview => {
    const url = new URL(preview.url, location.origin)
    return url.pathname === (isScreen ? '/screen' : '/') &&
      ['mock', 'photos', 'nophotos', 'view'].every(key => url.searchParams.get(key) === params.get(key))
  })
  if (current >= 0) select.value = previews[current].url
  const live = new URL(isScreen ? '/screen' : '/', location.origin)
  live.searchParams.set('dev', '1')
  if (params.has('room')) live.searchParams.set('room', params.get('room'))
  nav.querySelector('.dev-live').href = live.href
  select.addEventListener('change', () => { location.href = select.value || live.href })
  nav.addEventListener('click', e => {
    const action = e.target.closest('[data-dev]')?.dataset.dev
    if (action === 'replay') {
      if (dispatchEvent(new Event('dev-preview-replay', { cancelable: true }))) location.reload()
    }
    else if (action === 'prev' || action === 'next') {
      const index = current < 0 ? (isScreen ? phone.length : 0) : (current + (action === 'next' ? 1 : -1) + previews.length) % previews.length
      location.href = previews[index].url
    }
  })
  nav.addEventListener('keydown', e => e.stopPropagation())
  document.body.append(nav)
  document.body.classList.add('dev-preview')
  new ResizeObserver(() => {
    document.documentElement.style.setProperty('--dev-nav-space', `${nav.offsetHeight + 20}px`)
    dispatchEvent(new Event('resize'))
  }).observe(nav)
}
