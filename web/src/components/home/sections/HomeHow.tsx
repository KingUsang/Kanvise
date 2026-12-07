import type { CSSProperties } from "react";

/** One lesson, start to finish: six steps with a sticky window on desktop. */
export default function HomeHow() {
  return (
    <section className="sec" id="how" aria-labelledby="h-how" style={{ paddingTop: "0" }} data-analytics-section="how">
      <div className="kv-wrap">
        <h2 className="t-head" id="h-how" data-reveal="">
          One lesson, start to finish.
          {" "}
          <span className="g">Follow a real lesson through Kanvise.</span>
        </h2>
        <div className="stories">
          <div className="steps">
            <article className="step" data-step="0">
              <span className="step__n">01</span>
              <h3>Plan the course</h3>
              <p>
                Build the course plan from modules, topics and objectives. Kavi can draft it from a short description; you edit it, then press Use this plan. Each topic then tracks Next, Taught, Needs work or Knows it.
              </p>
              <div className="step__scene">
                <div className="win">
                  <div className="win__bar" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <span>Algebra 1 Small Group · Course plan</span>
                  </div>
                  <div className="scene" aria-hidden="true">
                    <div className="plan-h" data-w="">
                      <span className="t-eye" style={{ fontSize: "11.5px" }}>Course plan</span>
                      <b>Mathematics · High School</b>
                      <small>8 modules · 32 topics · 96 objectives</small>
                      <div className="prog">
                        <span className="bar">
                          <i style={{ "--v": "37%", "--w": "200ms" } as CSSProperties} />
                        </span>
                        <small>12 of 32 topics covered · 37%</small>
                      </div>
                    </div>
                    <div className="mod" data-w="" style={{ "--w": "120ms" } as CSSProperties}>
                      <div className="mod__h">
                        <span>1 · Linear equations</span>
                        <span className="chip chip--ok">Complete</span>
                      </div>
                      <div className="topic" data-w="" style={{ "--w": "170ms" } as CSSProperties}>
                        <span className="handle" />
                        Solving one-step equations
                        <span className="chip st-knows">Knows it</span>
                      </div>
                      <div className="topic" data-w="" style={{ "--w": "210ms" } as CSSProperties}>
                        <span className="handle" />
                        Equations with brackets
                        <span className="chip chip--n">
                          <svg className="ico" style={{ width: "12px", height: "12px" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                            <path d="M20 6 9 17l-5-5" />
                          </svg>
                          Taught
                        </span>
                      </div>
                    </div>
                    <div className="mod" data-w="" style={{ "--w": "250ms" } as CSSProperties}>
                      <div className="mod__h">
                        <span>2 · Quadratics</span>
                        <span className="chip chip--warn">In progress</span>
                      </div>
                      <div className="topic" data-w="" style={{ "--w": "290ms" } as CSSProperties}>
                        <span className="handle" />
                        Factorising
                        <span className="chip chip--warn">Needs work</span>
                      </div>
                      <div className="topic" data-w="" style={{ "--w": "320ms" } as CSSProperties}>
                        <span className="handle" />
                        Completing the square
                        <span className="chip st-next">Next</span>
                      </div>
                      <div className="topic" data-w="" style={{ "--w": "345ms" } as CSSProperties}>
                        <span className="handle" />
                        Quadratic graphs
                        <span className="st-none">Not yet</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </article>
            <article className="step" data-step="1">
              <span className="step__n">02</span>
              <h3>Teach in your own classroom</h3>
              <p>
                Students join from their personal link. Lesson tools sit beside the room: the lesson plan, last lesson, your notes, today&apos;s objectives and who is here. Lessons are recorded when every student has consented.
              </p>
              <div className="step__scene">
                <div className="win">
                  <div className="win__bar" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <span>Classroom · Factorising</span>
                  </div>
                  <div className="scene" aria-hidden="true">
                    <div className="cls">
                      <div className="tools-p" data-w="">
                        <span className="tp-h">
                          Lesson tools
                          <span className="mini-btn" style={{ height: "24px" }}>Invite</span>
                        </span>
                        <div className="tp-card">
                          <span className="rec">
                            <i className="g" />
                            Running · 12 min
                          </span>
                          <small>Factorising · 4:00 to 5:00 PM</small>
                          <span className="rec">
                            <i />
                            Recording
                          </span>
                          <span className="tp-link">Lesson plan ›</span>
                          <span className="tp-link">Last lesson ›</span>
                          <span className="tp-link">Notes ›</span>
                          <span className="tp-end">End lesson</span>
                        </div>
                        <span className="t-eye" style={{ fontSize: "11.5px" }}>Today&apos;s objectives</span>
                        <div className="obj done" style={{ "--d2": "900ms" } as CSSProperties}>
                          <span className="box">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                              <path d="M20 6 9 17l-5-5" />
                            </svg>
                          </span>
                          Factorise a quadratic with a leading 1
                        </div>
                        <div className="obj done" style={{ "--d2": "1700ms" } as CSSProperties}>
                          <span className="box">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                              <path d="M20 6 9 17l-5-5" />
                            </svg>
                          </span>
                          Solve by factorising
                        </div>
                        <div className="obj">
                          <span className="box" />
                          Check solutions by substitution
                        </div>
                        <span className="t-eye" style={{ fontSize: "11.5px", marginTop: "4px" }}>Students</span>
                        <div className="who">
                          <span>Casey Davis</span>
                          <span className="chip chip--ok">In the lesson</span>
                        </div>
                        <div className="who">
                          <span>Dana Lee</span>
                          <span className="chip chip--n">Not here yet</span>
                        </div>
                        <div className="share">
                          <span className="mini-btn">Copy link</span>
                          <span className="mini-btn">WhatsApp</span>
                          <span className="mini-btn">Remind</span>
                        </div>
                      </div>
                      <div className="cls__room" data-w="" style={{ "--w": "120ms" } as CSSProperties}>
                        <div className="tile speaking">
                          <span className="av av--1">MC</span>
                          <span>Michael Chen</span>
                        </div>
                        <div className="tile">
                          <span className="av av--2">CD</span>
                          <span>Casey Davis</span>
                        </div>
                        <div className="tile">
                          <span className="av av--3">AT</span>
                          <span>Alex Thompson</span>
                        </div>
                        <div className="tile">
                          <span className="av av--4">CO</span>
                          <span>Chidi Okafor</span>
                        </div>
                        <div className="tile">
                          <span className="av av--2">NE</span>
                          <span>Ngozi Eze</span>
                        </div>
                        <div className="tile">
                          <span className="av av--3">TA</span>
                          <span>Tobi Adeyemi</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </article>
            <article className="step" data-step="2">
              <span className="step__n">03</span>
              <h3>Know who came</h3>
              <p>Every lesson keeps who joined, when they left and their time in session, next to the recording.</p>
              <div className="step__scene">
                <div className="win">
                  <div className="win__bar" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <span>Recordings · Quadratic equations</span>
                  </div>
                  <div className="scene" aria-hidden="true">
                    <div className="scene__h" data-w="">
                      <div>
                        <b>Quadratic equations</b>
                        <small>Algebra 1 Small Group · 27 Nov 2026, 4:00 to 4:58 PM</small>
                      </div>
                      <span className="mini-btn">
                        <svg className="ico" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.5-6.5a1 1 0 0 0 0-1.8L9.5 4.6A1 1 0 0 0 8 5.5Z" />
                        </svg>
                        Watch · 58 min
                      </span>
                    </div>
                    <div className="tbl">
                      <div className="tr" data-w="" style={{ "--w": "60ms" } as CSSProperties}>
                        <span>Participant</span>
                        <span>Status</span>
                        <span>Joined</span>
                        <span>Left</span>
                        <span>Time in session</span>
                      </div>
                      <div className="tr" data-w="" style={{ "--w": "120ms" } as CSSProperties}>
                        <span className="p">
                          <span className="av av--5">PS</span>
                          <span>
                            Priya Shah
                            <small>Tutor</small>
                          </span>
                        </span>
                        <span>
                          <span className="chip chip--n">Attended</span>
                        </span>
                        <span>3:58 PM</span>
                        <span>4:58 PM</span>
                        <span>60 min</span>
                      </div>
                      <div className="tr" data-w="" style={{ "--w": "170ms" } as CSSProperties}>
                        <span className="p">
                          <span className="av av--2">CO</span>
                          <span>
                            Chidi Okafor
                            <small>Student</small>
                          </span>
                        </span>
                        <span>
                          <span className="chip chip--n">Attended</span>
                        </span>
                        <span>4:02 PM</span>
                        <span>4:58 PM</span>
                        <span>56 min</span>
                      </div>
                      <div className="tr" data-w="" style={{ "--w": "210ms" } as CSSProperties}>
                        <span className="p">
                          <span className="av av--1">AT</span>
                          <span>
                            Alex Thompson
                            <small>Student</small>
                          </span>
                        </span>
                        <span>
                          <span className="chip chip--warn">Late</span>
                        </span>
                        <span>4:14 PM</span>
                        <span>4:58 PM</span>
                        <span>44 min</span>
                      </div>
                      <div className="tr" data-w="" style={{ "--w": "245ms" } as CSSProperties}>
                        <span className="p">
                          <span className="av av--3">CD</span>
                          <span>
                            Casey Davis
                            <small>Student</small>
                          </span>
                        </span>
                        <span>
                          <span className="chip chip--warn">Left early</span>
                        </span>
                        <span>4:02 PM</span>
                        <span>4:40 PM</span>
                        <span>38 min</span>
                      </div>
                      <div className="tr" data-w="" style={{ "--w": "275ms" } as CSSProperties}>
                        <span className="p">
                          <span className="av av--4">DL</span>
                          <span>
                            Dana Lee
                            <small>Student</small>
                          </span>
                        </span>
                        <span>
                          <span className="chip chip--bad">Missed</span>
                        </span>
                        <span>-</span>
                        <span>-</span>
                        <span>-</span>
                      </div>
                    </div>
                    <p className="miss" data-w="" style={{ "--w": "300ms" } as CSSProperties}>1 student missed</p>
                  </div>
                </div>
              </div>
            </article>
            <article className="step" data-step="3">
              <span className="step__n">04</span>
              <h3>Write the summary in two minutes</h3>
              <p>
                Kavi drafts the summary from the recording or your lesson notes. Tick what you covered, check the draft and press Complete. It appears in your student&apos;s app, and you can copy it to send anywhere.
              </p>
              <div className="step__scene">
                <div className="win">
                  <div className="win__bar" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <span>Lesson summary · Factorising</span>
                  </div>
                  <div className="scene" aria-hidden="true">
                    <div className="scene__h" data-w="">
                      <div>
                        <b>Lesson summary</b>
                        <small>Factorising · 2 Dec 2026 · Algebra 1 Small Group</small>
                      </div>
                      <div className="share">
                        <span className="mini-btn">Preview</span>
                        <span className="mini-btn mini-btn--primary">Complete</span>
                      </div>
                    </div>
                    <div className="kavi-card" data-w="" style={{ "--w": "80ms" } as CSSProperties}>
                      <span className="kavi">Kavi</span>
                      <span>
                        Kavi&apos;s draft is ready. It&apos;s from the recording; check it before you complete it, because students see the summary.
                      </span>
                    </div>
                    <div className="sumdoc" data-w="" style={{ "--w": "140ms" } as CSSProperties}>
                      <h5>What we covered</h5>
                      <div className="cov">
                        <span className="box on">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                            <path d="M20 6 9 17l-5-5" />
                          </svg>
                        </span>
                        <span>
                          Factorising a quadratic with a leading 1
                          <small>Ticked in the lesson</small>
                        </span>
                        <span className="gm">
                          <span className="on">Got it</span>
                          <span>Needs more work</span>
                        </span>
                      </div>
                      <div className="cov">
                        <span className="box on">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                            <path d="M20 6 9 17l-5-5" />
                          </svg>
                        </span>
                        <span>
                          Solving by factorising
                          <small>Ticked in the lesson</small>
                        </span>
                        <span className="gm">
                          <span>Got it</span>
                          <span className="on">Needs more work</span>
                        </span>
                      </div>
                      <h5>What went well</h5>
                      <p>Casey set up every bracket without help and checked two answers by substituting back.</p>
                      <h5>What to work on</h5>
                      <p>Signs when both numbers are negative (questions 3 and 5). Slow down on that step.</p>
                      <h5>Homework</h5>
                      <p className="hwc">
                        <b>Practice set 4</b>
                        {" "}
                        · Due Fri, 6:00 PM
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </article>
            <article className="step" data-step="4">
              <span className="step__n">05</span>
              <h3>Spot who needs you</h3>
              <p>
                Needs attention shows the summaries to write, the homework to mark and the students who haven&apos;t joined. Quiz results show which topic is weak.
              </p>
              <div className="step__scene">
                <div className="win">
                  <div className="win__bar" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <span>Dashboard and quiz results</span>
                  </div>
                  <div className="scene" aria-hidden="true">
                    <div className="scene__h" data-w="">
                      <div>
                        <b>Needs attention</b>
                        <small>Things only you can unblock</small>
                      </div>
                    </div>
                    <div className="attn-big">
                      <div className="na" data-w="" style={{ "--w": "80ms" } as CSSProperties}>
                        <span className="na__i" style={{ background: "var(--sky-tint)", color: "var(--sky-deep)" }}>
                          <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M12 20h9" />
                            <path d="M16.4 3.6a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z" />
                          </svg>
                        </span>
                        <span>
                          <b>1 lesson summary to write</b>
                          <small>From lessons that have ended</small>
                        </span>
                        <svg className="ico chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m9 18 6-6-6-6" />
                        </svg>
                      </div>
                      <div className="na" data-w="" style={{ "--w": "130ms" } as CSSProperties}>
                        <span className="na__i" style={{ background: "var(--sun-tint)", color: "var(--sun-deep)" }}>
                          <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                            <rect width="8" height="4" x="8" y="2" rx="1" />
                            <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                            <path d="m9 14 2 2 4-4" />
                          </svg>
                        </span>
                        <span>
                          <b>3 submissions to mark</b>
                          <small>Handed in and waiting for you</small>
                        </span>
                        <svg className="ico chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m9 18 6-6-6-6" />
                        </svg>
                      </div>
                      <div className="na" data-w="" style={{ "--w": "170ms" } as CSSProperties}>
                        <span className="na__i" style={{ background: "var(--coral-tint)", color: "var(--coral-deep)" }}>
                          <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                            <circle cx="9" cy="7" r="4" />
                            <path d="M19 8v6M22 11h-6" />
                          </svg>
                        </span>
                        <span>
                          <b>2 students haven&apos;t joined yet</b>
                          <small>Invited 3 days ago</small>
                        </span>
                        <svg className="ico chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m9 18 6-6-6-6" />
                        </svg>
                      </div>
                    </div>
                    <div className="card qz" data-w="" style={{ "--w": "230ms" } as CSSProperties}>
                      <div className="card__h">
                        <span>
                          Quadratics quiz
                          <small>Sent · 3 of 3 done · average 6.7 / 10</small>
                        </span>
                      </div>
                      <div className="qz__b">
                        <div className="qrow">
                          <span>Casey Davis</span>
                          <span className="bar">
                            <i style={{ "--v": "90%", "--w": "420ms" } as CSSProperties} />
                          </span>
                          <span>9 / 10</span>
                        </div>
                        <div className="qrow">
                          <span>Alex Thompson</span>
                          <span className="bar">
                            <i style={{ "--v": "70%", "--w": "470ms" } as CSSProperties} />
                          </span>
                          <span>7 / 10</span>
                        </div>
                        <div className="qrow">
                          <span>Dana Lee</span>
                          <span className="bar">
                            <i style={{ "--v": "40%", "--w": "510ms" } as CSSProperties} />
                          </span>
                          <span>4 / 10</span>
                        </div>
                        <p className="weak">
                          By topic:
                          {" "}
                          <b>Factorising: 2 of 6 correct</b>
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </article>
            <article className="step" data-step="5">
              <span className="step__n">06</span>
              <h3>On your student&apos;s phone</h3>
              <p>Students see their next lesson, what&apos;s due and what you said after the last lesson, and join in one tap.</p>
              <div className="step__scene">
                <div className="win">
                  <div className="win__bar" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <span>Student app</span>
                  </div>
                  <div className="scene phone-scene" aria-hidden="true">
                    <div className="ph" data-w="">
                      <div className="ph__s">
                        <div className="ph__top">
                          <span>4:02</span>
                          <span />
                        </div>
                        <h6>Hi Casey</h6>
                        <small className="ph__d">Wednesday 2 December</small>
                        <div className="nl" data-w="" style={{ "--w": "120ms" } as CSSProperties}>
                          <small>Next lesson</small>
                          <span className="nl__t">
                            <i className="sw sw--a" />
                            <b>Factorising</b>
                            <span className="chip chip--warn" style={{ marginLeft: "auto" }}>Starting soon</span>
                          </span>
                          <small>Today · 4:00 to 5:00 PM · Michael Chen</small>
                          <span className="join">Join</span>
                          <span className="lmk">
                            <span>Running late</span>
                            <span>Can&apos;t make it</span>
                            <span>Need another time</span>
                          </span>
                        </div>
                        <small className="ph__sec">To do</small>
                        <div className="hw" data-w="" style={{ "--w": "200ms" } as CSSProperties}>
                          <span>
                            <b>Practice set 4</b>
                          </span>
                          <span className="due">Due Fri</span>
                        </div>
                        <small className="ph__sec">From your last lesson</small>
                        <div className="hw" data-w="" style={{ "--w": "250ms", display: "block" } as CSSProperties}>
                          <span>
                            <small style={{ color: "var(--ink-muted)" }}>What to work on</small>
                            <br />
                            Signs when both numbers are negative.
                            <br />
                            <a className="more">Read the full summary ›</a>
                          </span>
                        </div>
                        <div className="tabbar">
                          <span className="on">Home</span>
                          <span>Lessons</span>
                          <span>Homework</span>
                          <span>Courses</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </article>
          </div>
          <div className="sticky" aria-hidden="true">
            <div id="sticky-stage" />
          </div>
        </div>
      </div>
    </section>
  );
}
