'use client'

import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Card } from '@/components/ui/card'
import { AlertDialog } from '@/components/ui/dialog'
import { LinkButton } from '@/components/ui/button'
import { PageHeader } from '@/components/ui/page-header'
import { Sheet } from '@/components/ui/sheet'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { TabPanel, UnderlineTabs } from '@/components/ui/tabs'
import { ErrorState } from '@/components/dashboard/async-states'
import { useActiveAccountId } from '@/lib/account-preference'
import {
  closePaymentLink, fetchLegacyPayments, fetchPaymentLinks, fetchPaymentOrders, fetchPaymentsOverview, fetchPaymentTotals,
  paymentQueryKeys, paymentsPageKeys, whatsappShareUrl,
  type OrderFilter, type PaymentLink, type PaymentOrder, type PaymentPeriod,
} from '@/lib/payments-api'
import { toast } from '@/lib/toast'
import { PayoutAccountDialog } from './payout-account-dialog'
import { GetPaidIntro, LinksList, NewLinkMenu, OrdersList, OrdersToolbar, OrderStatus, PayoutStrip, Tiles, shortDate } from './payments-view'

const DESCRIPTION = 'See what you have been paid, where it goes, and your payment links.'

export default function PaymentsClient() {
  const accountId = useActiveAccountId()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<'payments' | 'links'>('payments')
  const [period, setPeriod] = useState<PaymentPeriod>('this_month')
  const [filter, setFilter] = useState<OrderFilter>('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [bankOpen, setBankOpen] = useState(false)
  const [detail, setDetail] = useState<PaymentOrder | null>(null)
  const [linkToClose, setLinkToClose] = useState<PaymentLink | null>(null)
  const [closingLink, setClosingLink] = useState(false)

  const overview = useQuery({ queryKey: paymentsPageKeys.overview(accountId), queryFn: fetchPaymentsOverview })
  const account = overview.data?.subaccount ?? null
  const ready = overview.isSuccess && account !== null

  const totals = useQuery({ queryKey: paymentsPageKeys.totals(accountId, period), queryFn: () => fetchPaymentTotals(period), enabled: ready })
  const orders = useQuery({
    queryKey: paymentsPageKeys.orders(accountId, filter, search, page),
    queryFn: () => fetchPaymentOrders({ filter, search, page }),
    enabled: ready,
    placeholderData: (previous) => previous,
  })
  const links = useQuery({ queryKey: paymentsPageKeys.links(accountId), queryFn: fetchPaymentLinks, enabled: ready })
  const legacy = useQuery({ queryKey: paymentsPageKeys.legacy(accountId), queryFn: fetchLegacyPayments, enabled: overview.isSuccess })

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['payments', accountId ?? null] })
    void queryClient.invalidateQueries({ queryKey: paymentQueryKeys.payout(accountId) })
  }

  const total = orders.data?.meta.total ?? 0
  const pageSize = orders.data?.meta.page_size ?? 25
  const pageCount = Math.max(1, Math.ceil(total / pageSize))

  const shareText = (link: PaymentLink) => `${link.title}: pay ${link.price.display} here ${link.url}`
  const tabs = useMemo(() => [
    { id: 'payments', label: 'Payments' },
    { id: 'links', label: 'Payment links' },
  ], [])

  async function copy(link: PaymentLink) {
    try {
      await navigator.clipboard.writeText(link.url)
      toast.success('Link copied.')
    } catch {
      toast.error("We couldn't copy the link. Open the page and copy it from the address bar.")
    }
  }

  async function closeLink(link: PaymentLink) {
    if (closingLink) return
    setClosingLink(true)
    try {
      await closePaymentLink(link.id)
      setLinkToClose(null)
      toast.success('Link closed.')
      refreshAll()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "We couldn't close the link. Try again.")
    } finally {
      setClosingLink(false)
    }
  }

  if (overview.isPending) {
    return (
      <div className="space-y-6">
        <PageHeader title="Payments" description={DESCRIPTION} />
        <SkeletonGroup label="Loading payments" className="space-y-6">
          <Skeleton className="h-16 rounded-dashboard-panel" />
          <Skeleton className="h-64 rounded-dashboard-panel" />
        </SkeletonGroup>
      </div>
    )
  }
  if (overview.isError) {
    return (
      <div className="space-y-6">
        <PageHeader title="Payments" description={DESCRIPTION} />
        <ErrorState message="We couldn't load your payments." onRetry={() => void overview.refetch()} />
      </div>
    )
  }

  const subscription = overview.data.subscription
  const legacyRows = legacy.data ?? []

  return (
    <div className="space-y-6">
      <PageHeader title="Payments" description={DESCRIPTION} primaryAction={ready ? <NewLinkMenu /> : undefined} />

      {!ready ? (
        <GetPaidIntro canEdit onAddBank={() => setBankOpen(true)} />
      ) : (
        <>
          <PayoutStrip account={account} onChange={() => setBankOpen(true)} />

          {totals.isError ? <ErrorState message="We couldn't load your totals." onRetry={() => void totals.refetch()} /> : totals.data ? (
            <Tiles
              totals={totals.data}
              period={period}
              onPeriod={setPeriod}
              onFilter={(next) => { setTab('payments'); setFilter(next); setPage(1) }}
              onLinks={() => setTab('links')}
            />
          ) : <Skeleton className="h-28 rounded-dashboard-panel" />}

          <div>
            <UnderlineTabs label="Payments sections" items={tabs} value={tab} onChange={(id) => setTab(id as 'payments' | 'links')} idPrefix="payments" />
            <TabPanel idPrefix="payments" id="payments" active={tab === 'payments'}>
              <div className="mt-4 space-y-4">
                <OrdersToolbar filter={filter} onFilter={(next) => { setFilter(next); setPage(1) }} search={search} onSearch={(value) => { setSearch(value); setPage(1) }} />
                {orders.isError ? <ErrorState message="We couldn't load your payments." onRetry={() => void orders.refetch()} /> : orders.data ? (
                  <>
                    <OrdersList
                      orders={orders.data.data}
                      onOpen={setDetail}
                      emptyText={filter === 'all' && !search ? 'No payments yet. When someone pays through one of your links, it shows here.' : 'No payments match.'}
                    />
                    {pageCount > 1 ? (
                      <nav aria-label="Pagination" className="flex items-center justify-between gap-3">
                        <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="min-h-11 rounded-dashboard-control border border-dashboard-outline px-4 text-sm disabled:opacity-60">Previous</button>
                        <span className="text-dashboard-small text-dashboard-muted">Page {page} of {pageCount}</span>
                        <button type="button" disabled={page >= pageCount} onClick={() => setPage(page + 1)} className="min-h-11 rounded-dashboard-control border border-dashboard-outline px-4 text-sm disabled:opacity-60">Next</button>
                      </nav>
                    ) : null}
                  </>
                ) : <Skeleton className="h-48 rounded-dashboard-panel" />}
              </div>
            </TabPanel>
            <TabPanel idPrefix="payments" id="links" active={tab === 'links'}>
              <div className="mt-4">
                {links.isError ? <ErrorState message="We couldn't load your payment links." onRetry={() => void links.refetch()} /> : links.data ? (
                  <LinksList
                    links={links.data}
                    onCopy={(link) => void copy(link)}
                    onEmail={(link) => { window.location.href = `mailto:${link.client_email ?? ''}?subject=${encodeURIComponent(link.title)}&body=${encodeURIComponent(shareText(link))}` }}
                    onClose={(link) => setLinkToClose(link)}
                    whatsappHref={(link) => whatsappShareUrl(shareText(link))}
                  />
                ) : <Skeleton className="h-48 rounded-dashboard-panel" />}
              </div>
            </TabPanel>
          </div>
        </>
      )}

      {legacyRows.length > 0 ? (
        <Card padding="none" className="overflow-hidden">
          <div className="border-b border-dashboard-outline px-5 py-4">
            <h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">Course checkouts</h2>
            <p className="mt-0.5 text-dashboard-small text-dashboard-muted">Payments from students who signed up and bought a published course.</p>
          </div>
          <ul className="divide-y divide-dashboard-outline">
            {legacyRows.map((payment) => (
              <li key={payment.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-medium text-dashboard-foreground">{`${payment.user_profiles?.first_name ?? ''} ${payment.user_profiles?.last_name ?? ''}`.trim() || 'Student'}</span>
                  <span className="block truncate text-dashboard-small text-dashboard-muted">{payment.courses?.name ?? payment.programmes?.name ?? 'Item no longer available'} · {shortDate(payment.paid_at ?? payment.created_at)}</span>
                </span>
                <span className="text-right tabular-nums">
                  <span className="block text-dashboard-muted">Student paid ₦{payment.amount?.toLocaleString()}</span>
                  <span className="block font-medium text-dashboard-foreground">You receive ₦{payment.centre_amount?.toLocaleString()}</span>
                  <span className="block text-dashboard-small text-dashboard-muted">less Paystack&apos;s charge</span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card className="space-y-3">
        <h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">Kanvise plan</h2>
        <dl className="divide-y divide-dashboard-outline text-sm">
          <div className="flex items-center justify-between py-2"><dt className="text-dashboard-muted">Amount paid</dt><dd className="text-dashboard-foreground">{subscription ? `₦${Number(subscription.amount).toLocaleString()}` : 'Not started'}</dd></div>
          <div className="flex items-center justify-between py-2"><dt className="text-dashboard-muted">Status</dt><dd className="capitalize text-dashboard-foreground">{subscription?.status || 'Inactive'}</dd></div>
          <div className="flex items-center justify-between py-2"><dt className="text-dashboard-muted">Plan ends</dt><dd className="text-dashboard-foreground">{subscription?.expires_at ? shortDate(subscription.expires_at) : 'Not available'}</dd></div>
        </dl>
      </Card>

      <Sheet open={detail !== null} onClose={() => setDetail(null)} title="Payment details" side="right">
        {detail ? (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-lg font-medium text-dashboard-foreground">{detail.price.display}</span>
              <OrderStatus order={detail} />
            </div>
            <dl className="divide-y divide-dashboard-outline">
              <Row label="Payer" value={`${detail.payer_name} · ${detail.payer_email}`} />
              {detail.student_name && detail.student_name !== detail.payer_name ? <Row label="Student" value={detail.student_name} /> : null}
              <Row label="For" value={detail.offer?.title ?? 'Item no longer available'} />
              <Row label="Created" value={shortDate(detail.created_at)} />
              <Row label="Paid" value={shortDate(detail.paid_at)} />
              <Row label="Received" value={detail.naira.display} />
              {detail.price.currency === 'NGN' ? null : <Row label="Exchange rate" value={`1 ${detail.price.currency} = ₦${detail.naira.rate.toLocaleString('en-NG', { maximumFractionDigits: 2 })}`} />}
              <Row label="Reference" value={<span className="break-all">{detail.reference}</span>} />
            </dl>
            {detail.status === 'no_seat' || detail.status === 'duplicate_payment' || detail.status === 'needs_review' ? (
              <p className="rounded-dashboard-control bg-dashboard-surface-subtle px-3 py-2 text-dashboard-muted">This payment needs a manual check or a refund. Refunds are made from your Paystack dashboard.</p>
            ) : null}
            {detail.lesson_id ? <LinkButton variant="outline" href={`/dashboard/lessons/${detail.lesson_id}`}>Open lesson</LinkButton> : null}
          </div>
        ) : null}
      </Sheet>

      <PayoutAccountDialog open={bankOpen} onClose={() => setBankOpen(false)} existing={account} onSaved={refreshAll} />

      <AlertDialog
        open={linkToClose !== null}
        title="Close this payment link?"
        description={linkToClose ? `People with "${linkToClose.title}" will no longer be able to pay through it.` : ''}
        confirmLabel="Close link"
        tone="danger"
        pending={closingLink}
        onConfirm={() => { if (linkToClose) void closeLink(linkToClose) }}
        onCancel={() => setLinkToClose(null)}
      />
    </div>
  )
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <dt className="shrink-0 text-dashboard-muted">{label}</dt>
      <dd className="min-w-0 text-right text-dashboard-foreground">{value}</dd>
    </div>
  )
}
