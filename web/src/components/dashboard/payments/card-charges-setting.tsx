'use client'

import { Card } from '@/components/ui/card'

export type ChargePayer = 'student' | 'tutor'

const OPTIONS: Array<{ value: ChargePayer; title: string; detail: string }> = [
  { value: 'student', title: 'Students pay it', detail: 'It is added to your price.' },
  { value: 'tutor', title: 'I pay it', detail: 'It comes out of what you receive.' },
]

/** The two answers to "who pays Paystack's fee?". `name` keeps two groups on one page apart. */
export function ChargeOptions({ name, value, onChange }: { name: string; value: ChargePayer; onChange: (value: ChargePayer) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {OPTIONS.map((option) => (
        <label key={option.value} className={`dashboard-press flex cursor-pointer gap-3 rounded-dashboard-panel border p-4 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-dashboard-focus ${value === option.value ? 'border-dashboard-primary bg-dashboard-entity-lesson-tint' : 'border-dashboard-outline hover:border-dashboard-primary'}`}>
          <input type="radio" name={name} className="mt-0.5 size-4 shrink-0 accent-dashboard-primary" checked={value === option.value} onChange={() => onChange(option.value)} />
          <span>
            <span className="block text-sm font-medium text-dashboard-foreground">{option.title}</span>
            <span className="block text-dashboard-small text-dashboard-muted">{option.detail}</span>
          </span>
        </label>
      ))}
    </div>
  )
}

/** The saved choice, on the Payments page. Students pay unless the account says otherwise. */
export function CardChargesSetting({ value, onChange }: { value: ChargePayer; onChange: (value: ChargePayer) => void }) {
  return (
    <Card>
      <fieldset className="space-y-3">
        <legend className="text-dashboard-section-title font-medium text-dashboard-foreground">Paystack fee</legend>
        <p className="text-dashboard-small text-dashboard-muted">Who pays it when someone pays you?</p>
        <ChargeOptions name="card-charges" value={value} onChange={onChange} />
      </fieldset>
    </Card>
  )
}
