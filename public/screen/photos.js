import { iconSVG } from '/shared/art.js'
import { preparePhotoFile, createPhotoZip, downloadPhotoFile } from '/shared/save-photos.js'

// Live polaroids become a browsable album when the round ends.
const $ = (s) => document.querySelector(s)
const rand = (a, b) => a + Math.random() * (b - a)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const MAX_POPS = 3
const HOLD = 2500
// x/y are element origins; cards scale about their centre (300x360), so the visual top-left is +75/+90
const WALL = { x: -39, y: 38, cols: 2, rows: 4, cw: 168, ch: 150 }   // left-side collage
const THUMB = 0.5                                                      // wall scale vs pop-up card

const pops = $('#pops'), wall = $('#wall'), mosaic = $('#mosaic')
const seen = new Set()       // photo urls already handled
const photos = []
let queue = [], live = 0, wallN = 0, gen = 0, liveX = []
const PAGE_SIZE = 8
const CUE_MS = 7000
const PAGE_MS = 8000
const stage = $('#stage'), grid = $('#galleryGrid'), detail = $('#photoDetail')
let finale = false, page = 0, selected = null, galleryRenderQueued = false
let introTimer = null, cueTimer = null, cycleTimer = null, playing = !reduced

function photoImage(img, p) {
  img.alt = p.names ? `A photo of ${p.names}` : 'A photo from the round'
  img.onerror = () => {
    const message = document.createElement('span')
    message.className = 'photo-unavailable'
    message.innerHTML = `${iconSVG('camera')}<span>Photo unavailable</span>`
    img.replaceWith(message)
  }
  img.src = p.url
}

function card(p) {
  const el = document.createElement('div')
  el.className = 'polaroid'
  el.innerHTML = `<div class="ph"><img alt=""></div><div class="cap"></div><div class="who"></div>`
  photoImage(el.querySelector('img'), p)
  el.querySelector('.cap').textContent = p.caption || ''
  el.querySelector('.who').textContent = p.names || ''
  return el
}

function preload(url) {
  return new Promise((res) => {
    const im = new Image()
    im.onload = () => res(im.naturalWidth > 0)
    im.onerror = () => res(false)
    im.src = url
  })
}

function wallSlot(i) {
  const k = i % (WALL.cols * WALL.rows), layer = Math.floor(i / (WALL.cols * WALL.rows))
  const c = k % WALL.cols, r = Math.floor(k / WALL.cols)
  return {
    x: WALL.x + c * WALL.cw + (r % 2 ? 14 : 0) + rand(-8, 8) + layer * 6,
    y: WALL.y + r * WALL.ch + rand(-8, 8) + layer * 4,
    rot: rand(-9, 9),
  }
}

function toWall(el, p) {
  const s = wallSlot(wallN++)
  el.classList.add('on-wall')
  el.style.left = s.x + 'px'; el.style.top = s.y + 'px'
  el.style.transform = `rotate(${s.rot}deg) scale(${THUMB})`
  el.style.zIndex = String(wallN)
  wall.appendChild(el)
  const kids = wall.children
  if (kids.length > 24) kids[0].remove()
  return s
}

// p: { url, caption, names, x, y } — x/y = stage coords of the pair (optional)
export function addPhoto(p, animate) {
  if (!p.url || seen.has(p.url)) return
  seen.add(p.url)
  photos.push(p)
  if (finale) { scheduleGallery(); return }
  const g = gen
  preload(p.url).then((ok) => {
    if (g !== gen || finale) return
    if (!ok) { toWall(card(p)); return }
    if (!animate || reduced) { toWall(card(p), p); return }
    queue.push(p); pump()
  })
}

function pump() {
  while (live < MAX_POPS && queue.length) {
    // if a backlog builds up, file older photos straight onto the wall
    while (queue.length > 4) toWall(card(queue.shift()))
    showPop(queue.shift())
  }
}

