/**
 * Query keys for the course plan screens. Every key starts with the account,
 * so switching account never shows another account's plan, and one call to
 * `course(...)` refreshes everything about a course's plan.
 */
export function coursePlanQueryKeys(accountId: string | null | undefined) {
  const root = ['course-plan', accountId ?? null] as const
  return {
    root,
    course: (courseId: string) => [...root, courseId] as const,
    plan: (courseId: string, view: string | null) => [...root, courseId, 'plan', view ?? 'default'] as const,
    sources: (courseId: string) => [...root, courseId, 'sources'] as const,
    proposals: (courseId: string) => [...root, courseId, 'proposals'] as const,
  }
}
