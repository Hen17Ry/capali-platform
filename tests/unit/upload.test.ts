import { describe, expect, it } from 'vitest'
import { detectDocumentType, detectImageType, resolveUploadFolder } from '~~/server/utils/upload'

const bytes = (...values: number[]) => new Uint8Array(values)
const text = (value: string) => new TextEncoder().encode(value)

describe('detectImageType', () => {
  it('reconnaît JPEG, PNG et WebP à leur contenu', () => {
    expect(detectImageType(bytes(0xFF, 0xD8, 0xFF, 0xE0))?.contentType).toBe('image/jpeg')
    expect(detectImageType(bytes(0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0))?.extension).toBe('png')
    expect(detectImageType(text('RIFF\0\0\0\0WEBPVP8 '))?.extension).toBe('webp')
  })

  it.each([
    ['SVG (peut contenir des scripts)', text('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')],
    ['HTML déguisé', text('<html><script>alert(1)</script>')],
    ['GIF', text('GIF89a')],
    ['fichier vide', bytes()],
  ])('refuse %s', (_label, data) => {
    expect(detectImageType(data)).toBeNull()
  })
})

describe('detectDocumentType', () => {
  it('reconnaît un PDF quel que soit son nom', () => {
    expect(detectDocumentType(text('%PDF-1.7'), 'guide.exe')?.contentType).toBe('application/pdf')
  })

  it('n\'accepte une archive ZIP que comme document Office', () => {
    const zip = bytes(0x50, 0x4B, 0x03, 0x04)
    expect(detectDocumentType(zip, 'cv.docx')?.extension).toBe('docx')
    expect(detectDocumentType(zip, 'archive.zip')).toBeNull()
    expect(detectDocumentType(zip, 'page.html')).toBeNull()
  })

  it('refuse un exécutable renommé', () => {
    expect(detectDocumentType(text('MZ\x90\x00'), 'document.pdf')).toBeNull()
  })
})

describe('resolveUploadFolder', () => {
  it('autorise les membres à déposer un avatar ou une image de message', () => {
    expect(resolveUploadFolder('avatars', 'image', false)).toBe('avatars')
    expect(resolveUploadFolder('messages', 'image', false)).toBe('messages')
  })

  it('réserve les dossiers de contenu aux administrateurs', () => {
    expect(() => resolveUploadFolder('resources', 'image', false)).toThrow(expect.objectContaining({ statusCode: 403 }))
    expect(resolveUploadFolder('resources', 'image', true)).toBe('resources')
  })

  it.each([['../secrets'], ['constructor'], ['__proto__'], [undefined], [['avatars']]])('refuse le dossier %j', (folder) => {
    expect(() => resolveUploadFolder(folder, 'image', true)).toThrow(expect.objectContaining({ statusCode: 400 }))
  })

  it('refuse un document dans un dossier d\'images', () => {
    expect(() => resolveUploadFolder('avatars', 'document', true)).toThrow(expect.objectContaining({ statusCode: 400 }))
  })
})
