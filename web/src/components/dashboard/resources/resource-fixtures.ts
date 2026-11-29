import type { CourseResources, DeletedFile, Library, LibraryFile, LibraryFolder, LibraryUsage } from '@/lib/resources-api'

/** Made-up data for the design preview and the tests. No real names or ids. */

const MB = 1024 * 1024

export const usageFixture: LibraryUsage = {
  used_bytes: 412 * MB, limit_bytes: 5 * 1024 * MB, nearly_full: false, full: false, uploads_today: 3, uploads_per_day: 200,
}
export const usageNearlyFull: LibraryUsage = { ...usageFixture, used_bytes: Math.round(4.1 * 1024 * MB), nearly_full: true }
export const usageFull: LibraryUsage = { ...usageFixture, used_bytes: 5 * 1024 * MB, nearly_full: true, full: true }

const algebra = { id: '00000000-0000-4000-8000-00000000c001', name: 'Algebra 1', colour: 'indigo' }
const biology = { id: '00000000-0000-4000-8000-00000000c002', name: 'Biology', colour: 'teal' }

export const courseOptionsFixture = [algebra, biology]

export const filesFixture: LibraryFile[] = [
  {
    id: '00000000-0000-4000-8000-00000000f001', title: 'Quadratics worksheet', file_name: 'quadratics.pdf', file_type: 'pdf', kind: 'pdf', size_bytes: Math.round(1.4 * MB),
    created_at: '2026-12-02T10:00:00Z', folder: null, courses: [algebra, biology], team_shared: false, owner_name: 'Tia Tutor', is_mine: true, can_change: true,
  },
  {
    id: '00000000-0000-4000-8000-00000000f002', title: 'Cell diagram', file_name: 'cell.png', file_type: 'png', kind: 'image', size_bytes: 820 * 1024,
    created_at: '2026-12-01T09:30:00Z', folder: { id: '00000000-0000-4000-8000-00000000d001', name: 'Biology notes' }, courses: [biology], team_shared: false, owner_name: 'Tia Tutor', is_mine: true, can_change: true,
  },
  {
    id: '00000000-0000-4000-8000-00000000f003', title: 'Term 1 slides', file_name: 'term1.pptx', file_type: 'pptx', kind: 'document', size_bytes: 6 * MB,
    created_at: '2026-11-28T15:00:00Z', folder: null, courses: [], team_shared: true, owner_name: 'Ada Admin', is_mine: false, can_change: false,
  },
]

export const foldersFixture: LibraryFolder[] = [
  { id: '00000000-0000-4000-8000-00000000d001', name: 'Biology notes', team_shared: false, file_count: 1, owner_name: 'Tia Tutor', can_change: true },
  { id: '00000000-0000-4000-8000-00000000d002', name: 'Team worksheets', team_shared: true, file_count: 4, owner_name: 'Ada Admin', can_change: false },
]

export function libraryFixture(patch: Partial<Library> = {}): Library {
  return { folder: null, folders: foldersFixture, files: filesFixture, usage: usageFixture, canShareWithTeam: false, hasMore: false, page: 1, ...patch }
}

export const deletedFixture: DeletedFile[] = [
  { id: '00000000-0000-4000-8000-00000000e001', title: 'Old past paper', file_name: 'old.pdf', kind: 'pdf', size_bytes: 2 * MB, deleted_at: '2026-11-30T10:00:00Z', days_left: 22 },
]

export function courseResourcesFixture(patch: Partial<CourseResources> = {}): CourseResources {
  return {
    course: { id: algebra.id, name: algebra.name },
    can_edit: true,
    items: [
      { kind: 'file', attachment_id: '00000000-0000-4000-8000-00000000a001', file: { id: filesFixture[0].id, title: 'Quadratics worksheet', file_name: 'quadratics.pdf', file_type: 'pdf', kind: 'pdf', size_bytes: filesFixture[0].size_bytes, created_at: '2026-12-02T10:00:00Z' } },
      {
        kind: 'folder', attachment_id: '00000000-0000-4000-8000-00000000a002',
        folder: {
          id: foldersFixture[1].id, name: 'Team worksheets',
          files: [{ id: filesFixture[2].id, title: 'Term 1 slides', file_name: 'term1.pptx', file_type: 'pptx', kind: 'document', size_bytes: 6 * MB, created_at: '2026-11-28T15:00:00Z' }],
        },
      },
    ],
    ...patch,
  }
}
