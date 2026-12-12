import type { ReactNode } from 'react'
import Link from 'next/link'
import { Landmark, Link2, Search, Share2, Wallet } from 'lucide-react'
import { Badge, type BadgeTone } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { fieldControlClassName } from '@/components/ui/field'
import { Menu } from '@/components/ui/menu'
import { maskedAccount, type OrderFilter, type PaymentLink, type PaymentOrder, type PaymentPeriod, type PaymentTotals, type PayoutAccount } from '@/lib/payments-api'

/*
 * Presentational pieces of the Payments page (22 payments and booking, PAY-01
 * to PAY-04). The client component owns the data; nothing here fetches.
 */

export const ORDER_FILTERS: Array<{ id: OrderFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'paid', label: 'Paid' },
  { id: 'pending', label: 'Pending' },
  { id: 'failed', label: 'Failed' },
  { id: 'needs_time', label: 'Needs a time' },
  { id: 'refund_needed', label: 'Refund needed' },
]

export const PERIODS: Array<{ id: PaymentPeriod; label: string }> = [
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
  { id: 'all', label: 'All time' },
]

const ORDER_STATUS: Record<PaymentOrder['status'], { label: string; tone: BadgeTone }> = {
  successful: { label: 'Paid', tone: 'success' },
  pending: { label: 'Pending', tone: 'warning' },
  failed: { label: 'Failed', tone: 'danger' },
  expired: { label: 'Expired', tone: 'neutral' },
  no_seat: { label: 'Refund needed', tone: 'danger' },
  duplicate_payment: { label: 'Refund needed', tone: 'danger' },
  needs_review: { label: 'Needs review', tone: 'warning' },
}

export function OrderStatus({ order }: { order: Pick<PaymentOrder, 'status' | 'booking_status'> }) {
  const found = ORDER_STATUS[order.status]
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge tone={found.tone}>{found.label}</Badge>
      {order.status === 'successful' && order.booking_status === 'awaiting' ? <Badge tone="info">Needs a time</Badge> : null}
    </span>
  )
}

const LINK_STATUS: Record<PaymentLink['status'], { label: string; tone: BadgeTone }> = {
  active: { label: 'Active', tone: 'success' },
  full: { label: 'Full', tone: 'warning' },
  closed: { label: 'Closed', tone: 'neutral' },
  revoked: { label: 'Closed', tone: 'neutral' },
  ended: { label: 'Ended', tone: 'neutral' },
  unavailable: { label: 'Unavailable', tone: 'neutral' },
  paused: { label: 'Paused', tone: 'warning' },
}

export function LinkStatus({ status }: { status: PaymentLink['status'] }) {
  const found = LINK_STATUS[status]
  return <Badge tone={found.tone}>{found.label}</Badge>
}

export const shortDate = (value: string | null) => value
  ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value))
  : '—'

/** State A: nothing can be paid until a bank account exists. */
export function GetPaidIntro({ canEdit, onAddBank }: { canEdit: boolean; onAddBank: () => void }) {
  const steps = [
    { icon: Landmark, title: 'Add your bank account', body: 'Your payments are sent here.' },
    { icon: Link2, title: 'Create a paid lesson or course', body: 'Set a price in naira, dollars, pounds or euros.' },
    { icon: Share2, title: 'Share the link', body: 'Copy it, or send it by email or WhatsApp.' },
  ]
  return (
    <Card className="space-y-6">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-dashboard-control bg-dashboard-surface-subtle text-dashboard-muted"><Wallet className="size-5" /></span>
        <div>
          <h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">Get paid through Kanvise</h2>
          <p className="mt-1 text-dashboard-small text-dashboard-muted">Students and parents pay by card from anywhere. The money goes to your bank.</p>
        </div>
      </div>
      <ol className="grid gap-3 md:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title} className={`flex gap-3 rounded-dashboard-control border px-4 py-3 ${index === 0 ? 'border-dashboard-outline-strong' : 'border-dashboard-outline'}`}>
            <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-dashboard-surface-subtle text-dashboard-small font-medium text-dashboard-foreground">{index + 1}</span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-dashboard-foreground">{step.title}</span>
              <span className="mt-0.5 block text-dashboard-small text-dashboard-muted">{step.body}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-4">
        {canEdit ? <Button onClick={onAddBank}>Add bank account</Button> : <p className="text-dashboard-small text-dashboard-muted">Ask an admin to add the bank account.</p>}
        <Link
          href="/help/currencies-fees-and-tracking?from=payments"
          className="inline-flex min-h-11 items-center text-dashboard-small font-medium text-dashboard-primary underline-offset-2 hover:underline"
        >
          How payments and fees work
        </Link>
      </div>
    </Card>
  )
}

