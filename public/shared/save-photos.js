export async function preparePhotoFile(url, number) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Photo request failed (${response.status})`)
  let blob = await response.blob()
  let type = blob.type.split(';')[0]
  if (type === 'image/svg+xml') {
    const objectUrl = URL.createObjectURL(blob)
    try {
      const image = new Image()
      await new Promise((resolve, reject) => {
        image.onload = resolve
        image.onerror = () => reject(new Error('Could not decode the practice photo'))
        image.src = objectUrl
      })
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth; canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Photo conversion is not available')
      context.drawImage(image, 0, 0)
      blob = await new Promise((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(new Error('Could not prepare the practice photo')), 'image/jpeg', 0.92))
      type = 'image/jpeg'
    } finally { URL.revokeObjectURL(objectUrl) }
  }
  const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[type]
  if (!extension || !blob.size) throw new Error('The photo is empty or not a supported image')
  return new File([blob], `icebreakers-${String(number).padStart(2, '0')}.${extension}`, { type })
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0)
  return value >>> 0
})
function crc32(bytes) {
  let value = 0xffffffff
  for (const byte of bytes) value = (value >>> 8) ^ crcTable[(value ^ byte) & 255]
  return (value ^ 0xffffffff) >>> 0
}

// Store already-compressed photos without recompressing them. ZIP32, UTF-8 filenames.
export async function createPhotoZip(files) {
  if (!files.length || files.length > 65535) throw new Error('Invalid number of photos for a ZIP')
  const chunks = [], directory = []
  let offset = 0, directorySize = 0
  for (const file of files) {
    const name = new TextEncoder().encode(file.name)
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (!name.length || name.length > 65535 || offset + bytes.length + name.length + 30 > 0xffffffff)
      throw new Error('This album is too large for a ZIP')
    const crc = crc32(bytes)
    const local = new Uint8Array(30 + name.length)
    const header = new DataView(local.buffer)
    header.setUint32(0, 0x04034b50, true)
    header.setUint16(4, 20, true)
    header.setUint16(6, 0x0800, true)
    header.setUint16(12, 0x21, true)
    header.setUint32(14, crc, true)
    header.setUint32(18, bytes.length, true)
    header.setUint32(22, bytes.length, true)
    header.setUint16(26, name.length, true)
    local.set(name, 30)
    chunks.push(local, bytes)

    const central = new Uint8Array(46 + name.length)
    const entry = new DataView(central.buffer)
    entry.setUint32(0, 0x02014b50, true)
    entry.setUint16(4, 20, true)
    entry.setUint16(6, 20, true)
    entry.setUint16(8, 0x0800, true)
    entry.setUint16(14, 0x21, true)
    entry.setUint32(16, crc, true)
    entry.setUint32(20, bytes.length, true)
    entry.setUint32(24, bytes.length, true)
    entry.setUint16(28, name.length, true)
    entry.setUint32(42, offset, true)
    central.set(name, 46)
    directory.push(central)
    directorySize += central.length
    offset += local.length + bytes.length
  }
  if (offset + directorySize + 22 > 0xffffffff) throw new Error('This album is too large for a ZIP')
  const end = new Uint8Array(22)
  const record = new DataView(end.buffer)
  record.setUint32(0, 0x06054b50, true)
  record.setUint16(8, files.length, true)
  record.setUint16(10, files.length, true)
  record.setUint32(12, directorySize, true)
  record.setUint32(16, offset, true)
  return new Blob([...chunks, ...directory, end], { type: 'application/zip' })
}

export function downloadPhotoFile(file, name = file.name) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url; link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
