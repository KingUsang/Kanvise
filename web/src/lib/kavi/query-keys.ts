export const kaviQueryKeys = {
  all: (accountId: string | null) => ['kavi', accountId] as const,
  availability: (accountId: string | null) =>
    ['kavi', accountId, 'availability'] as const,
  latestDraft: (
    accountId: string | null,
    feature: string,
    relatedType: string,
    relatedId: string,
  ) => ['kavi', accountId, 'draft', feature, relatedType, relatedId] as const,
  suggestions: (
    accountId: string | null,
    scope: 'dashboard' | 'student',
    studentId?: string,
  ) => ['kavi', accountId, 'suggestions', scope, studentId ?? 'all'] as const,
}
