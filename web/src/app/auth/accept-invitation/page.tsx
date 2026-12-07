"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Eye, EyeOff, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { meetsPasswordPolicy, passwordChecks } from "@/lib/password-policy";
import { AuthAlert, authInputClass, authPrimaryButtonClass } from '@/components/auth/auth-ui'
import { passwordUpdateErrorMessage } from '@/lib/auth-error-message'
import { splitFullName } from '@/lib/student-invitation'

export default function AcceptInvitationPage() {
  const supabase = useMemo(() => createClient(), []);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [fullName, setFullName] = useState('');
  const [checking, setChecking] = useState(true);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [nameTouched, setNameTouched] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invitation, setInvitation] = useState({ firstName: "", lastName: "", schoolName: "", programmeName: "" });

  useEffect(() => {
    let mounted = true;
    supabase.auth.getUser().then((result: Awaited<ReturnType<typeof supabase.auth.getUser>>) => {
      const user = result.data.user
      if (!mounted) return;
      if (!user) {
        setError("Your sign-in didn't finish. Open the invitation again to continue.");
      } else {
        const metadata = user.user_metadata || {};
        setInvitation({
          firstName: String(metadata.first_name || ""),
          lastName: String(metadata.last_name || ""),
          schoolName: String(metadata.school_name || ""),
          programmeName: String(metadata.programme_name || ""),
        });
        setFullName(`${String(metadata.first_name || '')} ${String(metadata.last_name || '')}`.trim())
        setReady(true);
      }
      setChecking(false);
    }).catch(() => {
      if (!mounted) return;
      setError("We couldn't check your sign-in right now. Open the invitation again to continue.");
      setChecking(false);
    });
    return () => { mounted = false; };
  }, [supabase]);

  const checks = passwordChecks(password);
  const { firstName: parsedFirstName, lastName: parsedLastName } = splitFullName(fullName);
  const nameInvalid = !parsedFirstName || !parsedLastName;
  const passwordInvalid = !meetsPasswordPolicy(password);
  const confirmationInvalid = password !== confirmation;
  const valid = !nameInvalid && !passwordInvalid && !confirmationInvalid;
  const showNameError = nameInvalid && (submitted || nameTouched);
  const showPasswordError = passwordInvalid && submitted;
  const showConfirmError = confirmationInvalid && (submitted || confirmation.length > 0);

  async function acceptInvitation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (!ready || !valid) return;
    setSaving(true);
    setError(null);
    try {
      const firstName = parsedFirstName;
      const lastName = parsedLastName;
      const { error: passwordError } = await supabase.auth.updateUser({
        password,
        data: { first_name: firstName, last_name: lastName },
      });
      if (passwordError) {
        setError(passwordUpdateErrorMessage(passwordError));
        setSaving(false);
        return;
      }
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('session_unavailable');
      const apiUrl = process.env.NEXT_PUBLIC_API_URL;
      if (!apiUrl) throw new Error('activation_unavailable');
      const response = await fetch(`${apiUrl}/auth/profile/activate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ first_name: firstName, last_name: lastName }),
      });
      if (!response.ok) throw new Error('activation_failed');
      setSuccess(true);
      window.setTimeout(() => window.location.assign("/dashboard/student"), 1800);
    } catch {
      setError("We couldn't finish accepting this invitation right now. Try again.");
      setSaving(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-4 py-6 text-[#1b1c1c] sm:bg-[#f7f7f9] sm:px-8 sm:py-8">
      <section className="w-full max-w-[500px] rounded-[20px] border border-[#e1e0e6] bg-white px-5 py-8 sm:rounded-[24px] sm:px-10 sm:py-11 lg:px-12">
        <Link href="/" aria-label="Kanvise home" className="mx-auto mb-9 flex w-fit items-center justify-center"><img src="/brand/kanvise-symbol-indigo.svg" alt="" className="h-11 w-auto object-contain" /></Link>
        {checking ? (
          <div className="flex items-center justify-center gap-3 py-16 text-[#6a6874]"><Loader2 className="animate-spin" size={20} /> Checking your invitation…</div>
        ) : success ? (
          <div className="py-10 text-center">
            <h1 className="text-[1.75rem] font-medium tracking-[-.03em] text-[#211969]">Your account is ready</h1>
            <p className="mt-3 text-sm leading-6 text-[#6a6874]">Taking you to your learning dashboard now.</p>
          </div>
        ) : !ready ? (
          <div className="py-8 text-center">
            <h1 className="text-[1.75rem] font-medium tracking-[-.03em] text-[#211969]">Your sign-in didn’t finish</h1>
            <p className="mt-3 text-sm leading-6 text-[#6a6874]">{error}</p>
            <Link href="/auth/login" className="mt-7 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[#2e2877] px-6 text-sm font-medium text-white hover:bg-[#241f60]">Back to sign in</Link>
          </div>
        ) : (
          <>
            <header className="mb-7 text-center">
              <h1 className="text-[1.75rem] font-medium tracking-[-.03em] text-[#211969]">Accept your invitation</h1>
              <p className="mt-3 text-sm leading-6 text-[#6a6874]">
                Create your profile and password{invitation.programmeName ? ` to access ${invitation.programmeName}` : ""}{invitation.schoolName ? ` at ${invitation.schoolName}` : ""}.
              </p>
            </header>
            {error && <AuthAlert>{error}</AuthAlert>}
            <form onSubmit={acceptInvitation} noValidate className="space-y-5">
              <TextField
                id="full-name"
                label="Full name"
                value={fullName}
                autoComplete="name"
                onChange={setFullName}
                onBlur={() => setNameTouched(true)}
                error={showNameError ? "Enter both your first and last name." : undefined}
              />
              <div>
                <PasswordField
                  id="password"
                  label="Create password"
                  value={password}
                  onChange={setPassword}
                  shown={showPassword}
                  onToggle={() => setShowPassword(value => !value)}
                  invalid={showPasswordError}
                  describedBy="accept-invite-password-rules"
                />
                <ul id="accept-invite-password-rules" className="mt-3 space-y-2 rounded-lg border border-[#e4e2e1] bg-[#f9f7f4] p-4 text-sm text-[#6a6874]">
                  {[
                    { ok: checks.hasMinLength, label: "At least 8 characters" },
                    { ok: checks.hasLowercase, label: "One lowercase letter" },
                    { ok: checks.hasUppercase, label: "One uppercase letter" },
                    { ok: checks.hasNumber, label: "One number" },
                  ].map((item) => (
                    <li key={item.label} className={`flex items-center gap-2 ${item.ok ? "text-green-700" : showPasswordError ? "text-[#a33a2b]" : ""}`}>
                      {item.ok ? <Check aria-hidden="true" className="size-4 shrink-0" /> : <span aria-hidden="true" className="inline-block w-4 text-center">•</span>}
                      <span>{item.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <PasswordField
                  id="password-confirmation"
                  label="Confirm password"
                  value={confirmation}
                  onChange={setConfirmation}
                  shown={showConfirmation}
                  onToggle={() => setShowConfirmation(value => !value)}
                  invalid={showConfirmError}
                  describedBy={showConfirmError ? "accept-invite-confirm-error" : undefined}
                />
                {showConfirmError && <p id="accept-invite-confirm-error" role="alert" className="mt-1.5 text-sm text-[#a33a2b]">Passwords do not match.</p>}
              </div>
              <button type="submit" disabled={saving} className={authPrimaryButtonClass}>
                {saving ? <><Loader2 className="animate-spin" size={18}/>Activating account…</> : <>Accept invitation<ArrowRight size={16}/></>}
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}

function TextField({ id, label, value, autoComplete, onChange, onBlur, error }: { id: string; label: string; value: string; autoComplete: string; onChange: (value: string) => void; onBlur?: () => void; error?: string }) {
  const errorId = `${id}-error`;
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-medium text-[#302c39]">{label}</label>
      <input id={id} required autoComplete={autoComplete} value={value} aria-invalid={Boolean(error) || undefined} aria-describedby={error ? errorId : undefined} onBlur={onBlur} onChange={event => onChange(event.target.value)} className={authInputClass} />
      {error ? <p id={errorId} role="alert" className="mt-1.5 text-xs leading-5 text-[#a33a2b]">{error}</p> : null}
    </div>
  );
}

function PasswordField({ id, label, value, onChange, shown, onToggle, invalid, describedBy }: { id: string; label: string; value: string; onChange: (value: string) => void; shown: boolean; onToggle: () => void; invalid?: boolean; describedBy?: string }) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-medium text-[#302c39]">{label}</label>
      <div className="relative">
        <input id={id} required autoComplete="new-password" type={shown ? "text" : "password"} value={value} aria-invalid={invalid || undefined} aria-describedby={describedBy} onChange={event => onChange(event.target.value)} className={`${authInputClass} pr-12`} />
        <button type="button" onClick={onToggle} className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-[#777382] hover:bg-[#f2f0f7]" aria-label={shown ? "Hide password" : "Show password"}>{shown ? <EyeOff size={18} /> : <Eye size={18} />}</button>
      </div>
    </div>
  );
}