export function PayoutStrip({ account, onChange }: { account: PayoutAccount; onChange: () => void }) {
  return (
    <Card padding="compact" className="flex flex-wrap items-center justify-between gap-3">
      <span className="flex min-w-0 items-center gap-3">
        <Landmark aria-hidden="true" className="size-5 shrink-0 text-dashboard-muted" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-dashboard-foreground">{account.business_name}</span>
          <span className="block text-dashboard-small text-dashboard-muted">Payments go to ••••{account.account_number.slice(-4)}</span>
        </span>
        <Badge tone="success">Verified</Badge>
      </span>
      <Button variant="outline" onClick={onChange}>Change<span className="sr-only"> bank account {maskedAccount(account.account_number)}</span></Button>
    </Card>
  )
}

export function Tile({ label, value, hint, onClick }: { label: string; value: ReactNode; hint?: ReactNode; onClick?: () => void }) {
  const body = (
    <>
      <span className="block text-dashboard-small text-dashboard-muted">{label}</span>
      <span className="mt-1 block text-2xl font-medium tracking-[-0.02em] text-dashboard-foreground tabular-nums">{value}</span>
      {hint ? <span className="mt-0.5 block text-dashboard-small text-dashboard-muted">{hint}</span> : null}
    </>
  )
  return onClick
    ? <button type="button" onClick={onClick} className="min-h-11 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-4 text-left hover:bg-dashboard-surface-subtle focus-visible:outline-2 focus-visible:outline-dashboard-focus">{body}</button>
    : <div className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-4">{body}</div>
}

export function Tiles({ totals, period, onPeriod, onFilter, onLinks }: {
  totals: PaymentTotals
  period: PaymentPeriod
  onPeriod: (period: PaymentPeriod) => void
  onFilter: (filter: OrderFilter) => void
  onLinks: () => void
}) {
  return (
    <section aria-label="Totals" className="space-y-3">
      <div role="group" aria-label="Period" className="flex flex-wrap gap-1">
        {PERIODS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={period === item.id}
            onClick={() => onPeriod(item.id)}
            className={`min-h-11 rounded-full px-4 text-dashboard-small font-medium focus-visible:outline-2 focus-visible:outline-dashboard-focus ${period === item.id ? 'bg-dashboard-surface-hover text-dashboard-foreground' : 'text-dashboard-muted hover:bg-dashboard-surface-subtle'}`}
          >{item.label}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Collected" value={totals.collected.display} hint={totals.collected.also ? `≈ ${totals.collected.also}` : `${totals.collected.count} ${totals.collected.count === 1 ? 'payment' : 'payments'}`} />
        <Tile label="Waiting to be paid" value={totals.open_links} hint="Open links" onClick={onLinks} />
        <Tile label="Needs a time" value={totals.needs_time} hint="Paid, no time yet" onClick={() => onFilter('needs_time')} />
        <Tile label="Failed attempts" value={totals.failed_recent} hint="Last 30 days" onClick={() => onFilter('failed')} />
      </div>
    </section>
  )
}

export function OrdersToolbar({ filter, onFilter, search, onSearch }: { filter: OrderFilter; onFilter: (filter: OrderFilter) => void; search: string; onSearch: (value: string) => void }) {
  return (
    <div className="space-y-3">
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dashboard-muted" />
        <input type="search" aria-label="Search payments by payer name or email" placeholder="Search by name or email" value={search} onChange={(event) => onSearch(event.target.value)} className={`${fieldControlClassName} pl-9`} />
      </div>
      <div role="group" aria-label="Filter payments" className="flex gap-1 overflow-x-auto no-scrollbar">
        {ORDER_FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={filter === item.id}
            onClick={() => onFilter(item.id)}
            className={`min-h-11 shrink-0 rounded-full border px-4 text-dashboard-small font-medium focus-visible:outline-2 focus-visible:outline-dashboard-focus ${filter === item.id ? 'border-dashboard-outline-strong bg-dashboard-surface-hover text-dashboard-foreground' : 'border-dashboard-outline text-dashboard-muted hover:bg-dashboard-surface-subtle'}`}
          >{item.label}</button>
        ))}
      </div>
    </div>
  )
}

