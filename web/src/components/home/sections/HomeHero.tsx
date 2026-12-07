import type { CSSProperties } from "react";
import Image from "next/image";

/** Hero: headline, calls to action, and the dashboard film that HomeMotion plays. */
export default function HomeHero() {
  return (
    <section className="hero" id="top" aria-labelledby="h-hero" data-analytics-section="hero">
      <div className="sky" aria-hidden="true">
        <canvas id="glow" />
      </div>
      <div className="kv-wrap">
        <div className="hero__copy">
          <h1 className="t-hero" id="h-hero" data-in="">Your tutoring, in one place.</h1>
          <p className="t-lead" data-in="" style={{ "--hd": "120ms" } as CSSProperties}>
            Lessons, students, homework and attendance in one private workspace, with a clear view of which student needs you this week.
          </p>
          <div className="hero__actions" data-in="" style={{ "--hd": "220ms" } as CSSProperties}>
            <a className="kv-btn btn-dark" href="#join" data-track="hero_cta">
              Get early access
              {" "}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12h14" />
                <path d="m12 5 7 7-7 7" />
              </svg>
            </a>
            {" "}
            <a className="kv-btn btn-ghost" href="#how" data-track="hero_how">See how it works</a>
            {" "}
            <span className="hero__note">Free to join. Our pilot is running now.</span>
          </div>
        </div>
        <div className="stage-hero" id="hero-stage">
          <div className="win" role="img" aria-label="The Kanvise dashboard: four lessons today, each with Join. Cell structure goes from Starting soon to Live. Needs attention lists a summary to write, submissions to mark and two students who haven't joined yet, and a suggestion proposes Monday's topic.">
            <div className="win__bar" aria-hidden="true">
              <i />
              <i />
              <i />
              <span id="hero-title">Kanvise · Dashboard</span>
            </div>
            <div className="views">
              <div className="app" aria-hidden="true">
                <div className="side">
                  <div className="side__brand">
                    <Image src="/home/kanvise-mark-indigo.svg" alt="" width={22} height={28} />
                    Kanvise
                  </div>
                  <div className="side__ws">
                    <span className="av av--1">AT</span>
                    <span>
                      <small>Your tutoring</small>
                      <b>Alex Thompson Tutoring</b>
                    </span>
                  </div>
                  <span className="nav-i">
                    <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4.5 16.5c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2.1-.1-2.9a2.2 2.2 0 0 0-2.9-.1Z" />
                      <path d="m12 15-3-3a22 22 0 0 1 2-3.9A12.9 12.9 0 0 1 22 2c0 2.7-.8 7.5-6 11a22.4 22.4 0 0 1-4 2Z" />
                    </svg>
                    Setup
                  </span>
                  <span className="nav-i on">
                    <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
                    </svg>
                    Dashboard
                  </span>
                  <span className="nav-i">
                    <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                      <rect width="18" height="18" x="3" y="4" rx="2" />
                      <path d="M16 2v4M8 2v4M3 10h18" />
                    </svg>
                    Calendar
                  </span>
                  <span className="nav-i">
                    <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
                    </svg>
                    Courses
                  </span>
                  <span className="nav-sec">People</span>
                  <span className="nav-i">
                    <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 10 12 5 2 10l10 5 10-5Z" />
                      <path d="M6 12v5c3 3 9 3 12 0v-5" />
                    </svg>
                    Students
                  </span>
                  <span className="nav-sec">Work</span>
                  <span className="nav-i">
                    <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                      <rect width="8" height="4" x="8" y="2" rx="1" />
                      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                      <path d="m9 14 2 2 4-4" />
                    </svg>
                    Homework
                  </span>
                  <span className="nav-i">
                    <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="10" />
                      <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01" />
                    </svg>
                    Quizzes
                  </span>
                  <span className="nav-i">
                    <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m16 6 4 14M12 6v14M8 8v12M4 4v16" />
                    </svg>
                    Question banks
                  </span>
                  <span className="nav-sec">Library</span>
                  <span className="nav-i">
                    <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
                    </svg>
                    Resources
                  </span>
                  <span className="nav-sec">Account</span>
                  <span className="nav-i">
                    <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="3" />
                      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
                    </svg>
                    Settings
                  </span>
                  <span className="nav-i">
                    <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
                      <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
                    </svg>
                    Payments
                  </span>
                </div>
                <div className="mainp">
                  <div>
                    <h4>Good morning, Alex</h4>
                    <p className="date">Wednesday, 25 November 2026</p>
                  </div>
                  <div className="card">
                    <div className="card__h">
                      <span>
                        Today
                        <small>4 lessons</small>
                      </span>
                      <a>Open calendar ›</a>
                    </div>
                    <div className="lrow">
                      <span className="lrow__t">
                        9:00 AM
                        <small>9:45 AM</small>
                      </span>
                      <i className="sw sw--a" />
                      <span className="lrow__n">
                        Quadratics revision
                        <small>2 students · Algebra 1 Small Group</small>
                      </span>
                      <span className="lrow__s">
                        <span className="chip chip--n">
                          <svg className="ico" style={{ width: "12px", height: "12px" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                            <path d="M20 6 9 17l-5-5" />
                          </svg>
                          Complete
                        </span>
                      </span>
                    </div>
                    <div className="lrow lrow--live" id="live-row">
                      <span className="lrow__t">
                        11:00 AM
                        <small>12:00 PM</small>
                      </span>
                      <i className="sw sw--b" />
                      <span className="lrow__n">
                        Cell structure
                        <small>5 students · Biology Basics</small>
                      </span>
                      <span className="lrow__s">
                        <span className="mini-btn mini-btn--primary join-btn" id="join-btn">
                          <svg className="ico" style={{ width: "13px", height: "13px" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="m16 13 5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.5L16 10.5" />
                            <rect x="2" y="6" width="14" height="12" rx="2" />
                          </svg>
                          Join
                        </span>
                        <span className="swap">
                          <span className="chip chip--warn a">Starting soon</span>
                          <span className="chip chip--ok pulse b">Live</span>
                        </span>
                      </span>
                    </div>
                    <div className="lrow">
                      <span className="lrow__t">
                        2:30 PM
                        <small>3:15 PM</small>
                      </span>
                      <i className="sw sw--b" />
                      <span className="lrow__n">
                        Essay planning
                        <small>2 students · English Writing</small>
                      </span>
                      <span className="lrow__s">
                        <span className="mini-btn">
                          <svg className="ico" style={{ width: "13px", height: "13px" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="m16 13 5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.5L16 10.5" />
                            <rect x="2" y="6" width="14" height="12" rx="2" />
                          </svg>
                          Join
                        </span>
                        <span className="chip chip--info">Planned</span>
                      </span>
                    </div>
                    <div className="lrow">
                      <span className="lrow__t">
                        4:00 PM
                        <small>5:00 PM</small>
                      </span>
                      <i className="sw sw--a" />
                      <span className="lrow__n">
                        Forces and motion
                        <small>1 student · Physics Foundations</small>
                      </span>
                      <span className="lrow__s">
                        <span className="mini-btn">
                          <svg className="ico" style={{ width: "13px", height: "13px" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="m16 13 5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.5L16 10.5" />
                            <rect x="2" y="6" width="14" height="12" rx="2" />
                          </svg>
                          Join
                        </span>
                        <span className="chip chip--info">Planned</span>
                      </span>
                    </div>
                  </div>
                  <div className="card">
                    <div className="card__h">
                      <span>
                        This week
                        <small>23 to 29 November</small>
                      </span>
                      <a>All lessons ›</a>
                    </div>
                    <div className="week">
                      <span>
                        Mon
                        <b>23</b>
                      </span>
                      <span>
                        Tue
                        <b>24</b>
                        <i />
                      </span>
                      <span className="on">
                        Wed
                        <b>25</b>
                        <i />
                      </span>
                      <span>
                        Thu
                        <b>26</b>
                        <i />
                      </span>
                      <span>
                        Fri
                        <b>27</b>
                        <i />
                      </span>
                      <span>
                        Sat
                        <b>28</b>
                      </span>
                      <span>
                        Sun
                        <b>29</b>
                        <i />
                      </span>
                    </div>
                  </div>
                </div>
                <div className="asidep">
                  <div className="card attn">
                    <div className="card__h">
                      <span>Needs attention</span>
                    </div>
                    <div className="na">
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
                    <div className="na">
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
                    <div className="na">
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
                  <div className="card sum">
                    <div className="card__h">
                      <span>Suggestions</span>
                    </div>
                    <div className="sugg">
                      <p>
                        Factorising has been
                        {" "}
                        <b>Needs work</b>
                        {" "}
                        for Casey in the last two lessons. Make it the topic of Monday&apos;s lesson?
                      </p>
                      <a>From the summaries of 20 and 24 Nov</a>
                      <div className="share">
                        <span className="mini-btn mini-btn--primary">Use this</span>
                        <span className="mini-btn">Not now</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="app2" aria-hidden="true">
                <div className="cls">
                  <div className="tools-p">
                    <span className="tp-h">
                      Lesson tools
                      <span className="mini-btn" style={{ height: "24px" }}>Invite</span>
                    </span>
                    <div className="tp-card">
                      <span className="rec">
                        <i className="g" />
                        Running ·
                        {" "}
                        <span id="h-run">0 min</span>
                      </span>
                      <small>Cell structure · 11:00 AM to 12:00 PM</small>
                      <span className="rec">
                        <i />
                        Recording
                      </span>
                      <span className="tp-link">Lesson plan ›</span>
                      <span className="tp-link">Last lesson ›</span>
                      <span className="tp-link">Notes ›</span>
                      <span className="tp-end">End lesson</span>
                    </div>
                    <span className="t-eye" style={{ fontSize: "11.5px", marginTop: "4px" }}>Students</span>
                    <div className="who" data-s="0">
                      <span>Chidi Okafor</span>
                      <span className="swap">
                        <span className="chip chip--n a">Not here yet</span>
                        <span className="chip chip--ok b">In the lesson</span>
                      </span>
                    </div>
                    <div className="who" data-s="1">
                      <span>Ngozi Eze</span>
                      <span className="swap">
                        <span className="chip chip--n a">Not here yet</span>
                        <span className="chip chip--ok b">In the lesson</span>
                      </span>
                    </div>
                    <div className="who" data-s="2">
                      <span>Ada Bello</span>
                      <span className="swap">
                        <span className="chip chip--n a">Not here yet</span>
                        <span className="chip chip--ok b">In the lesson</span>
                      </span>
                    </div>
                    <div className="who" data-s="3">
                      <span>Tobi Adeyemi</span>
                      <span className="swap">
                        <span className="chip chip--n a">Not here yet</span>
                        <span className="chip chip--ok b">In the lesson</span>
                      </span>
                    </div>
                    <div className="who" data-s="4">
                      <span>Emeka Musa</span>
                      <span className="swap">
                        <span className="chip chip--n a">Not here yet</span>
                        <span className="chip chip--ok b">In the lesson</span>
                      </span>
                    </div>
                  </div>
                  <div className="cls__room">
                    <div className="tile here speaking">
                      <span className="av av--1">AT</span>
                      <span>Alex Thompson</span>
                    </div>
                    <div className="tile" data-t="0">
                      <span className="av av--2">CO</span>
                      <span>Chidi Okafor</span>
                    </div>
                    <div className="tile" data-t="1">
                      <span className="av av--3">NE</span>
                      <span>Ngozi Eze</span>
                    </div>
                    <div className="tile" data-t="2">
                      <span className="av av--4">AB</span>
                      <span>Ada Bello</span>
                    </div>
                    <div className="tile" data-t="3">
                      <span className="av av--2">TA</span>
                      <span>Tobi Adeyemi</span>
                    </div>
                    <div className="tile" data-t="4">
                      <span className="av av--3">EM</span>
                      <span>Emeka Musa</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            {" "}
            <svg className="cursor" id="cursor" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 2.5 19.5 11l-6.6 1.7L9.8 19z" fill="#1A1C2A" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
          </div>
        </div>
      </div>
    </section>
  );
}
