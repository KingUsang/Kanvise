import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { CheckoutButton } from "../../../components/public/checkout-button";
import { requireServerAccessToken } from "@/lib/server-session";
import { serverAccountContextHeaders } from "@/lib/server/server-account";
import { ACCOUNT_SELECTION_REQUIRED, accountPickerHref } from "@/lib/account-cookie";

async function getProgramme(slug: string) {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL;
  const res = await fetch(`${apiUrl}/public/programmes/${slug}`, {
    next: { revalidate: 60 },
  });

  if (!res.ok) {
    if (res.status === 404) return null;
    throw new Error("Failed to fetch programme");
  }

  const json = await res.json();
  return json.data;
}

async function getDraftPreview(programmeId: string, schoolSlug: string, returnPath: string) {
  const [token, accountHeaders] = await Promise.all([requireServerAccessToken(), serverAccountContextHeaders()]);
  const apiUrl = process.env.NEXT_PUBLIC_API_URL;
  const headers = { ...accountHeaders, Authorization: `Bearer ${token}` };
  const [programmeResponse, schoolResponse] = await Promise.all([
    fetch(`${apiUrl}/programmes/${programmeId}`, { headers, cache: "no-store" }),
    fetch(`${apiUrl}/schools/me`, { headers, cache: "no-store" }),
  ]);
  if (!programmeResponse.ok || !schoolResponse.ok) {
    const codes = await Promise.all([programmeResponse, schoolResponse].map(response => response.ok ? null : response.json().then(body => body?.code).catch(() => null)));
    if (codes.includes(ACCOUNT_SELECTION_REQUIRED)) redirect(accountPickerHref(returnPath));
    return null;
  }
  const [programmeBody, schoolBody] = await Promise.all([programmeResponse.json(), schoolResponse.json()]);
  if (schoolBody.data?.slug !== schoolSlug || programmeBody.data?.is_published) return null;
  return {
    programme: programmeBody.data,
    school: schoolBody.data,
    sub_programmes: [],
    courses: programmeBody.data.courses || [],
    tutors: [],
  };
}

