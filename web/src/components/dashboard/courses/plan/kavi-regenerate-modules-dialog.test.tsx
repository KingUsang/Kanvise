import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RegenerateUntouchedModulesDraft } from '@/lib/kavi/types'

const mocks = vi.hoisted(() => ({
  applyKaviModuleReplacements: vi.fn(),
  stream: {
    phase: 'idle' as 'idle' | 'preparing' | 'retrying' | 'done' | 'error' | 'stopped',
    requestId: null as string | null,
    items: [] as any[],
    expectedItems: null as number | null,
    draftId: 'draft-regen-1' as string | null,
    draft: null as RegenerateUntouchedModulesDraft | null,
    errorMessage: null as string | null,
    retryable: false,
    start: vi.fn(),
    stop: vi.fn(),
    reset: vi.fn(),
  },
}))

vi.mock('@/lib/course-plan-api', () => ({
  applyKaviModuleReplacements: mocks.applyKaviModuleReplacements,
}))
vi.mock('@/lib/kavi/api', () => ({
  submitKaviFeedback: vi.fn(),
  updateKaviDraftStatus: vi.fn().mockResolvedValue({}),
}))
vi.mock('@/lib/kavi/hooks', () => ({
  useKaviStream: () => mocks.stream,
}))

import { RegenerateModulesDialog } from './kavi-regenerate-modules-dialog'

const DRAFT: RegenerateUntouchedModulesDraft = {
  kept_module_count: 2,
  modules: [
    {
      source_module_id: 'mod-1',
      original_title: 'Quadratics',
      replacement: {
        title: 'Quadratic Equations',
        description: 'Factoring and formula',
        why_this_order: 'Follows linear systems.',
        topics: [{ title: 'Factoring', objectives: ['Factor monic quadratics'] }],
      },
    },
    {
      source_module_id: 'mod-2',
      original_title: 'Geometry',
      replacement: {
        title: 'Coordinate Geometry',
        description: 'Lines and distance',
        why_this_order: 'Connects algebra to graphs.',
        topics: [{ title: 'Midpoint', objectives: ['Find midpoints'] }],
      },
    },
  ],
}

afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  mocks.stream.phase = 'done'
  mocks.stream.draftId = 'draft-regen-1'
  mocks.stream.draft = DRAFT
  mocks.stream.errorMessage = null
  mocks.stream.retryable = false
})

describe('RegenerateModulesDialog (04 CRS-04)', () => {
  it('preselects neither Replace nor Keep and enables Apply choices only when all modules are decided', async () => {
    const onApplied = vi.fn()
    mocks.applyKaviModuleReplacements.mockResolvedValue({
      plan: { plan: { status: 'active' } },
      replaced_count: 1,
      kept_count: 1,
    })

    render(
      <RegenerateModulesDialog
        open
        courseId="course-1"
        onClose={vi.fn()}
        onApplied={onApplied}
      />,
    )

    expect(
      screen.getByText("Kavi redrafted 2 modules. 2 modules were kept because they're in use."),
    ).toBeInTheDocument()

    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(4)
    radios.forEach((radio) => expect(radio).not.toBeChecked())

    const applyBtn = screen.getByRole('button', { name: 'Apply choices' })
    expect(applyBtn).toBeDisabled()

    fireEvent.click(radios[0]) // mod-1 Replace
    expect(applyBtn).toBeDisabled()

    fireEvent.click(radios[3]) // mod-2 Keep
    expect(applyBtn).toBeEnabled()

    fireEvent.click(applyBtn)
    await waitFor(() =>
      expect(mocks.applyKaviModuleReplacements).toHaveBeenCalledWith('course-1', {
        draft_id: 'draft-regen-1',
        decisions: [
          { source_module_id: 'mod-1', decision: 'replace' },
          { source_module_id: 'mod-2', decision: 'keep' },
        ],
      }),
    )
    expect(onApplied).toHaveBeenCalled()
  })
})