export function OrdersList({ orders, onOpen, emptyText }: { orders: PaymentOrder[]; onOpen: (order: PaymentOrder) => void; emptyText: string }) {
  if (orders.length === 0) return <p className="rounded-dashboard-panel border border-dashboard-outline px-5 py-8 text-center text-sm text-dashboard-muted">{emptyText}</p>
  return (
    <>
      <ul aria-label="Payments" className="space-y-2 md:hidden">
        {orders.map((order) => (
          <li key={order.id}>
            <button type="button" onClick={() => onOpen(order)} className="w-full rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-4 text-left focus-visible:outline-2 focus-visible:outline-dashboard-focus">
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-dashboard-foreground">{order.payer_name}</span>
                  <span className="mt-0.5 block truncate text-dashboard-small text-dashboard-muted">{order.offer?.title ?? 'Item no longer available'} · {shortDate(order.paid_at ?? order.created_at)}</span>
                </span>
                <OrderStatus order={order} />
              </span>
              <span className="mt-2 flex items-end justify-between text-dashboard-small">
                <span className="font-medium text-dashboard-foreground">{order.price.display}</span>
                <span className="text-dashboard-muted">{order.price.currency === 'NGN' ? '' : `${order.naira.display} received`}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface md:block">
        <table className="w-full border-collapse text-left text-dashboard-small">
          <caption className="sr-only">Payments</caption>
          <thead className="border-b border-dashboard-outline bg-dashboard-surface-subtle text-dashboard-muted">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Date</th>
              <th scope="col" className="px-4 py-3 font-medium">Payer</th>
              <th scope="col" className="px-4 py-3 font-medium">For</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Amount</th>
              <th scope="col" className="px-4 py-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <tr key={order.id} className="border-b border-dashboard-outline last:border-b-0 hover:bg-dashboard-surface-subtle">
                <td className="px-4 py-3 text-dashboard-muted">{shortDate(order.paid_at ?? order.created_at)}</td>
                <td className="px-4 py-3">
                  <button type="button" onClick={() => onOpen(order)} className="text-left font-medium text-dashboard-foreground underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus">{order.payer_name}</button>
                  {order.student_name && order.student_name !== order.payer_name ? <span className="block text-dashboard-muted">for {order.student_name}</span> : null}
                </td>
                <td className="px-4 py-3 text-dashboard-muted">{order.offer?.title ?? 'Item no longer available'}</td>
                <td className="px-4 py-3 text-right tabular-nums">
                  <span className="block font-medium text-dashboard-foreground">{order.price.display}</span>
                  {order.price.currency === 'NGN' ? null : <span className="block text-dashboard-muted">{order.naira.display} received</span>}
                </td>
                <td className="px-4 py-3"><OrderStatus order={order} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

export function LinksList({ links, onCopy, onEmail, onClose, whatsappHref }: {
  links: PaymentLink[]
  onCopy: (link: PaymentLink) => void
  onEmail: (link: PaymentLink) => void
  onClose: (link: PaymentLink) => void
  whatsappHref: (link: PaymentLink) => string
}) {
  if (links.length === 0) return <p className="rounded-dashboard-panel border border-dashboard-outline px-5 py-8 text-center text-sm text-dashboard-muted">No payment links yet. Create a paid lesson or course to get one.</p>
  const menu = (link: PaymentLink) => (
    <Menu
      label={`Actions for ${link.title}`}
      trigger={<span aria-hidden="true">⋯</span>}
      items={[
        { label: 'Copy link', onSelect: () => onCopy(link) },
        { label: 'Send by email', onSelect: () => onEmail(link) },
        { label: 'Share on WhatsApp', href: whatsappHref(link), external: true },
        { label: 'Preview', href: link.url, external: true },
        { type: 'separator' },
        { label: 'Close link', tone: 'danger', disabled: link.status !== 'active', onSelect: () => onClose(link) },
      ]}
    />
  )
  const seats = (link: PaymentLink) => link.seats_left == null ? '—' : `${link.seats_left} left`
  return (
    <>
      <ul aria-label="Payment links" className="space-y-2 md:hidden">
        {links.map((link) => (
          <li key={link.id} className="flex items-start justify-between gap-2 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-4">
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-dashboard-foreground">{link.title}</span>
              <span className="mt-0.5 block text-dashboard-small text-dashboard-muted">{link.price.display} · {link.paid_count} paid</span>
              <span className="mt-2 block"><LinkStatus status={link.status} /></span>
            </span>
            {menu(link)}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-visible rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface md:block">
        <table className="w-full border-collapse text-left text-dashboard-small">
          <caption className="sr-only">Payment links</caption>
          <thead className="border-b border-dashboard-outline bg-dashboard-surface-subtle text-dashboard-muted">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Title</th>
              <th scope="col" className="px-4 py-3 font-medium">Type</th>
              <th scope="col" className="px-4 py-3 font-medium">Price</th>
              <th scope="col" className="px-4 py-3 font-medium">Seats</th>
              <th scope="col" className="px-4 py-3 font-medium">Paid</th>
              <th scope="col" className="px-4 py-3 font-medium">Status</th>
              <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {links.map((link) => (
              <tr key={link.id} className="border-b border-dashboard-outline last:border-b-0">
                <td className="px-4 py-3 font-medium text-dashboard-foreground">{link.title}</td>
                <td className="px-4 py-3 text-dashboard-muted">{link.target === 'course' ? 'Course' : 'One lesson'}</td>
                <td className="px-4 py-3 tabular-nums">{link.price.display}</td>
                <td className="px-4 py-3 text-dashboard-muted">{link.target === 'course' ? seats(link) : '—'}</td>
                <td className="px-4 py-3 tabular-nums">{link.paid_count}</td>
                <td className="px-4 py-3"><LinkStatus status={link.status} /></td>
                <td className="px-4 py-3 text-right">{menu(link)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

export function NewLinkMenu() {
  return (
    <Menu
      label="New payment link"
      iconOnly={false}
      triggerVariant="primary"
      trigger="New payment link"
      items={[
        { label: 'One lesson', href: '/dashboard/lessons?new=1' },
        { label: 'Course', href: '/dashboard/courses?new=1' },
      ]}
    />
  )
}

