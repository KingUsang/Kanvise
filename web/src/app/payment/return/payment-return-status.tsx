"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getApiUrl } from '@/config/api'
import { authenticatedFetch } from '@/lib/authenticated-fetch'
import { loginHref } from '@/lib/auth-continuation'
import { ArrowRight } from 'lucide-react'

type PaymentState = "loading" | "pending" | "success" | "failed" | "error";

export default function PaymentReturnStatus({ reference }: { reference: string }) {
  const [state, setState] = useState<PaymentState>(reference ? "loading" : "error");
  const [message, setMessage] = useState(reference ? "Confirming your payment…" : "This payment reference is missing.");
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (!reference) return;
    let cancelled = false;
    let attempts = 0;
    let recoveryAttempted = false;
    let timerId: number | null = null;
    const supabase = createClient();

    setState("loading");
    setMessage("Confirming your payment…");
    setNeedsSignIn(false);

    const check = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        if (!cancelled) {
          setNeedsSignIn(true);
          setState("error");
          setMessage("Sign in to check this payment.");
        }
        return;
      }

      try {
        const apiUrl = getApiUrl()
        const response = await authenticatedFetch(supabase, `${apiUrl}/payments/status/${encodeURIComponent(reference)}`, session.access_token, {
          cache: "no-store",
        });
        let body = await response.json().catch(() => null);
        if (!response.ok || !body?.data) throw new Error(body?.error || "Could not check payment status");
        if (cancelled) return;

        if (body.data.status === "pending" && !recoveryAttempted) {
          recoveryAttempted = true;
          const confirmationPath = `/payments/status/${encodeURIComponent(reference)}/confirm`
          const fallback = await authenticatedFetch(supabase, `${apiUrl}${confirmationPath}`, session.access_token, {
            method: "POST", cache: "no-store",
          });
          if (fallback.ok) {
            const fallbackBody = await fallback.json().catch(() => null);
            if (fallbackBody?.data) body = fallbackBody;
          }
        }

        if (body.data.status === "successful" || body.data.status === "paid") {
          // A first centre enrolment updates the school_id JWT claim server-side;
          // refresh so the dashboard renders the centre view immediately.
          await supabase.auth.refreshSession().catch(() => undefined);
          if (cancelled) return;
          setState("success");
          setMessage('Payment confirmed. Your class access is ready.');
          return;
        }
        if (body.data.status === "failed") {
          setState("failed");
          setMessage("This payment was not completed. You can safely try again.");
          return;
        }

        attempts += 1;
        setState("pending");
        setMessage(attempts >= 20
          ? "Paystack is taking longer than usual. We’ll keep checking automatically—do not pay again."
          : "Payment received. We’re waiting for Paystack’s confirmation…");
        // Keep the student on the result page until the verified webhook has
        // updated the payment. The old 60-second cap left a stale “Checking”
        // screen even after the receipt and enrolment had completed.
        timerId = window.setTimeout(check, attempts >= 20 ? 10_000 : 3_000);
      } catch (error) {
        if (!cancelled) {
          setState("error");
          setMessage(error instanceof Error ? error.message : "Could not check payment status");
        }
      }
    };

    void check();
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [reference, retryTick]);

  const signInUrl = loginHref({
    redirect: reference ? `/payment/return?reference=${encodeURIComponent(reference)}` : '/payment/return',
  });

  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-4 py-6 text-[#1b1c1c] sm:bg-[#f7f7f9] sm:px-8 sm:py-8">
      <section className="w-full max-w-[500px] rounded-[20px] border border-[#e1e0e6] bg-white px-5 py-8 text-center sm:rounded-[24px] sm:px-10 sm:py-11 lg:px-12">
        <Link href="/" aria-label="Kanvise home" className="mx-auto mb-9 flex w-fit items-center justify-center"><img src="/brand/kanvise-symbol-indigo.svg" alt="" className="h-11 w-auto object-contain" /></Link>
        <h1 className="text-[1.75rem] font-medium tracking-[-.03em] text-[#211969]">
          {state === "success" ? 'You’re enrolled' : state === "failed" ? "Payment incomplete" : state === "error" ? (needsSignIn ? "Sign in required" : "Could not check payment") : "Checking payment"}
        </h1>
        <p role={state === "error" || state === "failed" ? "alert" : "status"} className="mt-3 text-sm leading-6 text-[#625e6e]">{message}</p>
        {reference && <p className="mt-5 break-all text-xs text-[#8b8794]">Reference: {reference}</p>}
        {state === 'success' ? (
          <Link href="/dashboard/student" className="mt-7 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#2e2877] px-6 text-sm font-medium text-white hover:bg-[#241f60]">Open my learning<ArrowRight size={16}/></Link>
        ) : state === 'failed' || state === 'error' ? (
          <div className="mt-7 space-y-3">
            {state === 'error' && !needsSignIn && reference ? (
              <button type="button" onClick={() => setRetryTick((t) => t + 1)} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#2e2877] px-6 text-sm font-medium text-white hover:bg-[#241f60]">
                Try again
              </button>
            ) : null}
            <Link href={needsSignIn ? signInUrl : '/dashboard/student'} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#d7d5df] px-6 text-sm font-medium text-[#2e2877]">
              {needsSignIn ? 'Sign in' : 'Go to my learning'}<ArrowRight size={16}/>
            </Link>
          </div>
        ) : null}
      </section>
    </main>
  );
}
