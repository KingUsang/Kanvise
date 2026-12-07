import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { CheckoutButton } from "../../../../components/public/checkout-button";

async function getCourse(slug: string) {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL;
  const res = await fetch(`${apiUrl}/public/courses/${slug}`, {
    next: { revalidate: 60 }
  });
  if (!res.ok) {
    if (res.status === 404) return null;
    throw new Error("Failed to fetch subject");
  }
  const json = await res.json();
  return json.data;
}

export default async function CourseMarketingPage({ params }: { params: Promise<{ school: string, slug: string }> }) {
  const resolvedParams = await params;
  const data = await getCourse(resolvedParams.slug);
  
  if (!data) {
    notFound();
  }

  const { course, school, tutor } = data;

  return (
    <div className="bg-background text-on-surface font-body-md overflow-x-clip min-h-screen scroll-smooth">
      <style dangerouslySetInnerHTML={{ __html: `
        .material-symbols-outlined {
            font-variation-settings: 'FILL' 0, 'wght' 400, 'GRAD' 0, 'opsz' 24;
        }
        .glass-card {
            background: rgba(255, 255, 255, 0.95);
            backdrop-filter: blur(10px);
            border: 1px solid #C2B59B;
        }
        .industrial-shadow {
            box-shadow: 0px 4px 20px rgba(61, 61, 61, 0.08);
        }
        .gradient-overlay {
            background: linear-gradient(135deg, rgba(46, 40, 119, 0.95) 0%, rgba(24, 13, 98, 0.8) 100%);
        }
      ` }} />
      {/* Top AppBar */}
      <header className="bg-surface sticky top-0 z-50 border-b border-outline-variant shadow-sm flex justify-between items-center h-20 px-6 md:px-margin-desktop">
        <div className="flex items-center gap-3">
          <Link href={`/${resolvedParams.school}`} className="flex min-h-11 items-center gap-2 hover:opacity-80 transition">
            <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant">arrow_back</span>
            <span className="font-headline-md text-headline-md font-medium text-primary">Kanvise</span>
          </Link>
        </div>
        <div className="flex items-center gap-4 sm:gap-6">
          <nav className="hidden lg:flex gap-8 items-center">
            <a className="text-on-surface-variant font-medium hover:text-primary transition-colors" href="#benefits">Included</a>
            {tutor && <a className="text-on-surface-variant font-medium hover:text-primary transition-colors" href="#tutor">The Tutor</a>}
            <a className="text-on-surface-variant font-medium hover:text-primary transition-colors" href="#enroll">Pricing</a>
          </nav>
          <Link href="/auth/login" className="inline-flex min-h-11 items-center px-2 text-sm font-medium text-on-surface-variant hover:text-primary">
            Sign in
          </Link>
          <a className="inline-flex min-h-11 items-center bg-[#2e2877] text-white px-5 py-2.5 rounded-lg text-sm font-medium hover:bg-[#241f60] transition-colors" href="#enroll">
            Enroll Now
          </a>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="relative min-h-[480px] lg:min-h-[640px] flex items-center overflow-hidden">
          <div className="absolute inset-0 z-0">
            <div className="w-full h-full" style={{ background: "linear-gradient(135deg, #2e2877 0%, #180d62 100%)" }}></div>
          </div>
          <div className="container mx-auto px-6 md:px-margin-desktop relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-10 py-14 lg:py-20">
            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <div className="inline-flex items-center gap-2 bg-white/10 border border-white/20 px-4 py-2 rounded-full w-fit">
                <span aria-hidden="true" className="material-symbols-outlined text-white" style={{ fontVariationSettings: "'FILL' 1" }}>school</span>
                <span className="text-white font-medium text-label-md tracking-wider uppercase">COURSE</span>
              </div>
              <h1 className="font-display-lg text-headline-lg-mobile md:text-display-lg text-white leading-tight">
                {course.name}
              </h1>
              <p className="font-body-lg text-body-lg text-primary-fixed max-w-xl">
                {course.description}
              </p>
              <div className="flex flex-col sm:flex-row gap-4 pt-2">
                <a className="bg-white text-[#2e2877] min-h-12 px-8 py-3.5 rounded-xl font-headline-sm text-headline-sm flex items-center justify-center gap-2 hover:bg-white/90 transition-all shadow-xl group" href="#enroll">
                  Secure Your Seat
                  <span aria-hidden="true" className="material-symbols-outlined group-hover:translate-x-1 transition-transform">arrow_forward</span>
                </a>
              </div>
            </div>
            <div className="lg:col-span-5 flex items-center justify-center">
              <div className="glass-card p-8 rounded-2xl w-full max-w-md industrial-shadow relative">
                <div className="space-y-6">
                  <div className="space-y-2">
                    <p className="text-on-surface-variant font-label-md uppercase tracking-widest">Enrolment Fee</p>
                    <div className="flex items-baseline gap-2">
                      <span className="text-primary font-display-lg text-4xl">
                        {Number(course.price) === 0
                          ? "Free"
                          : new Intl.NumberFormat("en-NG", { style: "currency", currency: course.currency || "NGN", maximumFractionDigits: 0 }).format(Number(course.price))}
                      </span>
                    </div>
                  </div>
                  <div className="h-px bg-outline-variant"></div>
                  <ul className="space-y-4">
                    <li className="flex gap-3">
                      <span aria-hidden="true" className="material-symbols-outlined text-primary">check_circle</span>
                      <span className="text-on-surface">Full access to course materials</span>
                    </li>
                    <li className="flex gap-3">
                      <span aria-hidden="true" className="material-symbols-outlined text-primary">check_circle</span>
                      <span className="text-on-surface">Join interactive live lessons</span>
                    </li>
                    <li className="flex gap-3">
                      <span aria-hidden="true" className="material-symbols-outlined text-primary">check_circle</span>
                      <span className="text-on-surface">Access to recorded lessons</span>
                    </li>
                  </ul>
                  <a className="w-full min-h-12 bg-[#2e2877] text-white py-3.5 rounded-xl font-medium flex items-center justify-center gap-2 hover:bg-[#241f60] transition-colors" href="#enroll">
                    Get Started Now
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Value Proposition / Bento Grid */}
        <section className="py-20 bg-white" id="benefits">
          <div className="container mx-auto px-6 md:px-margin-desktop">
            <div className="text-center max-w-3xl mx-auto mb-14 space-y-4">
              <h2 className="font-headline-lg text-headline-lg text-primary">What&apos;s included in this course</h2>
              <p className="text-on-surface-variant text-body-lg">Live lessons, study resources, and practice quizzes together in one place.</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="p-8 border border-outline-variant rounded-2xl hover:border-primary transition-colors group">
                <div className="w-14 h-14 bg-primary-container/10 rounded-xl flex items-center justify-center mb-6">
                  <span aria-hidden="true" className="material-symbols-outlined text-primary text-3xl">video_chat</span>
                </div>
                <h3 className="font-headline-sm text-headline-sm text-primary mb-4">Live Interactive Lessons</h3>
                <p className="text-on-surface-variant leading-relaxed">Join scheduled live lessons, ask questions in real time, and review recordings afterwards.</p>
              </div>
              <div className="p-8 border border-outline-variant rounded-2xl hover:border-primary transition-colors group">
                <div className="w-14 h-14 bg-primary-container/10 rounded-xl flex items-center justify-center mb-6">
                  <span aria-hidden="true" className="material-symbols-outlined text-primary text-3xl">auto_stories</span>
                </div>
                <h3 className="font-headline-sm text-headline-sm text-primary mb-4">Course Materials</h3>
                <p className="text-on-surface-variant leading-relaxed">Access notes, worksheets, and study files shared by your tutor whenever you need them.</p>
              </div>
              <div className="p-8 border border-outline-variant rounded-2xl hover:border-primary transition-colors group">
                <div className="w-14 h-14 bg-primary-container/10 rounded-xl flex items-center justify-center mb-6">
                  <span aria-hidden="true" className="material-symbols-outlined text-primary text-3xl">quiz</span>
                </div>
                <h3 className="font-headline-sm text-headline-sm text-primary mb-4">Homework &amp; Quizzes</h3>
                <p className="text-on-surface-variant leading-relaxed">Practice between lessons with homework and quizzes, with feedback directly from your tutor.</p>
              </div>
            </div>
          </div>
        </section>

        {/* Tutor Bio Section */}
        {tutor && (
          <section className="py-20 bg-surface-container-low" id="tutor">
            <div className="container mx-auto px-6 md:px-margin-desktop">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
                <div className="relative">
                  <div className="aspect-square rounded-3xl overflow-hidden industrial-shadow bg-primary flex items-center justify-center">
                    <span className="text-9xl text-white font-medium uppercase">{`${tutor.first_name?.[0] || ""}${tutor.last_name?.[0] || ""}` || "T"}</span>
                  </div>
                  <div className="absolute -bottom-8 -right-8 bg-white p-6 rounded-2xl shadow-xl border border-outline-variant hidden md:block">
                    <div className="flex items-center gap-4">
                      <div className="bg-[#2e2877] text-white p-3 rounded-xl">
                        <span aria-hidden="true" className="material-symbols-outlined" style={{ fontVariationSettings: "'FILL' 1" }}>history_edu</span>
                      </div>
                      <div>
                        <p className="font-medium text-primary">Tutor</p>
                        <p className="text-xs text-on-surface-variant">Course tutor</p>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="space-y-6">
                  <span className="text-secondary font-medium tracking-widest uppercase">MEET YOUR TUTOR</span>
                  <h2 className="font-headline-lg text-headline-lg text-primary">{tutor.first_name} {tutor.last_name}</h2>
                  <p className="text-body-lg text-on-surface-variant leading-relaxed">
                    {tutor.bio || "Your tutor for this course."}
                  </p>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Enrollment Form & CTA */}
        <section className="py-20 bg-primary-container relative overflow-hidden" id="enroll">
          <div className="absolute inset-0 opacity-10 pointer-events-none">
            <div className="grid grid-cols-12 h-full">
              <div className="border-r border-white/20 h-full"></div>
              <div className="border-r border-white/20 h-full"></div>
              <div className="border-r border-white/20 h-full"></div>
              <div className="border-r border-white/20 h-full"></div>
              <div className="border-r border-white/20 h-full"></div>
              <div className="border-r border-white/20 h-full"></div>
            </div>
          </div>
          <div className="container mx-auto px-6 md:px-margin-desktop relative z-10">
            <div className="max-w-5xl mx-auto glass-card overflow-hidden rounded-3xl grid grid-cols-1 lg:grid-cols-2 shadow-2xl">
              <div className="bg-primary-container p-8 sm:p-12 text-white flex flex-col justify-between">
                <div className="space-y-6">
                  <h2 className="font-headline-lg text-headline-lg">Enrol in {course.name}</h2>
                  <p className="text-primary-fixed/80 text-body-md">Register today to secure your place. Access is granted immediately after confirmation.</p>
                  <div className="space-y-6 pt-6">
                    <div className="flex items-start gap-4">
                      <div className="bg-white/10 p-2 rounded-lg">
                        <span aria-hidden="true" className="material-symbols-outlined text-secondary-fixed-dim">mail_outline</span>
                      </div>
                      <div>
                        <p className="font-medium">Instant Access</p>
                        <p className="text-sm text-primary-fixed/60">You will get immediate access to the course after payment.</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-4">
                      <div className="bg-white/10 p-2 rounded-lg">
                        <span aria-hidden="true" className="material-symbols-outlined text-secondary-fixed-dim">lock</span>
                      </div>
                      <div>
                        <p className="font-medium">Secure Payment</p>
                        <p className="text-sm text-primary-fixed/60">Encrypted checkout via Paystack.</p>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="pt-12 flex items-center gap-6 opacity-60">
                  <span aria-hidden="true" className="material-symbols-outlined text-4xl">shield_locked</span>
                  <span aria-hidden="true" className="material-symbols-outlined text-4xl">security</span>
                  <span aria-hidden="true" className="material-symbols-outlined text-4xl">verified_user</span>
                </div>
              </div>
              <div className="p-8 sm:p-12 bg-white flex flex-col justify-center">
                <div className="space-y-6">
                  <div className="p-4 bg-surface-container-low rounded-xl border border-outline-variant">
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-on-surface-variant font-medium">Course fee:</span>
                      <span className="text-on-surface font-medium text-sm">One-time enrolment</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-primary font-medium">Total to Pay:</span>
                      <span className="text-primary font-medium text-2xl">
                        {Number(course.price) === 0
                          ? "Free"
                          : new Intl.NumberFormat("en-NG", { style: "currency", currency: course.currency || "NGN", maximumFractionDigits: 0 }).format(Number(course.price))}
                      </span>
                    </div>
                  </div>
                  
                  {/* Using the CheckoutButton exactly as requested, no custom form fields */}
                  <CheckoutButton 
                    schoolSlug={resolvedParams.school} 
                    courseId={course.id} 
                    price={course.price} 
                    programmeSlug={resolvedParams.slug}
                  />
                  
                  <p className="text-center text-xs text-on-surface-variant mt-4">
                    By continuing, you agree to our{" "}
                    <Link href="/terms" className="underline hover:text-primary">Terms of Service</Link>{" "}
                    and{" "}
                    <Link href="/privacy" className="underline hover:text-primary">Privacy Policy</Link>.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-primary-container py-16 text-white">
        <div className="container mx-auto px-6 md:px-margin-desktop">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-12">
            <div className="col-span-1 md:col-span-2 space-y-6">
              <span className="font-headline-md text-headline-md font-medium">Kanvise</span>
              <p className="text-primary-fixed/80 max-w-sm text-body-md">
                Everything for your tutoring in one place: live lessons, notes, homework, and quizzes.
              </p>
            </div>
            
            <div className="space-y-4">
              <h4 className="font-medium text-white tracking-widest uppercase text-sm">Quick Links</h4>
              <ul className="space-y-3 text-primary-fixed/80">
                <li><Link className="hover:text-secondary transition-colors" href={`/${resolvedParams.school}`}>All classes</Link></li>
                <li><Link className="hover:text-secondary transition-colors" href="/auth/login">Student Sign in</Link></li>
              </ul>
            </div>
          </div>
          
          <div className="mt-16 pt-8 border-t border-white/20 flex flex-col md:flex-row justify-between items-center gap-4 text-sm text-primary-fixed/60">
            <p>© {new Date().getFullYear()} Kanvise. All rights reserved.</p>
            <div className="flex gap-6">
              <Link className="hover:text-white transition-colors" href="/privacy">Privacy Policy</Link>
              <Link className="hover:text-white transition-colors" href="/terms">Terms of Service</Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
