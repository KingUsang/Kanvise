import type { CSSProperties } from "react";

/** Questions tutors ask us. Native details/summary, no client JavaScript. */
export default function HomeFaq() {
  return (
    <section className="sec faq" id="faq" aria-labelledby="h-faq" style={{ paddingTop: "0" }} data-analytics-section="faq">
      <div className="kv-wrap">
        <h2 className="t-head" id="h-faq" data-reveal="">Questions tutors ask us</h2>
        <div className="faq__list" data-reveal="soft" style={{ "--d": "100ms" } as CSSProperties}>
          <details>
            <summary>
              What exactly is Kanvise?
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </summary>
            <p>
              A workspace for online tutoring. It brings your lessons, students, courses, homework, quizzes, attendance and recordings into one place, and helps you see how each student is doing.
            </p>
          </details>
          <details>
            <summary>
              Who is it for?
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </summary>
            <p>
              Online tutors who teach one-to-one or in small groups, and tutoring teams with several tutors. Students join by invitation; nobody can find your school unless you invite them.
            </p>
          </details>
          <details>
            <summary>
              Is it just another app for hosting lessons?
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </summary>
            <p>
              No. The classroom is one part. Kanvise follows the whole lesson: the plan before it, attendance during it, and the summary, homework and quiz after it.
            </p>
          </details>
          <details>
            <summary>
              Why not keep using Zoom, WhatsApp and Google Drive?
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </summary>
            <p>
              You can, and most tutors do. The cost is moving between them to run one lesson, and never seeing the whole picture of a student. Kanvise keeps those jobs in one system.
            </p>
          </details>
          <details>
            <summary>
              Is Kanvise available yet?
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </summary>
            <p>Tutors in our pilot are using it now. We are opening access in stages as we keep building.</p>
          </details>
          <details>
            <summary>
              What happens when I join?
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </summary>
            <p>
              You see your place on the waitlist straight away. Your place decides when we invite you, and we email you when it&apos;s your turn.
            </p>
          </details>
        </div>
      </div>
    </section>
  );
}
