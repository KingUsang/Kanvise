import { fireEvent, screen } from '@testing-library/react'

const NAME = /^(Students|Tutors):/

/** Opens every closed people drop-down, so its rows can be read and ticked. */
export function openPickers() {
  for (const button of screen.queryAllByRole('button', { name: NAME, expanded: false })) fireEvent.click(button)
}

/** The same, for a drop-down that appears once its people have loaded. */
export async function findPickers() {
  await screen.findAllByRole('button', { name: NAME }, { timeout: 4000 })
  openPickers()
}
