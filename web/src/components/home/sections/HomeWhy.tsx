import type { CSSProperties } from "react";
import Image from "next/image";

/** Six apps for one tutorial: the gathering-apps picture (desktop only) and the six jobs. */
export default function HomeWhy() {
  return (
    <section className="sec" id="why" aria-labelledby="h-why" data-analytics-section="why">
      <div className="kv-wrap">
        <div className="why-top">
          <h2 className="t-head" id="h-why" data-reveal="">
            Six apps for one tutorial.
            {" "}
            <span className="g">Kanvise does each job in one place, and connects them.</span>
          </h2>
          <div className="apps" id="apps" role="img" aria-label="Six separate apps (a Zoom link, a Drive folder, a Google Form, a spreadsheet, a voice note and a bank alert) move into one Kanvise window, where they become your classroom, resources, homework and quizzes, attendance, a lesson summary and invoices." data-reveal="">
            <div className="apps__win">
              <div className="apps__bar">
                <i />
                <i />
                <i />
                <Image src="/home/kanvise-mark-indigo.svg" alt="" width={22} height={28} />
                <span>Biology Basics</span>
              </div>
            </div>
            <div className="ap" style={{ "--i": "0", "--x": "6%", "--y": "11%", "--r": "-7deg", "--tint": "var(--sky-tint)", "--deep": "var(--sky-deep)" } as CSSProperties}>
              <span className="ap__ic">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="o">
                  <path d="m16 13 5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.5L16 10.5" />
                  <rect x="2" y="6" width="14" height="12" rx="2" />
                </svg>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="n">
                  <rect width="18" height="18" x="3" y="4" rx="2" />
                  <path d="M16 2v4M8 2v4M3 10h18" />
                </svg>
              </span>
              <span className="ap__t">
                <span className="o">Zoom link</span>
                <span className="n">Your classroom</span>
              </span>
              <span className="ap__ok">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
              <span className="ap__badge">12</span>
            </div>
            <div className="ap" style={{ "--i": "1", "--x": "39%", "--y": "6%", "--r": "5deg", "--tint": "var(--sun-tint)", "--deep": "var(--sun-deep)" } as CSSProperties}>
              <span className="ap__ic">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="o">
                  <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
                </svg>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="n">
                  <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
                </svg>
              </span>
              <span className="ap__t">
                <span className="o">Drive folder</span>
                <span className="n">Resources</span>
              </span>
              <span className="ap__ok">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
            </div>
            <div className="ap" style={{ "--i": "2", "--x": "66%", "--y": "19%", "--r": "-4deg", "--tint": "var(--sun-tint)", "--deep": "var(--sun-deep)" } as CSSProperties}>
              <span className="ap__ic">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="o">
                  <rect width="8" height="4" x="8" y="2" rx="1" />
                  <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                </svg>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="n">
                  <rect width="8" height="4" x="8" y="2" rx="1" />
                  <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                  <path d="m9 14 2 2 4-4" />
                </svg>
              </span>
              <span className="ap__t">
                <span className="o">Google Form</span>
                <span className="n">Homework and quizzes</span>
              </span>
              <span className="ap__ok">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
            </div>
            <div className="ap" style={{ "--i": "3", "--x": "11%", "--y": "43%", "--r": "6deg", "--tint": "var(--mint-tint)", "--deep": "var(--mint-deep)" } as CSSProperties}>
              <span className="ap__ic">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="o">
                  <rect width="18" height="18" x="3" y="3" rx="2" />
                  <path d="M3 9h18M3 15h18M9 3v18" />
                </svg>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="n">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="m16 11 2 2 4-4" />
                </svg>
              </span>
              <span className="ap__t">
                <span className="o">Spreadsheet</span>
                <span className="n">Attendance</span>
              </span>
              <span className="ap__ok">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
            </div>
            <div className="ap" style={{ "--i": "4", "--x": "43%", "--y": "36%", "--r": "-5deg", "--tint": "var(--sky-tint)", "--deep": "var(--sky-deep)" } as CSSProperties}>
              <span className="ap__ic">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="o">
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3" />
                </svg>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="n">
                  <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
                  <path d="M14 2v4a2 2 0 0 0 2 2h4M16 13H8M16 17H8" />
                </svg>
              </span>
              <span className="ap__t">
                <span className="o">Voice note</span>
                <span className="n">Lesson summary</span>
              </span>
              <span className="ap__ok">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
              <span className="ap__badge">3</span>
            </div>
            <div className="ap" style={{ "--i": "5", "--x": "65%", "--y": "55%", "--r": "4deg", "--tint": "var(--coral-tint)", "--deep": "var(--coral-deep)" } as CSSProperties}>
              <span className="ap__ic">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="o">
                  <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
                  <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
                </svg>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="n">
                  <rect width="20" height="14" x="2" y="5" rx="2" />
                  <path d="M2 10h20" />
                </svg>
              </span>
              <span className="ap__t">
                <span className="o">Bank alert</span>
                <span className="n">Invoices</span>
              </span>
              <span className="ap__ok">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
            </div>
            <p className="apps__cap">
              <span className="o">Six apps, and you in the middle</span>
              <span className="n">One place, all connected</span>
            </p>
          </div>
        </div>
        <div className="grid6">
          <div className="cell" data-reveal="soft" style={{ "--d": "0ms" } as CSSProperties}>
            <span className="cell__old">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <path d="m16 13 5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.5L16 10.5" />
                <rect x="2" y="6" width="14" height="12" rx="2" />
              </svg>
              Zoom links in the group chat
            </span>
            <span className="cell__new">
              <i style={{ background: "var(--sky-tint)", color: "var(--sky-deep)" }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="18" height="18" x="3" y="4" rx="2" />
                  <path d="M16 2v4M8 2v4M3 10h18" />
                </svg>
              </i>
              Your own classroom, with one link per student
            </span>
          </div>
          <div className="cell" data-reveal="soft" style={{ "--d": "70ms" } as CSSProperties}>
            <span className="cell__old">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
              </svg>
              Drive folders shared one by one
            </span>
            <span className="cell__new">
              <i style={{ background: "var(--sun-tint)", color: "var(--sun-deep)" }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
                </svg>
              </i>
              Resources kept inside each course
            </span>
          </div>
          <div className="cell" data-reveal="soft" style={{ "--d": "130ms" } as CSSProperties}>
            <span className="cell__old">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <rect width="8" height="4" x="8" y="2" rx="1" />
                <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
              </svg>
              Google Forms marked by hand
            </span>
            <span className="cell__new">
              <i style={{ background: "var(--sun-tint)", color: "var(--sun-deep)" }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="8" height="4" x="8" y="2" rx="1" />
                  <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                  <path d="m9 14 2 2 4-4" />
                </svg>
              </i>
              Homework and quizzes set in the course
            </span>
          </div>
          <div className="cell" data-reveal="soft" style={{ "--d": "180ms" } as CSSProperties}>
            <span className="cell__old">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <rect width="18" height="18" x="3" y="3" rx="2" />
                <path d="M3 9h18M3 15h18M9 3v18" />
              </svg>
              A spreadsheet filled in on Sunday
            </span>
            <span className="cell__new">
              <i style={{ background: "var(--mint-tint)", color: "var(--mint-deep)" }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="m16 11 2 2 4-4" />
                </svg>
              </i>
              Attendance recorded as students join and leave
            </span>
          </div>
          <div className="cell" data-reveal="soft" style={{ "--d": "220ms" } as CSSProperties}>
            <span className="cell__old">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3" />
              </svg>
              Voice notes after class
            </span>
            <span className="cell__new">
              <i style={{ background: "var(--sky-tint)", color: "var(--sky-deep)" }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
                  <path d="M14 2v4a2 2 0 0 0 2 2h4M16 13H8M16 17H8" />
                </svg>
              </i>
              A lesson summary Kavi can draft for you
            </span>
          </div>
          <div className="cell" data-reveal="soft" style={{ "--d": "250ms" } as CSSProperties}>
            <span className="cell__old">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
                <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
              </svg>
              Bank alerts matched to names
            </span>
            <span className="cell__new">
              <i style={{ background: "var(--coral-tint)", color: "var(--coral-deep)" }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="20" height="14" x="2" y="5" rx="2" />
                  <path d="M2 10h20" />
                </svg>
              </i>
              Invoices with a Pay button
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
