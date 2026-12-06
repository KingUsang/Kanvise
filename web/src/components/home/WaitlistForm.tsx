"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { trackLandingEvent } from "@/lib/landing-analytics";

type Field = "name" | "email" | "centre";
type Errors = Partial<Record<Field, string>>;
type Joined = { position: number | null; alreadyJoined: boolean };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TUTOR_TYPES = [
  { value: "one_to_one", label: "One-to-one" },
  { value: "groups", label: "Small groups" },
  { value: "team", label: "With a team" },
  { value: "mixed", label: "A mix" },
] as const;

export function validateWaitlist(values: { name: string; email: string; centre: string }): Errors {
  const errors: Errors = {};
  if (!values.name) errors.name = "Add your name so we know who to invite.";
  if (!values.email) errors.email = "Add your email so we can send your invite.";
  else if (!EMAIL.test(values.email)) errors.email = "Check your email address. It needs an @ and an ending like .com.";
  if (!values.centre) errors.centre = "Add the name you tutor under. Your own name is fine.";
  return errors;
}

function ErrorIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" x2="12" y1="8" y2="12" />
      <line x1="12" x2="12.01" y1="16" y2="16" />
    </svg>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return (
    <p className="kv-error" id={id} hidden={!message}>
      {message ? <ErrorIcon /> : null}
      {message}
    </p>
  );
}

/**
 * The waitlist form. Posts to the /api/waitlist proxy (Hono owns validation and the
 * waitlist itself). The API does not store teaching style yet, so tutor_type goes to
 * landing analytics with the completion event instead.
 */
export default function WaitlistForm() {
  const form = useRef<HTMLFormElement>(null);
  const done = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const [errors, setErrors] = useState<Errors>({});
  const [alert, setAlert] = useState("");
  const [saving, setSaving] = useState(false);
  const [joined, setJoined] = useState<Joined | null>(null);

  useEffect(() => {
    if (joined) done.current?.focus();
  }, [joined]);

  function onInput() {
    if (started.current) return;
    started.current = true;
    trackLandingEvent("waitlist_form_started");
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = {
      name: String(data.get("contact_name") ?? "").trim(),
      email: String(data.get("contact_email") ?? "").trim(),
      centre: String(data.get("centre_name") ?? "").trim(),
    };
    const tutorType = String(data.get("tutor_type") ?? "one_to_one");
    const found = validateWaitlist(values);
    setErrors(found);
    const firstInvalid = (["name", "email", "centre"] as Field[]).find((field) => found[field]);
    if (firstInvalid) {
      form.current?.querySelector<HTMLInputElement>(`#${firstInvalid}`)?.focus();
      return;
    }

    setAlert("");
    setSaving(true);
    try {
      const response = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contact_name: values.name,
          contact_email: values.email,
          centre_name: values.centre,
          wants_beta_testing: true,
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        position?: number | null;
        already_joined?: boolean;
        error?: string;
      } | null;

      if (response.ok || response.status === 409) {
        const position = typeof payload?.position === "number" && payload.position > 0 ? payload.position : null;
        const alreadyJoined = response.status === 409 || Boolean(payload?.already_joined);
        trackLandingEvent("waitlist_completed", { tutor_type: tutorType, already_joined: alreadyJoined });
        setJoined({ position, alreadyJoined });
        return;
      }
      if (response.status === 429) {
        setAlert("Too many tries from this connection. Wait a few minutes, then try again.");
      } else if (response.status === 400 && payload?.error) {
        setAlert(`${payload.error.replace(/\.?$/, ".")} Check your details and try again.`);
      } else {
        setAlert("We couldn’t save your place just now. Try again in a moment.");
      }
    } catch {
      setAlert("We couldn’t save your place just now. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  if (joined) {
    return (
      <div className="done" ref={done} role="status" tabIndex={-1}>
        <span className="kv-chip kv-chip--success">You&apos;re in</span>
        <p className="done__place">
          {joined.position ? <>You&apos;re #{joined.position.toLocaleString("en-NG")}</> : <>You&apos;re on the list</>}
        </p>
        <p className="t-lead" style={{ color: "var(--ink)" }}>
          {joined.alreadyJoined
            ? "on the Kanvise waitlist. You had already joined, so your place is unchanged."
            : "on the Kanvise waitlist. We’ll email you when your batch opens."}
        </p>
        <p className="kv-small">
          While you wait, follow us building Kanvise on{" "}
          <a className="kv-link" href="https://www.instagram.com/joinkanvise/" rel="noopener" data-track="social_instagram">
            Instagram
          </a>{" "}
          and{" "}
          <a className="kv-link" href="https://www.linkedin.com/company/kanvise" rel="noopener" data-track="social_linkedin">
            LinkedIn
          </a>
          .
        </p>
      </div>
    );
  }

  const invalid = (field: Field) => (errors[field] ? { "aria-invalid": true as const } : {});
  const fieldProps = (field: Field) => (errors[field] ? { "data-invalid": "" } : {});

  return (
    <form className="kv-form" id="join-form" ref={form} noValidate onInput={onInput} onSubmit={onSubmit}>
      <div className="kv-field" {...fieldProps("name")}>
        <label htmlFor="name">Your name</label>
        <input className="kv-input" id="name" name="contact_name" autoComplete="name" required aria-describedby="name-err" {...invalid("name")} />
        <FieldError id="name-err" message={errors.name} />
      </div>
      <div className="kv-field" {...fieldProps("email")}>
        <label htmlFor="email">Email</label>
        <input
          className="kv-input"
          id="email"
          name="contact_email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          aria-describedby="email-err"
          {...invalid("email")}
        />
        <FieldError id="email-err" message={errors.email} />
      </div>
      <div className="kv-field" {...fieldProps("centre")}>
        <label htmlFor="centre">Your tutoring name</label>
        <input
          className="kv-input"
          id="centre"
          name="centre_name"
          autoComplete="organization"
          required
          aria-describedby="centre-help centre-err"
          {...invalid("centre")}
        />
        <p className="kv-help" id="centre-help">
          Your own name works if you tutor solo, like &quot;Tunde Bakare Tutoring&quot;.
        </p>
        <FieldError id="centre-err" message={errors.centre} />
      </div>
      <fieldset className="kv-choice">
        <legend className="kv-legend">How do you teach?</legend>
        {TUTOR_TYPES.map((type, index) => (
          <label key={type.value}>
            <input type="radio" name="tutor_type" value={type.value} defaultChecked={index === 0} /> {type.label}
          </label>
        ))}
      </fieldset>
      <p className="form-alert" role="alert" hidden={!alert}>
        {alert ? <ErrorIcon /> : null}
        <span>{alert}</span>
      </p>
      <button className="kv-btn btn-dark" type="submit" disabled={saving}>
        {saving ? "Saving your place…" : "Get early access"}
      </button>
    </form>
  );
}
