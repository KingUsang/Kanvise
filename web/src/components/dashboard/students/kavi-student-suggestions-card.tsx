'use client'

import { useState } from 'react'
import {
  KaviNotNowPrompt,
  KaviSuggestionCard,
  type KaviDismissReason,
} from '@/components/kavi/kavi-suggestion-card'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { Card } from '@/components/ui/card'
import type { KaviSuggestionCardDraft } from '@/lib/kavi/types'

export function KaviStudentSuggestionsCard({
  kaviEnabled,
  cards,
  draftId = null,
  fallbackCourseId,
  online = true,
  onUseCard,
  onDismissCard,
}: {
  kaviEnabled: boolean
  cards: KaviSuggestionCardDraft[]
  draftId?: string | null
  fallbackCourseId?: string
  online?: boolean
  onUseCard: (card: KaviSuggestionCardDraft) => Promise<void>
  onDismissCard: (params: {
    ruleCardKey?: string
    draftId?: string
    reasonChip?: KaviDismissReason | null
  }) => void
}) {
  const [hidden, setHidden] = useState<string[]>([])
  const [pendingKey, setPendingKey] = useState<string | null>(null)
  const [whyNot, setWhyNot] = useState<Array<{ id: string; ruleCardKey?: string; draftId?: string }>>([])

  const visibleCards = cards.filter((card) => !hidden.includes(card.card_key)).slice(0, 3)

  if (visibleCards.length === 0 && whyNot.length === 0) return null

  const triggerNotNow = (card: KaviSuggestionCardDraft) => {
    setHidden((current) => [...current, card.card_key])
    setWhyNot((current) => [
      ...current,
      {
        id: card.card_key,
        ...(draftId ? { draftId } : { ruleCardKey: card.card_key }),
      },
    ])
  }

  const resolveWhyNot = (
    item: { id: string; ruleCardKey?: string; draftId?: string },
    reasonChip: KaviDismissReason | null,
  ) => {
    setWhyNot((current) => current.filter((entry) => entry.id !== item.id))
    onDismissCard({
      ruleCardKey: item.ruleCardKey,
      draftId: item.draftId,
      reasonChip,
    })
  }

  return (
    <Card aria-labelledby="student-kavi-suggestions">
      <div className="mb-3 flex items-center gap-2">
        {kaviEnabled ? <KaviMark /> : null}
        <h2
          id="student-kavi-suggestions"
          className="text-dashboard-section-title font-semibold text-dashboard-foreground"
        >
          {kaviEnabled ? 'Kavi suggests' : 'Suggestions'}
        </h2>
      </div>

      <ul className="space-y-3">
        {visibleCards.map((card) => (
          <li key={card.card_key}>
            <KaviSuggestionCard
              card={card}
              fallbackCourseId={fallbackCourseId}
              online={online}
              pending={pendingKey === card.card_key}
              onUse={async (target) => {
                setPendingKey(target.card_key)
                try {
                  await onUseCard(target)
                  setHidden((current) => [...current, target.card_key])
                } catch {
                  /* parent reports error */
                } finally {
                  setPendingKey(null)
                }
              }}
              onNotNow={() => triggerNotNow(card)}
            />
          </li>
        ))}

        {whyNot.map((item) => (
          <li key={`why:${item.id}`}>
            <KaviNotNowPrompt
              onSelectReason={(reason) => resolveWhyNot(item, reason)}
              onSkip={() => resolveWhyNot(item, null)}
            />
          </li>
        ))}
      </ul>
    </Card>
  )
}
