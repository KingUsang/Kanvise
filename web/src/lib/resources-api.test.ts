import { describe, expect, it } from 'vitest'
import { contentTypeOf, emptyLibraryFilters, fileProblem, formatBytes, libraryQueryString, MAX_FILE_BYTES } from './resources-api'

const f = (name: string, size = 100, type = '') => ({ name, size, type })

describe('upload limits (15)', () => {
  it('accepts PDF, Word, PowerPoint and images up to 20 MB', () => {
    for (const name of ['a.pdf', 'a.doc', 'a.DOCX', 'a.ppt', 'a.pptx', 'a.png', 'a.jpg', 'a.jpeg']) expect(fileProblem(f(name))).toBeNull()
    expect(fileProblem(f('a.pdf', MAX_FILE_BYTES))).toBeNull()
  })

  it('names the file type that is not accepted', () => {
    expect(fileProblem(f('setup.exe'))).toBe("Kanvise can't use .exe files. Upload a PDF, Word, PowerPoint or image file.")
    expect(fileProblem(f('noextension'))).toBe("Kanvise can't use that kind of files. Upload a PDF, Word, PowerPoint or image file.")
  })

  it('refuses video by type or extension', () => {
    expect(fileProblem(f('a.mp4', 100, 'video/mp4'))).toBe("Kanvise can't store videos yet. Put a link in the instructions instead.")
    expect(fileProblem(f('a.mov'))).toContain("can't store videos")
  })

  it('refuses over 20 MB and empty files', () => {
    expect(fileProblem(f('a.pdf', MAX_FILE_BYTES + 1))).toBe('That file is too big. The limit is 20 MB.')
    expect(fileProblem(f('a.pdf', 0))).toContain('empty')
  })

  it('takes the content type from the name, so a blank browser type still works', () => {
    expect(contentTypeOf(f('a.docx'))).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    expect(contentTypeOf(f('a.JPG', 1, 'application/octet-stream'))).toBe('image/jpeg')
  })

  it('formats sizes', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2 KB')
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1.5 MB')
    expect(formatBytes(4.1 * 1024 * 1024 * 1024)).toBe('4.1 GB')
  })

  it('builds the library query from the filters, leaving empty ones out', () => {
    expect(libraryQueryString(emptyLibraryFilters)).toBe('sort=uploaded&dir=desc&page=1')
    const query = new URLSearchParams(libraryQueryString({ ...emptyLibraryFilters, q: 'a b', all: true, type: 'pdfs', course: 'c1', page: 2 }))
    expect(query.get('q')).toBe('a b')
    expect(query.get('all')).toBe('1')
    expect(query.get('type')).toBe('pdfs')
    expect(query.get('course_id')).toBe('c1')
    expect(query.get('page')).toBe('2')
    expect(new URLSearchParams(libraryQueryString({ ...emptyLibraryFilters, all: true, folder: 'f1' })).get('all')).toBeNull()
  })
})
