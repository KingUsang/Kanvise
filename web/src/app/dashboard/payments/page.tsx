"use client";

import { useEffect, useState } from "react";
import { Landmark, Pencil } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { accountContextHeaders } from "@/lib/account-preference";
import { accountScopedFetch } from "@/lib/authenticated-fetch";
import EditPayoutModal from "@/components/dashboard/payments/edit-payout-modal";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import { ErrorState } from "@/components/dashboard/async-states";

export default function PaymentsPage() {
  const [payments, setPayments] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState<string>("");
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  const fetchData = async () => {
    try {
      setLoading(true);
      const supabase = createClient();
      const { data: session } = await supabase.auth.getSession();
      const sessionToken = session?.session?.access_token;
      if (!sessionToken) throw new Error("No active session");
      setToken(sessionToken);

        const apiUrl = process.env.NEXT_PUBLIC_API_URL;
        
        // Fetch summary
      const summaryRes = await accountScopedFetch(`${apiUrl}/payments/summary`, {
        headers: { ...accountContextHeaders(), Authorization: `Bearer ${sessionToken}` }
      });
        
        if (!summaryRes.ok) {
          const errText = await summaryRes.text();
          throw new Error(`Summary API Error (${summaryRes.status}): ${errText}`);
        }
        const summaryData = await summaryRes.json();
        
        // Fetch payments
      const paymentsRes = await accountScopedFetch(`${apiUrl}/payments`, {
        headers: { ...accountContextHeaders(), Authorization: `Bearer ${sessionToken}` }
      });
        
        if (!paymentsRes.ok) {
          const errText = await paymentsRes.text();
          throw new Error(`Payments API Error (${paymentsRes.status}): ${errText}`);
        }
        const paymentsData = await paymentsRes.json();

        setSummary(summaryData.data);
        setPayments(paymentsData.data);
      } catch (err: any) {
        console.error('Failed to load financials', err);
        setError('We could not load your financial information. Please try again.');
      } finally {
        setLoading(false);
      }
    };

  useEffect(() => {
    fetchData();
  }, []);

  const resolveItemName = (payment: any) => {
    // Sub-programmes are kept in the data but not shown in the UI (DEV-SUB-006).
    if (payment.courses?.name) return payment.courses.name;
    if (payment.programmes?.name) return payment.programmes.name;
    if (payment.sub_programmes) return "Class";
    return "Item no longer available";
  };

  const getStatusBadge = (status: string) => {
    switch (status?.toLowerCase()) {
      case "successful":
        return <StatusChip status="complete" label="Paid" />;
      default:
        return null;
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Payments" description="See student payments, where your money will be sent, and your Kanvise plan." />
        <SkeletonGroup label="Loading payments" className="space-y-6">
          <div className="grid gap-6 xl:grid-cols-3">
            <Skeleton className="h-48 rounded-dashboard-panel xl:col-span-2" />
            <Skeleton className="h-48 rounded-dashboard-panel" />
          </div>
          <Skeleton className="h-64 rounded-dashboard-panel" />
        </SkeletonGroup>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <PageHeader title="Payments" description="See student payments, where your money will be sent, and your Kanvise plan." />
        <ErrorState message="We couldn't load your payments." onRetry={() => { setError(null); void fetchData(); }} />
      </div>
    );
  }

  const { subaccount, subscription } = summary || {};
  const paidOn = (payment: any) => new Date(payment.paid_at || payment.created_at).toLocaleDateString();
  const studentName = (payment: any) => `${payment.user_profiles?.first_name ?? ""} ${payment.user_profiles?.last_name ?? ""}`.trim();

  return (
    <div className="space-y-6">
      <PageHeader title="Payments" description="See student payments, where your money will be sent, and your Kanvise plan." />

      <div className="grid gap-6 xl:grid-cols-3">
        {/* Where payouts go */}
        <Card className="space-y-4 xl:col-span-2">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">Bank account for payouts</h2>
              <p className="mt-0.5 text-dashboard-small text-dashboard-muted">Where student payments are sent.</p>
            </div>
            <StatusChip status={subaccount ? "complete" : "planned"} label={subaccount ? "Set up" : "Not set up"} />
          </div>
          {subaccount ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-dashboard-control border border-dashboard-outline px-4 py-3">
              <span className="flex min-w-0 items-center gap-3">
                <Landmark aria-hidden="true" className="size-5 shrink-0 text-dashboard-muted" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-dashboard-foreground">{subaccount.business_name}</span>
                  <span className="block text-dashboard-small text-dashboard-muted">{subaccount.account_number}</span>
                </span>
              </span>
              <Button variant="outline" icon={<Pencil aria-hidden="true" className="size-4" />} onClick={() => setIsEditModalOpen(true)}>Change bank details</Button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-dashboard-foreground">Student payments can&apos;t be sent to you until you add a Nigerian bank account.</p>
              <Button onClick={() => setIsEditModalOpen(true)}>Add bank details</Button>
            </div>
          )}
        </Card>

        {/* Kanvise plan */}
        <Card className="space-y-4">
          <h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">Kanvise plan</h2>
          <div>
            <p className="text-dashboard-small text-dashboard-muted">Amount paid</p>
            <p className="text-3xl font-medium tracking-[-0.02em] text-dashboard-foreground">
              {subscription ? `₦${Number(subscription.amount).toLocaleString()}` : "Not started"}
            </p>
          </div>
          <dl className="divide-y divide-dashboard-outline text-sm">
            <div className="flex items-center justify-between py-2">
              <dt className="text-dashboard-muted">Status</dt>
              <dd className="capitalize text-dashboard-foreground">{subscription?.status || "Inactive"}</dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-dashboard-muted">Plan ends</dt>
              <dd className="text-dashboard-foreground">{subscription?.expires_at ? new Date(subscription.expires_at).toLocaleDateString() : "Not available"}</dd>
            </div>
          </dl>
        </Card>
      </div>

      {/* Payments received */}
      <Card padding="none" className="overflow-hidden">
        <div className="border-b border-dashboard-outline px-5 py-4 sm:px-6">
          <h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">Payments received</h2>
          <p className="mt-0.5 text-dashboard-small text-dashboard-muted">Successful student payments to your account.</p>
        </div>
        {payments.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-dashboard-muted sm:px-6">No student payments yet.</p>
        ) : (
          <>
            <ul className="divide-y divide-dashboard-outline sm:hidden">
              {payments.map((payment) => (
                <li key={payment.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-dashboard-foreground">{studentName(payment)}</p>
                      <p className="mt-0.5 truncate text-dashboard-small text-dashboard-muted">{resolveItemName(payment)} · {paidOn(payment)}</p>
                    </div>
                    {getStatusBadge(payment.status)}
                  </div>
                  <div className="mt-2 flex items-end justify-between text-dashboard-small">
                    <span className="text-dashboard-muted">Student paid ₦{payment.amount?.toLocaleString()}</span>
                    <span className="font-medium text-dashboard-foreground">You receive ₦{payment.centre_amount?.toLocaleString()}</span>
                  </div>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <thead className="bg-dashboard-surface-subtle text-dashboard-small text-dashboard-muted">
                  <tr className="h-11">
                    <th className="px-4 font-medium sm:px-6">Date</th>
                    <th className="px-4 font-medium">Student</th>
                    <th className="px-4 font-medium">Item</th>
                    <th className="px-4 text-right font-medium">Student paid</th>
                    <th className="px-4 text-right font-medium">You receive</th>
                    <th className="px-4 font-medium sm:pr-6">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-dashboard-outline">
                  {payments.map((payment) => (
                    <tr key={payment.id} className="h-14 hover:bg-dashboard-surface-hover">
                      <td className="px-4 text-dashboard-muted sm:px-6">{paidOn(payment)}</td>
                      <td className="px-4 font-medium text-dashboard-foreground">{studentName(payment)}</td>
                      <td className="px-4 text-dashboard-muted">{resolveItemName(payment)}</td>
                      <td className="px-4 text-right tabular-nums text-dashboard-foreground">₦{payment.amount?.toLocaleString()}</td>
                      <td className="px-4 text-right font-medium tabular-nums text-dashboard-foreground">₦{payment.centre_amount?.toLocaleString()}</td>
                      <td className="px-4 sm:pr-6">{getStatusBadge(payment.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      {/* Edit Payout Modal */}
      <EditPayoutModal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        onSuccess={fetchData}
        token={token}
      />
    </div>
  );
}
