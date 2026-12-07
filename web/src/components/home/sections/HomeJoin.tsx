import WaitlistForm from "../WaitlistForm";

/** Get early access. The form itself is the WaitlistForm client component. */
export default function HomeJoin() {
  return (
    <section className="sec" id="join" aria-labelledby="h-join" style={{ paddingTop: "0" }} data-analytics-section="waitlist">
      <div className="kv-wrap">
        <div className="joinwrap" data-reveal="soft">
          <div>
            <h2 className="t-head" id="h-join">Get early access.</h2>
            <p className="t-lead" style={{ marginTop: "16px", color: "var(--ink)" }}>
              Our pilot tutors are using Kanvise now. We open access in batches, in the order people join.
            </p>
            <ul className="join__points">
              <li>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
                Free to join
              </li>
              <li>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
                See your place in line straight away
              </li>
              <li>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
                We only email you about your access
              </li>
            </ul>
          </div>
          <div className="join__card">
            <WaitlistForm />
          </div>
        </div>
      </div>
    </section>
  );
}