function showPop(p) {
  live++
  const g = gen
  const el = card(p)
  const rot = rand(-7, 7)
  let x = Math.max(440, Math.min(1220, (p.x ?? rand(700, 1300)) - 150))
  const y = Math.max(140, Math.min(480, (p.y ?? 700) - 470))
  // keep simultaneous pop-ups side by side instead of stacked
  for (let tries = 0; tries < 6 && liveX.some(o => Math.abs(o - x) < 330); tries++) x = x + 340 > 1220 ? 440 + tries * 60 : x + 340
  liveX.push(x)
  el.style.left = x + 'px'; el.style.top = y + 'px'
  el.style.zIndex = String(100 + live)
  pops.appendChild(el)
  const pop = el.animate([
    { transform: `translateY(160px) rotate(${rot - 25}deg) scale(.15)`, opacity: 0 },
    { transform: `translateY(-14px) rotate(${rot + 3}deg) scale(1.08)`, opacity: 1, offset: 0.6 },
    { transform: `rotate(${rot}deg) scale(1)`, opacity: 1 },
  ], { duration: 650, easing: 'cubic-bezier(.34,1.56,.64,1)', fill: 'forwards' })
  pop.finished.then(() => new Promise(r => setTimeout(r, HOLD))).then(() => {
    if (g !== gen) return
    const s = wallSlot(wallN)
    const fly = el.animate([
      { left: x + 'px', top: y + 'px', transform: `rotate(${rot}deg) scale(1)` },
      { left: s.x + 'px', top: s.y + 'px', transform: `rotate(${s.rot}deg) scale(${THUMB})` },
    ], { duration: 800, easing: 'cubic-bezier(.6,-0.2,.3,1.1)', fill: 'forwards' })
    return fly.finished.then(() => {
      if (g !== gen) return
      wallN++
      el.getAnimations().forEach(a => a.cancel())
      el.classList.add('on-wall')
      el.style.left = s.x + 'px'; el.style.top = s.y + 'px'
      el.style.transform = `rotate(${s.rot}deg) scale(${THUMB})`
      el.style.zIndex = String(wallN)
      wall.appendChild(el)
      if (wall.children.length > 24) wall.children[0].remove()
    })
  }).catch(error => {
    if (error.name !== 'AbortError') console.error('Photo animation failed', error)
  }).finally(() => { if (g === gen) { live--; liveX = liveX.filter(o => o !== x); pump() } })
}

export function photoCount() { return photos.length }

export function clearPhotos() {
  gen++
  finale = false; page = 0
  stopIntro()
  clearTimeout(cycleTimer)
  closePhoto(false)
  seen.clear(); photos.length = 0; queue = []; live = 0; wallN = 0; liveX = []
  pops.replaceChildren(); wall.replaceChildren(); grid.replaceChildren()
  mosaic.hidden = true
  for (const el of [grid, mosaic]) el.getAnimations().forEach(a => a.cancel())
  delete stage.dataset.finaleView
}

function scheduleGallery() {
  if (galleryRenderQueued) return
  galleryRenderQueued = true
  queueMicrotask(() => {
    galleryRenderQueued = false
    if (finale && isGalleryOpen()) renderGallery()
  })
}

function renderGallery() {
  page = Math.max(0, Math.min(page, Math.ceil(photos.length / PAGE_SIZE) - 1))
  const start = page * PAGE_SIZE
  const focused = document.activeElement?.dataset.photo
  grid.replaceChildren()
  const visible = photos.slice(start, start + PAGE_SIZE)
  grid.dataset.count = String(visible.length)
  grid.classList.toggle('single-row', visible.length <= 4)
  grid.style.setProperty('--photo-columns', String(Math.max(1, Math.min(4, visible.length))))
  visible.forEach((p, i) => {
    const el = card(p)
    const button = document.createElement('button')
    button.className = 'gallery-tile'
    button.dataset.photo = String(start + i)
    button.setAttribute('aria-label', `View photo ${start + i + 1}${p.names ? ` of ${p.names}` : ''}`)
    const tilt = [-1.2, 0.7, -0.5, 1.1][i % 4]
    button.dataset.tilt = String(tilt)
    button.style.setProperty('--tilt', `${tilt}deg`)
    button.append(el)
    grid.append(button)
  })
  $('#galleryEmpty').hidden = photos.length > 0
  const last = Math.min(start + PAGE_SIZE, photos.length)
  $('#galleryPage').textContent = photos.length ? `${start + 1}\u2013${last} of ${photos.length} photos` : 'The next hello is a photo opportunity.'
  $('#galleryPrev').disabled = page === 0
  $('#galleryNext').disabled = last >= photos.length
  if (focused !== undefined) {
    const next = grid.querySelector(`[data-photo="${focused}"]`) || grid.querySelector('[data-photo]')
    next?.focus({ preventScroll: true })
  }
  scheduleCycle()
}