export default async function ProgrammePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; programmeSlug: string }>;
  searchParams: Promise<{ preview?: string }>;
}) {
  const { school: schoolSlug, programmeSlug } = await params;
  const { preview } = await searchParams;
  const isDraftPreview = Boolean(preview);
  const data = isDraftPreview
    ? await getDraftPreview(preview!, schoolSlug, `/${encodeURIComponent(schoolSlug)}/${encodeURIComponent(programmeSlug)}?preview=${encodeURIComponent(preview!)}`)
    : await getProgramme(programmeSlug);

  if (!data) notFound();

  const { programme, school, sub_programmes = [], courses = [], tutors = [] } = data;
  const directCourses = courses.filter((course: any) => !course.sub_programme_id);
  const price = Number(programme.price || 0);
  const itemCount = courses.length;
  const currency = programme.currency || "NGN";
  const isFree = price === 0;
  const formatPrice = (value: number) => value === 0 ? "Free" : new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(value);

  return (
    <div className="min-h-screen bg-[#fbf9f8] text-[#1b1c1c]">
      <header className="sticky top-0 z-40 border-b border-[#e4e2e1] bg-[#fbf9f8]/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 lg:px-8">
          <Link href={`/${schoolSlug}`} className="flex min-h-11 items-center gap-2 text-sm font-medium text-[#2e2877]">
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">arrow_back</span>
            {school?.logo_url ? (
              <img src={school.logo_url} alt="" className="h-7 w-7 rounded object-contain" />
            ) : (
              <span className="flex h-7 w-7 items-center justify-center rounded bg-[#2e2877] text-[10px] font-medium text-white">
                {(school?.name || "K").slice(0, 2).toUpperCase()}
              </span>
            )}
            <span>{school?.name || "All classes"}</span>
          </Link>
          {isDraftPreview ? <span className="rounded-lg bg-[#f0efff] px-4 py-2 text-sm font-medium text-[#2e2877]">Draft preview</span> : <Link href="#enrol" className="inline-flex min-h-11 items-center rounded-lg bg-[#2e2877] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#241f60]">
            Join programme
          </Link>}
        </div>
      </header>

      <main>
        <section className="border-b border-[#e4e2e1] bg-white">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 lg:grid-cols-[1fr_360px] lg:px-8 lg:py-16">
            <div className="max-w-3xl">
              <p className="mb-4 text-xs font-medium uppercase tracking-[0.16em] text-[#994704]">Class</p>
              {isDraftPreview && <p className="mb-4 inline-flex rounded-full bg-[#f0efff] px-3 py-1 text-xs font-medium text-[#2e2877]">Private draft preview — learners cannot see this yet</p>}
              <h1 className="max-w-3xl text-4xl font-medium leading-tight tracking-[-0.03em] text-[#2e2877] md:text-5xl">
                {programme.name}
              </h1>
              {programme.thumbnail_url && (
                <img
                  src={programme.thumbnail_url}
                  alt=""
                  className="mt-6 aspect-[16/6] w-full max-w-2xl rounded-lg border border-[#e4e2e1] object-cover"
                />
              )}
              {programme.description && (
                <p className="mt-6 max-w-2xl text-lg leading-8 text-[#474551]">{programme.description}</p>
              )}
              <div className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm text-[#474551]">
                {itemCount > 0 && (
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className="material-symbols-outlined text-[19px] text-[#994704]">menu_book</span>
                    {itemCount} {itemCount === 1 ? "subject" : "subjects"}
                  </span>
                )}
                {tutors.length > 0 && (
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className="material-symbols-outlined text-[19px] text-[#994704]">person</span>
                    {tutors.length} {tutors.length === 1 ? "instructor" : "instructors"}
                  </span>
                )}
              </div>
            </div>

            <aside id="enrol" className="h-fit rounded-xl border border-[#c8c5d2] bg-[#fbf9f8] p-6 shadow-sm lg:sticky lg:top-24">
              <p className="text-sm font-medium text-[#474551]">{isFree ? "Free class" : "Class fee"}</p>
              <p className="mt-2 text-3xl font-medium text-[#2e2877]">{formatPrice(price)}</p>
              <div className="my-6 border-t border-[#e4e2e1]" />
              {isDraftPreview ? <p className="text-sm leading-6 text-[#474551]">This is how the enrolment page will look after you publish. Enrolment is disabled while it remains a draft.</p> : <><CheckoutButton
                schoolSlug={schoolSlug}
                programmeId={programme.id}
                price={price}
                programmeSlug={programmeSlug}
              /><p className="mt-3 text-center text-xs leading-5 text-[#6a6874]">
                {isFree ? "Create a student account or sign in to join." : "You’ll be asked to sign in or create a student account before payment."}
              </p></>}
            </aside>
          </div>
        </section>

        <div className="mx-auto grid max-w-6xl gap-12 px-5 py-12 lg:grid-cols-[1fr_300px] lg:px-8 lg:py-16">
          <div>
            {itemCount > 0 && (
              <section id="curriculum">
                <div className="mb-6 flex items-end justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#994704]">Curriculum</p>
                    <h2 className="mt-2 text-2xl font-medium text-[#2e2877]">Subjects included</h2>
                  </div>
                  <span className="text-sm text-[#6a6874]">{itemCount} {itemCount === 1 ? "subject" : "subjects"}</span>
                </div>

                <div className="divide-y divide-[#e4e2e1] rounded-xl border border-[#e4e2e1] bg-white">
                  {directCourses.map((course: any) => (
                    <div key={`course-${course.id}`} className="flex gap-4 p-5">
                      <span aria-hidden="true" className="material-symbols-outlined mt-0.5 text-[#994704]">play_lesson</span>
                      <div className="min-w-0">
                        <h3 className="font-medium text-[#1b1c1c]">{course.name}</h3>
                        {course.description && <p className="mt-1 text-sm leading-6 text-[#6a6874]">{course.description}</p>}
                      </div>
                    </div>
                  ))}
                  {/* Sub-programme Subjects are listed without their section name (DEV-SUB-006). */}
                  {sub_programmes.map((sub: any) => sub.courses?.map((course: any) => (
                    <div key={`course-${course.id}`} className="flex gap-4 p-5">
                      <span aria-hidden="true" className="material-symbols-outlined mt-0.5 text-[#994704]">play_lesson</span>
                      <div className="min-w-0">
                        <h3 className="font-medium text-[#1b1c1c]">{course.name}</h3>
                        {course.description && <p className="mt-1 text-sm leading-6 text-[#6a6874]">{course.description}</p>}
                      </div>
                    </div>
                  )))}
                </div>
              </section>
            )}

            {tutors.length > 0 && (
              <section id="tutor" className="mt-14 border-t border-[#e4e2e1] pt-10">
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#994704]">Instructor</p>
                <div className="mt-4 grid gap-6 sm:grid-cols-2">
                  {tutors.map((tutor: any) => (
                    <div key={tutor.id} className="flex items-start gap-4">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#2e2877] text-sm font-medium text-white">
                        {tutor.profile_photo_url ? <img src={tutor.profile_photo_url} alt="" className="h-full w-full object-cover" /> : `${tutor.first_name?.[0] || ""}${tutor.last_name?.[0] || ""}`}
                      </div>
                      <div>
                        <h2 className="text-xl font-medium text-[#2e2877]">{tutor.first_name} {tutor.last_name}</h2>
                        {tutor.bio && <p className="mt-2 leading-7 text-[#474551]">{tutor.bio}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          <aside className="hidden lg:block">
            <div className="sticky top-24 border-l border-[#e4e2e1] pl-6">
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#6a6874]">On this page</p>
              <nav className="mt-4 space-y-3 text-sm">
                {itemCount > 0 && <a href="#curriculum" className="block text-[#474551] hover:text-[#2e2877]">Subjects included</a>}
                {tutors.length > 0 && <a href="#tutor" className="block text-[#474551] hover:text-[#2e2877]">Instructor</a>}
                {!isDraftPreview && <a href="#enrol" className="block font-medium text-[#994704]">Join class</a>}
              </nav>
            </div>
          </aside>
        </div>
      </main>

      <footer className="border-t border-[#e4e2e1] bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-8 text-sm text-[#6a6874] sm:flex-row sm:items-center sm:justify-between lg:px-8">
          <span>{school?.name || "Kanvise"}</span>
          <Link href={`/${schoolSlug}`} className="hover:text-[#2e2877]">View all classes</Link>
        </div>
      </footer>
    </div>
  );
}
