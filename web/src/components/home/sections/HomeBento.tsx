import type { CSSProperties } from "react";

/** The small things: link card, homework, recording, one-to-one or groups, fees. */
export default function HomeBento() {
  return (
    <section className="sec" aria-labelledby="h-bento" style={{ paddingTop: "0" }} data-analytics-section="features">
      <div className="kv-wrap">
        <h2 className="t-head" id="h-bento" data-reveal="">
          The small things, done properly.
          {" "}
          <span className="g">So students show up, and you don&apos;t chase them.</span>
        </h2>
        <div className="bento">
          <div className="bc bc--wide" data-reveal="soft">
            <h3>A personal link for every student</h3>
            <p>Each student gets their own join link for each lesson. Send it by WhatsApp, email or a quick copy.</p>
            <div className="bc__ui" aria-hidden="true">
              <div className="linkbox">
                <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
                  <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
                  <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
                </svg>
                <span>kanvise.com/join/lesson/••••••••</span>
                <span className="mini-btn copy-btn" id="copy-btn">
                  <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                  <span>Copy</span>
                </span>
              </div>
              <div className="share">
                <span className="mini-btn">WhatsApp</span>
                <span className="mini-btn">Email</span>
              </div>
              {" "}
              <small style={{ color: "var(--ink-muted)", fontSize: "12px" }}>Anyone with this link joins as Casey, so send it only to Casey.</small>
              {" "}
              <svg className="cursor" id="copy-cursor" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 2.5 19.5 11l-6.6 1.7L9.8 19z" fill="#1A1C2A" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
              </svg>
            </div>
          </div>
          <div className="bc bc--wide" data-reveal="soft" style={{ "--d": "90ms" } as CSSProperties}>
            <h3>Homework and quizzes</h3>
            <p>Set them inside the course. Quizzes mark themselves; homework shows who handed in and what&apos;s left to mark.</p>
            <div className="bc__ui" aria-hidden="true">
              <div className="hwrow">
                <span>
                  <b>Practice set 4</b>
                  <small>Algebra 1 Small Group · Due Fri</small>
                </span>
                <span>
                  Handed in
                  {" "}
                  <b>2 of 3</b>
                </span>
                <span>
                  To mark
                  {" "}
                  <b>1</b>
                </span>
              </div>
              <div className="qbar">
                <span>Casey</span>
                <span className="bar">
                  <i style={{ "--v": "90%", "--w": "100ms" } as CSSProperties} />
                </span>
                <span>9 / 10</span>
              </div>
              <div className="qbar">
                <span>Alex</span>
                <span className="bar">
                  <i style={{ "--v": "70%", "--w": "160ms" } as CSSProperties} />
                </span>
                <span>7 / 10</span>
              </div>
              <div className="qbar">
                <span>Dana</span>
                <span className="bar">
                  <i style={{ "--v": "40%", "--w": "210ms" } as CSSProperties} />
                </span>
                <span>4 / 10</span>
              </div>
            </div>
          </div>
          <div className="bc" data-reveal="soft">
            <h3>Lessons recorded, with consent</h3>
            <p>Recorded only when every student has consented, and kept beside the lesson.</p>
            <div className="bc__ui" aria-hidden="true">
              <div className="player">
                <div className="player__row">
                  <span className="pl">
                    <svg className="ico" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.5-6.5a1 1 0 0 0 0-1.8L9.5 4.6A1 1 0 0 0 8 5.5Z" />
                    </svg>
                  </span>
                  <span>
                    <b>Quadratic equations</b>
                    <br />
                    <span style={{ color: "var(--ink-muted)" }}>27 Nov · 58 min</span>
                  </span>
                  <span className="player__t" id="ptime">0:00 / 58:00</span>
                </div>
                <div className="track">
                  <i />
                </div>
              </div>
            </div>
          </div>
          <div className="bc" data-reveal="soft" style={{ "--d": "70ms" } as CSSProperties}>
            <h3>One-to-one or groups</h3>
            <p>The same course works for one student or a small group.</p>
            <div className="bc__ui" aria-hidden="true">
              <div className="seg" id="seg">
                <span>One-to-one</span>
                <span>Small group</span>
              </div>
              <div className="course-x">
                <div className="a">
                  <b>Algebra 1 · Casey Davis</b>
                  <small>1 student · one-to-one</small>
                  <span className="avs">
                    <span className="av av--3">CD</span>
                  </span>
                </div>
                <div className="b">
                  <b>Algebra 1 Small Group</b>
                  <small>3 students · one course plan for the group</small>
                  <span className="avs">
                    <span className="av av--3">CD</span>
                    <span className="av av--1">AT</span>
                    <span className="av av--4">DL</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
          <div className="bc" data-reveal="soft" style={{ "--d": "130ms" } as CSSProperties}>
            <h3>Private by invitation</h3>
            <p>Nobody finds your school unless you invite them.</p>
            <div className="bc__ui" aria-hidden="true">
              <div className="lockup-ui">
                <span className="lk">
                  <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
                    <rect width="16" height="11" x="4" y="11" rx="2" />
                    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                  </svg>
                </span>
                <span>
                  <b>Invite only</b>
                  <small>3 students invited · 2 joined</small>
                </span>
              </div>
            </div>
          </div>
          <div className="bc bc--wide" data-reveal="soft">
            <h3>Fees, without the DMs</h3>
            <p>Invoices built from completed lessons, with a Pay button.</p>
            <div className="bc__ui" aria-hidden="true">
              <div className="inv">
                <div className="inv__r">
                  <span>4 lessons · Algebra 1</span>
                  <span>₦20,000</span>
                </div>
                <div className="inv__r">
                  <span>Practice workbook</span>
                  <span>₦2,500</span>
                </div>
                <div className="inv__r t">
                  <span>Total</span>
                  <span>₦22,500</span>
                </div>
                <span className="pay">Pay with Paystack</span>
              </div>
            </div>
          </div>
          <div className="bc bc--wide" data-reveal="soft" style={{ "--d": "90ms" } as CSSProperties}>
            <h3>Light on data</h3>
            <p>Students check lessons and homework on their phones without burning through a data plan.</p>
            <div className="bc__ui" aria-hidden="true">
              <div className="lockup-ui">
                <span className="lk">
                  <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
                    <rect width="14" height="20" x="5" y="2" rx="2" />
                    <path d="M12 18h.01" />
                  </svg>
                </span>
                <span>
                  <b>Works on any phone</b>
                  <small>Install it like an app, straight from the browser</small>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