// introMs: how long the ceremony runs before the album opens on its own.
export function enterFinale(skipIntro = false, introMs = 8000) {
  if (finale) return
  finale = true
  gen++
  queue = []; live = 0; liveX = []
  for (const el of pops.children) el.getAnimations().forEach(a => a.cancel())
  pops.replaceChildren()
  wall.classList.add('gone')
  playing = !reduced
  if (skipIntro) { showGallery(); return }
  showColony()
  if (photos.length) {
    const cueMs = Math.min(CUE_MS, introMs)
    $('#finaleCue').style.setProperty('--intro-time', `${cueMs}ms`)
    cueTimer = setTimeout(() => { $('#finaleCue').hidden = false }, introMs - cueMs)
    introTimer = setTimeout(showGallery, introMs)
  }
}

export function leaveFinale() {
  stopIntro()
  closePhoto(false)
  clearTimeout(cycleTimer)
  finale = false
  mosaic.hidden = true
  delete stage.dataset.finaleView
  wall.classList.remove('gone')
}

export function isGalleryOpen() { return finale && !mosaic.hidden }

function stopIntro() {
  clearTimeout(introTimer); clearTimeout(cueTimer)
  introTimer = cueTimer = null
  $('#finaleCue').hidden = true
}

function scheduleCycle() {
  clearTimeout(cycleTimer)
  const many = photos.length > PAGE_SIZE
  $('#galleryPlay').hidden = !many
  $('#gallerySave').hidden = !photos.length
  $('#galleryPlay').innerHTML = `${iconSVG(playing ? 'pause' : 'play')}<span>${playing ? 'Pause' : 'Play'}</span>`
  $('#galleryPlay').setAttribute('aria-label', playing ? 'Pause slideshow' : 'Play slideshow')
  $('#galleryPage').setAttribute('aria-live', playing && many ? 'off' : 'polite')
  if (!isGalleryOpen() || !many || !playing || selected !== null || document.hidden || grid.contains(document.activeElement)) return
  cycleTimer = setTimeout(() => {
    page = (page + 1) % Math.ceil(photos.length / PAGE_SIZE)
    renderGallery()
    dealIn()
  }, PAGE_MS)
}

// Photos land one by one, like prints being dealt onto a table.
function dealIn(delay = 0) {
  if (reduced) return
  grid.querySelectorAll('.gallery-tile').forEach((tile, i) => {
    const tilt = Number(tile.dataset.tilt) || 0
    tile.animate([
      { opacity: 0, transform: `translateY(60px) rotate(${tilt + (i % 2 ? 7 : -7)}deg) scale(.86)` },
      { opacity: 1, transform: `rotate(${tilt}deg)` },
    ], { duration: 700, delay: delay + i * 85, easing: 'cubic-bezier(.3, 1.35, .6, 1)', fill: 'backwards' })
  })
}

export function showGallery() {
  if (!finale) return
  stopIntro()
  const opening = mosaic.hidden
  stage.dataset.finaleView = 'gallery'
  mosaic.hidden = false
  stage.dispatchEvent(new Event('finale-gallery-open'))
  $('#showGallery').setAttribute('aria-pressed', 'true')
  $('#showColony').setAttribute('aria-pressed', 'false')
  renderGallery()
  if (opening && !reduced) { mosaic.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, easing: 'ease-out' }); dealIn(350) }
}

export function showColony() {
  if (!finale) return
  stopIntro()
  closePhoto(false)
  stage.dataset.finaleView = 'colony'
  mosaic.hidden = true
  clearTimeout(cycleTimer)
  $('#showGallery').setAttribute('aria-pressed', 'false')
  $('#showColony').setAttribute('aria-pressed', 'true')
}

function changePage(delta) {
  page += delta
  renderGallery()
  dealIn()
}

function openPhoto(index) {
  if (!photos.length) return
  const wasOpen = selected !== null
  selected = Math.max(0, Math.min(index, photos.length - 1))
  clearTimeout(cycleTimer)
  const p = photos[selected]
  // Recreate the image too, so a failed image never leaves the next photo in its error state.
  const image = document.createElement('img')
  image.id = 'detailImage'
  photoImage(image, p)
  $('.detail-photo').replaceChildren(image)
  $('#detailNumber').textContent = `Photo ${selected + 1} of ${photos.length}`
  $('#detailNames').textContent = p.names || 'A little hello'
  $('#detailCaption').textContent = p.caption || ''
  $('#photoPrev').disabled = selected === 0
  $('#photoNext').disabled = selected === photos.length - 1
  detail.hidden = false
  if (!wasOpen) $('#photoClose').focus({ preventScroll: true })
}

