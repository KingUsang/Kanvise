import { ArrowRight, Check, Lock, Mic, Sparkles, VideoOff } from 'lucide-react'
import type { HelpVisual } from '@/content/help'

function Pin({ n }: { n: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-dashboard-primary text-xs font-medium text-white shadow-sm ring-2 ring-white"
    >
      {n}
    </span>
  )
}

function SummaryCompleteMock() {
  return (
    <div aria-hidden="true" className="rounded-xl border border-dashboard-outline bg-dashboard-page p-4 text-left text-xs sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashboard-outline pb-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.12em] text-dashboard-muted">GCSE Maths · Amara O.</p>
          <p className="mt-0.5 text-sm font-medium text-dashboard-foreground">Simultaneous equations</p>
        </div>
        <span className="rounded-full bg-dashboard-surface-subtle px-2.5 py-1 text-[11px] font-medium text-dashboard-muted">
          Draft · Hidden from student
        </span>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-dashboard-outline bg-dashboard-surface p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-dashboard-foreground">What we covered</span>
            <Pin n={1} />
          </div>
          <div className="mt-2 space-y-1.5 text-[11px] text-dashboard-muted">
            <p className="flex items-center justify-between rounded bg-dashboard-surface-subtle px-2 py-1">
              <span>Substitution method</span>
              <span className="font-medium text-dashboard-success">Got it</span>
            </p>
            <p className="flex items-center justify-between rounded bg-dashboard-surface-subtle px-2 py-1">
              <span>Word problems</span>
              <span className="font-medium text-dashboard-warning">Needs more work</span>
            </p>
          </div>
        </div>
        <div className="rounded-lg border border-dashboard-primary/25 bg-dashboard-entity-lesson-tint/60 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-medium text-dashboard-primary">
              <Sparkles className="size-3.5" />
              Draft with Kavi
            </span>
            <Pin n={2} />
          </div>
          <p className="mt-1.5 text-[11px] leading-4 text-dashboard-muted">
            Pulls a clean first draft from a 5+ min consented recording or your lesson notes.
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-dashboard-outline pt-3">
        <span className="rounded-lg border border-dashboard-outline-strong bg-dashboard-surface px-3 py-1.5 text-xs font-medium text-dashboard-foreground">
          Preview
        </span>
        <span className="inline-flex items-center gap-2 rounded-lg bg-dashboard-primary px-3 py-1.5 text-xs font-medium text-white">
          Complete
          <Pin n={3} />
        </span>
      </div>
    </div>
  )
}

function PayoutFlowMock() {
  return (
    <div aria-hidden="true" className="grid gap-3 rounded-xl border border-dashboard-outline bg-dashboard-page p-4 text-left text-xs sm:grid-cols-3 sm:p-5">
      <div className="rounded-lg border border-dashboard-outline bg-dashboard-surface p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium uppercase tracking-[0.1em] text-dashboard-muted">Link</span>
          <Pin n={1} />
        </div>
        <p className="mt-2 text-sm font-medium text-dashboard-foreground">Payment link</p>
        <p className="mt-1 text-[11px] text-dashboard-muted">Price in NGN, USD, GBP or EUR. Copy or share on WhatsApp.</p>
      </div>
      <div className="rounded-lg border border-dashboard-outline bg-dashboard-surface p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium uppercase tracking-[0.1em] text-dashboard-muted">Checkout</span>
          <Pin n={2} />
        </div>
        <p className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-dashboard-foreground">
          <Lock className="size-3.5 text-dashboard-primary" />
          Paystack checkout
        </p>
        <p className="mt-1 text-[11px] text-dashboard-muted">Card payment verified automatically with receipt emailed.</p>
      </div>
      <div className="rounded-lg border border-dashboard-success/30 bg-dashboard-success-tint/50 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium uppercase tracking-[0.1em] text-dashboard-success">Payout</span>
          <Pin n={3} />
        </div>
        <p className="mt-2 text-sm font-medium text-dashboard-foreground">Your Nigerian bank</p>
        <p className="mt-1 text-[11px] text-dashboard-muted">Tracked in Payments with naira amount received.</p>
      </div>
    </div>
  )
}

function StudentJoinFlowMock() {
  return (
    <div aria-hidden="true" className="grid gap-3 rounded-xl border border-dashboard-outline bg-dashboard-page p-4 text-left text-xs sm:grid-cols-3 sm:p-5">
      <div className="rounded-lg border border-dashboard-outline bg-dashboard-surface p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-dashboard-muted">Step 1</span>
          <Pin n={1} />
        </div>
        <p className="mt-2 font-medium text-dashboard-foreground">Algebra lesson · 4:00 PM</p>
        <span className="mt-2 inline-flex items-center gap-1 rounded-lg bg-dashboard-primary px-2.5 py-1 text-[11px] font-medium text-white">
          Join lesson
          <ArrowRight className="size-3" />
        </span>
      </div>
      <div className="rounded-lg border border-dashboard-outline bg-dashboard-surface p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-dashboard-muted">Step 2</span>
          <Pin n={2} />
        </div>
        <p className="mt-2 inline-flex items-center gap-1.5 font-medium text-dashboard-foreground">
          <Mic className="size-3.5 text-dashboard-primary" />
          Allow microphone
        </p>
        <span className="mt-2 inline-flex items-center gap-1 rounded-md border border-dashboard-success/40 bg-dashboard-success-tint px-2 py-0.5 text-[11px] font-medium text-dashboard-success">
          <Check className="size-3" />
          Allow
        </span>
      </div>
      <div className="rounded-lg border border-dashboard-outline bg-dashboard-surface p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-dashboard-muted">Step 3</span>
          <Pin n={3} />
        </div>
        <p className="mt-2 inline-flex items-center gap-1.5 font-medium text-dashboard-foreground">
          <VideoOff className="size-3.5 text-dashboard-muted" />
          Camera starts off
        </p>
        <p className="mt-1 text-[11px] text-dashboard-muted">Turn your camera on inside the room whenever you are ready.</p>
      </div>
    </div>
  )
}

export function HelpVisualFigure({ visual }: { visual: HelpVisual }) {
  return (
    <figure className="mt-5 rounded-xl border border-dashboard-outline bg-dashboard-surface p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-[0.12em] text-dashboard-muted">Visual walkthrough</span>
        <span className="text-xs text-dashboard-muted">{visual.title}</span>
      </div>
      {visual.kind === 'summary-complete-flow' ? <SummaryCompleteMock /> : null}
      {visual.kind === 'payout-flow' ? <PayoutFlowMock /> : null}
      {visual.kind === 'student-join-flow' ? <StudentJoinFlowMock /> : null}
      <ol className="mt-4 grid gap-2.5 sm:grid-cols-3">
        {visual.callouts.map((callout) => (
          <li key={callout.number} className="flex items-start gap-2.5 text-xs leading-5 text-dashboard-muted">
            <Pin n={callout.number} />
            <span className="min-w-0">
              <strong className="block font-medium text-dashboard-foreground">{callout.label}</strong>
              {callout.detail}
            </span>
          </li>
        ))}
      </ol>
      <figcaption className="mt-3 border-t border-dashboard-outline pt-3 text-xs leading-5 text-dashboard-muted">
        {visual.caption}
      </figcaption>
    </figure>
  )
}
