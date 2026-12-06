'use client'

import { useState } from 'react'
import { KaviDraftFooter } from '@/components/kavi/kavi-draft-footer'
import { KaviStreamBanner } from '@/components/kavi/kavi-stream-banner'
import {
  KaviBasedOnLinks,
  KaviNotNowPrompt,
  KaviSuggestionCard,
  type KaviDismissReason,
} from '@/components/kavi/kavi-suggestion-card'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { KaviAnswerText } from '@/components/kavi/kavi-answer-text'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { fieldControlClassName } from '@/components/ui/field'
import { useKaviAvailability, useKaviStream } from '@/lib/kavi/hooks'
import type { AskKaviDraft, KaviCitation, KaviSuggestionCardDraft } from '@/lib/kavi/types'

/** One question and Kavi's answer, as a short thread. */
export function AskKaviAnswer({ question, answer, citations, fallbackCourseId }: {
  question: string
  answer: string
  citations: KaviCitation[]
  fallbackCourseId?: string
}) {
  return (
    <>
      {question ? (
        <p className="ml-auto w-fit max-w-[85%] rounded-dashboard-panel rounded-br-sm bg-dashboard-surface-subtle px-3.5 py-2 text-dashboard-small text-dashboard-foreground">
          <span className="sr-only">You asked: </span>{question}
        </p>
      ) : null}
      <div className="flex gap-2.5">
        <span className="mt-0.5 shrink-0"><KaviMark /></span>
        <div className="min-w-0 flex-1 space-y-2">
          <span className="sr-only">Kavi answered:</span>
          <KaviAnswerText answer={answer} />
          <KaviBasedOnLinks citations={citations} fallbackCourseId={fallbackCourseId} />
        </div>
      </div>
    </>
  )
}