function closePhoto(restoreFocus = true) {
  const index = selected
  selected = null
  detail.hidden = true
  if (restoreFocus && index !== null) {
    page = Math.floor(index / PAGE_SIZE)
    renderGallery()
    grid.querySelector(`[data-photo="${index}"]`)?.focus({ preventScroll: true })
  }
  scheduleCycle()
}

export function handleKey(e) {
  if (!finale) return false
  if (selected !== null) {
    if (e.code === 'Escape') closePhoto()
    else if (e.code === 'ArrowLeft') openPhoto(selected - 1)
    else if (e.code === 'ArrowRight') openPhoto(selected + 1)
    else if (e.code === 'Tab') {
      const buttons = [...detail.querySelectorAll('button:not(:disabled)')]
      const index = buttons.indexOf(document.activeElement)
      const next = (index + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length
      buttons[next].focus()
    } else if (e.code === 'Enter' || e.code === 'Space') return false
    // Host shortcuts must not accidentally reset a round while browsing a photo.
    e.preventDefault()
    return true
  }
  if (e.code === 'KeyG') { isGalleryOpen() ? showColony() : showGallery() }
  else if (e.code === 'KeyS') saveAll()
  else if (isGalleryOpen() && e.code === 'ArrowLeft') changePage(-1)
  else if (isGalleryOpen() && e.code === 'ArrowRight') changePage(1)
  else return false
  e.preventDefault()
  return true
}

grid.addEventListener('click', e => {
  const button = e.target.closest('[data-photo]')
  if (button) openPhoto(Number(button.dataset.photo))
})
$('#galleryPrev').addEventListener('click', () => changePage(-1))
$('#galleryNext').addEventListener('click', () => changePage(1))
// Host download: every photo from the round in one ZIP, named by who's in it.
let saving = false
const slug = (text) => text.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
function saveLabel(text, icon = 'save') {
  $('#gallerySave').innerHTML = `${iconSVG(icon)}<span>${text}</span>`
}
export async function saveAll() {
  if (saving || !finale || !photos.length) return
  saving = true
  const button = $('#gallerySave')
  button.disabled = true
  const files = []
  try {
    for (const [i, p] of photos.entries()) {
      saveLabel(`Packing ${i + 1} of ${photos.length}`)
      try {
        const file = await preparePhotoFile(p.url, i + 1)
        const name = slug(p.names || '')
        files.push(name ? new File([file], file.name.replace(/(\.\w+)$/, `-${name}$1`), { type: file.type }) : file)
      } catch (err) { console.warn('Skipped photo', p.url, err) }
    }
    if (!files.length) throw new Error('No photos could be downloaded')
    const day = new Date().toISOString().slice(0, 10)
    downloadPhotoFile(await createPhotoZip(files), `icebreakers-photos-${day}.zip`)
    saveLabel(files.length === photos.length ? `Saved ${files.length}` : `Saved ${files.length} of ${photos.length}`, 'check')
  } catch (err) {
    console.warn(err)
    saveLabel('Save failed, try again')
  } finally {
    saving = false
    button.disabled = false
    setTimeout(() => { if (!saving) saveLabel('Save all') }, 4000)
  }
}
$('#gallerySave').addEventListener('click', saveAll)
$('#galleryPlay').addEventListener('click', () => { playing = !playing; scheduleCycle() })
$('#photoClose').addEventListener('click', () => closePhoto())
$('#photoPrev').addEventListener('click', () => openPhoto(selected - 1))
$('#photoNext').addEventListener('click', () => openPhoto(selected + 1))
$('#showGallery').addEventListener('click', showGallery)
$('#showColony').addEventListener('click', showColony)
grid.addEventListener('focusin', scheduleCycle)
grid.addEventListener('focusout', () => queueMicrotask(scheduleCycle))
document.addEventListener('visibilitychange', scheduleCycle)

export function resetWallVisibility() { wall.classList.remove('gone') }
