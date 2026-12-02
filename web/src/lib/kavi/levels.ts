import type { KaviLevelScheme } from './types'

const JSS_SS_LEVELS = ['JSS 1', 'JSS 2', 'JSS 3', 'SS 1', 'SS 2', 'SS 3']
const YEAR_1_13_LEVELS = Array.from({ length: 13 }, (_, index) => `Year ${index + 1}`)
const GRADE_1_12_LEVELS = Array.from({ length: 12 }, (_, index) => `Grade ${index + 1}`)

export function levelOptionsForScheme(scheme: KaviLevelScheme | undefined): string[] {
  if (scheme === 'jss_ss') return JSS_SS_LEVELS
  if (scheme === 'year_1_13') return YEAR_1_13_LEVELS
  if (scheme === 'grade_1_12') return GRADE_1_12_LEVELS
  return []
}