export function AskKaviCard({
  studentId,
  studentFirstName,
  primaryCourseId,
  online = true,
  onUseSuggestion,
  onDismissSuggestion,
}: {
  studentId: string
  studentFirstName: string
  primaryCourseId?: string
  online?: boolean
  onUseSuggestion?: (card: KaviSuggestionCardDraft, draftId: string | null) => Promise<void>
  onDismissSuggestion?: (params: {
    ruleCardKey?: string
    draftId?: string
    reasonChip?: KaviDismissReason | null
  }) => void
}) {
  const kaviAvailability = useKaviAvailability()
  const kaviStream = useKaviStream<AskKaviDraft>('ask_kavi')

  const [question, setQuestion] = useState('')
  const [lastQuestion, setLastQuestion] = useState('')
  const [dismissedCards, setDismissedCards] = useState<string[]>([])
  const [whyNot, setWhyNot] = useState<Array<{ id: string; ruleCardKey?: string; draftId?: string }>>([])
  const [pendingCard, setPendingCard] = useState<string | null>(null)

  if (!kaviAvailability.data?.features.ask_kavi) return null

  const first = studentFirstName.trim() || 'this student'
  const suggestedChips = [
    `How is ${first} doing?`,
    'What should we do next?',
    'What keeps coming up?',
  ]

  const isStreaming = kaviStream.phase === 'preparing' || kaviStream.phase === 'retrying'
  const trimmed = question.trim()

  const askQuestion = (text: string) => {
    const clean = text.trim()
    if (clean.length < 2 || !online || isStreaming) return
    setLastQuestion(clean)
    setDismissedCards([])
    setWhyNot([])
    void kaviStream.start({ student_id: studentId, question: clean })
  }

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    askQuestion(question)
  }

  const isNotEnough =
    kaviStream.phase === 'error' &&
    (kaviStream.rawError?.kind === 'not_enough' ||
      kaviStream.rawError?.reason_code === 'fewer_than_two_summaries')

  const followUpCards = (kaviStream.draft?.suggestions ?? []).filter(
    (card) => !dismissedCards.includes(card.card_key),
  )

  return (
    <Card aria-labelledby="ask-kavi-heading">
      <div className="mb-1 flex items-center gap-2">
        <KaviMark />
        <h2
          id="ask-kavi-heading"
          className="text-dashboard-section-title font-medium text-dashboard-foreground"
        >
          Ask Kavi about {first}
        </h2>
      </div>
      <p className="mb-3 text-dashboard-secondary text-dashboard-muted">
        Only you see Kavi&apos;s answers.
      </p>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {suggestedChips.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={!online || isStreaming}
            onClick={() => {
              setQuestion(chip)
              askQuestion(chip)
            }}
            className="inline-flex min-h-11 items-center rounded-full border border-dashboard-outline bg-dashboard-surface px-3.5 text-dashboard-small text-dashboard-foreground hover:border-dashboard-primary hover:text-dashboard-primary disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-dashboard-focus"
          >
            {chip}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <label htmlFor="ask-kavi-input" className="sr-only">
          Ask Kavi about {first}
        </label>
        <input
          id="ask-kavi-input"
          type="text"
          maxLength={500}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={`e.g. How is ${first} doing with simultaneous equations?`}
          className={`${fieldControlClassName} flex-1`}
        />
        <Button
          type="submit"
          variant="primary"
          disabled={!online || isStreaming || trimmed.length < 2}
        >
          Ask
        </Button>
      </form>

      {isStreaming ? (
        <div className="mt-3">
          <KaviStreamBanner
            phase={kaviStream.phase}
            preparingLabel={`Kavi is looking through ${first}'s lessons…`}
            onStop={() => void kaviStream.stop()}
          />
        </div>
      ) : null}

      {kaviStream.phase === 'error' ? (
        <div className="mt-3 rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface-subtle p-3">
          {isNotEnough ? (
            <p className="text-dashboard-small text-dashboard-foreground">
              There isn&apos;t enough yet. Ask again after a couple of lesson summaries.
            </p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-dashboard-small text-dashboard-foreground">
                Kavi couldn&apos;t answer right now.
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => askQuestion(lastQuestion || question)}
              >
                Try again
              </Button>
            </div>
          )}
        </div>
      ) : null}

      {kaviStream.phase === 'done' && kaviStream.draft ? (
        <div className="mt-4 space-y-3 border-t border-dashboard-outline pt-4">
          <AskKaviAnswer question={lastQuestion} answer={kaviStream.draft.answer} citations={kaviStream.draft.based_on} fallbackCourseId={primaryCourseId} />

          {onUseSuggestion && (followUpCards.length > 0 || whyNot.length > 0) ? (
            <ul className="space-y-2">
              {followUpCards.map((card) => (
                <li key={card.card_key}>
                  <KaviSuggestionCard
                    card={card}
                    fallbackCourseId={primaryCourseId}
                    online={online}
                    pending={pendingCard === card.card_key}
                    onUse={async (target) => {
                      setPendingCard(target.card_key)
                      try {
                        await onUseSuggestion(target, kaviStream.draftId)
                        setDismissedCards((current) => [...current, target.card_key])
                      } catch {
                        /* parent handles toast */
                      } finally {
                        setPendingCard(null)
                      }
                    }}
                    onNotNow={() => {
                      setDismissedCards((current) => [...current, card.card_key])
                      setWhyNot((current) => [
                        ...current,
                        { id: card.card_key, ruleCardKey: card.card_key },
                      ])
                    }}
                  />
                </li>
              ))}
              {whyNot.map((item) => (
                <li key={`why:${item.id}`}>
                  <KaviNotNowPrompt
                    onSelectReason={(reason) => {
                      setWhyNot((current) => current.filter((entry) => entry.id !== item.id))
                      onDismissSuggestion?.({
                        ruleCardKey: item.ruleCardKey,
                        draftId: item.draftId,
                        reasonChip: reason,
                      })
                    }}
                    onSkip={() => {
                      setWhyNot((current) => current.filter((entry) => entry.id !== item.id))
                      onDismissSuggestion?.({
                        ruleCardKey: item.ruleCardKey,
                        draftId: item.draftId,
                        reasonChip: null,
                      })
                    }}
                  />
                </li>
              ))}
            </ul>
          ) : null}

          <KaviDraftFooter draftId={kaviStream.draftId} feature="ask_kavi" compact />
        </div>
      ) : null}
    </Card>
  )
}
