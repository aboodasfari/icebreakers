import { afterEach, describe, expect, it, vi } from 'vitest'
import { preparePhotoFile, createPhotoZip } from '../public/shared/save-photos.js'

afterEach(() => vi.unstubAllGlobals())

describe('photo saving', () => {
  it('keeps the original image bytes and assigns the matching filename and type', async () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0xff])
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(bytes, { headers: { 'Content-Type': 'image/png' } })))
    const file = await preparePhotoFile('/photo/one', 3)
    expect(file.name).toBe('icebreakers-03.png')
    expect(file.type).toBe('image/png')
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(bytes)
  })

  it('rejects missing photos and HTML error pages rather than saving them as images', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response('Gone', { status: 404 }))
      .mockResolvedValueOnce(new Response('<h1>Unavailable</h1>', { headers: { 'Content-Type': 'text/html' } }))
      .mockResolvedValueOnce(new Response('', { headers: { 'Content-Type': 'image/jpeg' } })))
    await expect(preparePhotoFile('/photo/gone', 1)).rejects.toThrow('404')
    await expect(preparePhotoFile('/photo/error', 2)).rejects.toThrow('not a supported image')
    await expect(preparePhotoFile('/photo/empty', 3)).rejects.toThrow('empty')
  })

  it('includes every original image and UTF-8 filename in one ZIP', async () => {
    const files = [new File(['first'], 'icebreakers-01.jpg'), new File([new Uint8Array([0, 0xff, 7])], 'penguin-\u00e9.png')]
    const zip = await createPhotoZip(files)
    expect(zip.type).toBe('application/zip')
    const bytes = new Uint8Array(await zip.arrayBuffer())
    const end = new DataView(bytes.buffer, bytes.length - 22)
    expect(end.getUint32(0, true)).toBe(0x06054b50)
    expect(end.getUint16(10, true)).toBe(files.length)
    let offset = end.getUint32(16, true)
    for (const file of files) {
      const directory = new DataView(bytes.buffer, offset)
      const nameLength = directory.getUint16(28, true)
      expect(new TextDecoder().decode(bytes.slice(offset + 46, offset + 46 + nameLength))).toBe(file.name)
      const localOffset = directory.getUint32(42, true)
      const local = new DataView(bytes.buffer, localOffset)
      const start = localOffset + 30 + local.getUint16(26, true)
      expect(bytes.slice(start, start + directory.getUint32(24, true))).toEqual(new Uint8Array(await file.arrayBuffer()))
      offset += 46 + nameLength
    }
    expect(offset).toBe(bytes.length - 22)
  })
})
