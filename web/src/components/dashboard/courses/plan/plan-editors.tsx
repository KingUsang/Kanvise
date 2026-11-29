'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { fieldControlClassName } from '@/components/ui/field'

/*
 * Editing in place on the Course plan tab (04 CRS-04): "+ Module", "+ Topic",
 * "+ Objective" open a one-line form where the row will go, and Rename opens
 * the same form on an existing row. Enter saves, Escape cancels. A touch
 * keyboard has no Escape, so every form also has a visible Cancel or Done.
 */

const message = (error: unknown) => (error instanceof Error && error.message ? error.message : "We couldn't save that. Try again.")

/** A one-line form that adds items one after another until Done. */
export function InlineAdd({ label, placeholder, hint, maxLength, autoFocus = true, showLabel = false, addLabel = 'Add', onAdd, onDone, disabledReason, className = '' }: {
  /** The input's name, for example "Topic name" or "Module 1 name". */
  label: string
  placeholder?: string
  hint?: string
  maxLength: number
  autoFocus?: boolean
  /** Show the label above the input (the first module); otherwise it is the accessible name only. */
  showLabel?: boolean
  addLabel?: string
  /** Adds one item. Throw to show the message. */
  onAdd: (value: string) => Promise<void>
  /** Escape, or the Done button. */
  onDone: () => void
  /** Why adding is off, as text (offline). */
  disabledReason?: string
  className?: string
}) {
  const [value, setValue] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (autoFocus) input.current?.focus()
  }, [autoFocus])

  async function submit(event: FormEvent) {
    event.preventDefault()
    const text = value.trim()
    if (!text || pending || disabledReason) return
    setPending(true)
    setError(null)
    try {
      await onAdd(text)
      setValue('')
      input.current?.focus()
    } catch (failure) {
      setError(message(failure))
    } finally {
      setPending(false)
    }
  }

  const id = `${label.replace(/\W+/g, '-').toLowerCase()}-input`
  return (
    <form onSubmit={(event) => void submit(event)} className={`space-y-1.5 ${className}`.trim()} aria-label={`Add ${label.toLowerCase().replace(/ name$/, '')}`}>
      {showLabel ? <label htmlFor={id} className="block text-sm font-semibold text-dashboard-foreground">{label}</label> : null}
      <div className="flex flex-wrap items-start gap-2">
        <input
          ref={input}
          id={id}
          value={value}
          maxLength={maxLength}
          placeholder={placeholder}
          aria-label={showLabel ? undefined : label}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              onDone()
            }
          }}
          className={`${fieldControlClassName} min-w-0 flex-1 basis-48`}
        />
        <Button type="submit" variant="primary" pending={pending} disabled={!value.trim()} disabledReason={disabledReason}>{addLabel}</Button>
        <Button variant="quiet" onClick={onDone}>Done</Button>
      </div>
      {error ? <p id={`${id}-error`} role="alert" className="text-xs text-dashboard-danger">{error}</p>
        : hint ? <p id={`${id}-hint`} className="text-dashboard-secondary text-dashboard-muted">{hint}</p> : null}
    </form>
  )
}

export type EditField = { key: string; label: string; value: string; maxLength: number; placeholder?: string }

/** Rename: one or two fields saved together. */
export function InlineEdit({ fields, onSave, onCancel, saveLabel = 'Save', disabledReason, allowEmpty = false }: {
  fields: EditField[]
  /** The first field may be left empty (the level can be cleared). */
  allowEmpty?: boolean
  onSave: (values: Record<string, string>) => Promise<void>
  onCancel: () => void
  saveLabel?: string
  disabledReason?: string
}) {
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((field) => [field.key, field.value])))
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const first = useRef<HTMLInputElement>(null)

  useEffect(() => {
    first.current?.focus()
    first.current?.select()
  }, [])

  // The first field is the name and cannot be empty; the description after it can.
  const missing = !allowEmpty && !values[fields[0].key].trim()
  const changed = fields.some((field) => values[field.key].trim() !== field.value.trim())

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (missing || pending || disabledReason) return
    if (!changed) {
      onCancel()
      return
    }
    setPending(true)
    setError(null)
    try {
      await onSave(Object.fromEntries(fields.map((field) => [field.key, values[field.key].trim()])))
    } catch (failure) {
      setError(message(failure))
      setPending(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-2" aria-label="Edit">
      {fields.map((field, index) => (
        <label key={field.key} className="block space-y-1">
          <span className="block text-sm font-semibold text-dashboard-foreground">{field.label}</span>
          <input
            ref={index === 0 ? first : undefined}
            value={values[field.key]}
            maxLength={field.maxLength}
            placeholder={field.placeholder}
            onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                onCancel()
              }
            }}
            className={fieldControlClassName}
          />
        </label>
      ))}
      {error ? <p role="alert" className="text-xs text-dashboard-danger">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" pending={pending} disabled={missing} disabledReason={disabledReason}>{saveLabel}</Button>
        <Button variant="quiet" onClick={onCancel} disabled={pending}>Cancel</Button>
      </div>
    </form>
  )
}
