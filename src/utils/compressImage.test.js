import { describe, expect, it } from 'vitest'
import { compressImage } from './compressImage'

describe('compressImage', () => {
  it('returns small images and GIFs unchanged without re-encoding', async () => {
    const small = new File([new Uint8Array(1024)], 'small.jpg', { type: 'image/jpeg' })
    expect(await compressImage(small)).toBe(small)

    const gif = new File([new Uint8Array(400 * 1024)], 'anim.gif', { type: 'image/gif' })
    expect(await compressImage(gif)).toBe(gif)
  })

  it('gracefully falls back to original file when browser cannot decode it', async () => {
    const heic = new File([new Uint8Array(400 * 1024)], 'iphone.heic', { type: 'image/heic' })
    expect(await compressImage(heic)).toBe(heic)
  })
})
