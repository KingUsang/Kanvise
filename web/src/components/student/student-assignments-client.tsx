"use client";

import { formatDeadline } from "@/lib/format-deadline";
import { CalendarDays, CheckCircle2, Download, FileText, Search, Send, UploadCloud, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/dialog";
import { getApiUrl } from "@/config/api";
import { authenticatedApiFetch } from "@/lib/authenticated-fetch";
import { useActiveAccountId } from "@/lib/account-preference";
import type { StudentAssignment } from "@/lib/student-assignments";
import { fetchAllPages } from "@/lib/fetch-all-pages";
import { uploadFileWithProgress } from "@/lib/upload-with-progress";

type Status = "all" | "pending" | "submitted" | "graded" | "overdue";
const allowedTypes = ["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.presentationml.presentation", "image/jpeg", "image/png"];

const DESKTOP_QUERY = "(min-width: 1024px)";

function useIsDesktop() {
  return useSyncExternalStore(
    (notify) => {
      if (typeof window.matchMedia !== "function") return () => {};
      const query = window.matchMedia(DESKTOP_QUERY);
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => typeof window.matchMedia !== "function" || window.matchMedia(DESKTOP_QUERY).matches,
    () => true,
  );
}

export function assignmentStatus(item: StudentAssignment, now = Date.now()): Exclude<Status, "all"> {
  if (item.submission?.score !== null && item.submission?.score !== undefined) return "graded";
  if (item.submission) return "submitted";
  return new Date(item.deadline_at).getTime() < now ? "overdue" : "pending";
}

function dateTime(value: string) { return formatDeadline(value); }

function responseErrorMessage(response: Response, body: any) {
  if (typeof body?.error === "string" && body.error) return body.error;
  if (response.status === 401) return "Your session has ended. Please sign in again.";
  return "Could not load assignments";
}

function safeQueryErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message === "Your session has ended. Please sign in again."
    ? error.message
    : fallback;
}

export function StudentAssignmentsClient({ assignments: seededAssignments }: { assignments?: StudentAssignment[] } = {}) {
  const queryClient = useQueryClient();
  const activeAccountId = useActiveAccountId();
  const assignmentsQuery = useQuery<StudentAssignment[]>({
    queryKey: ["student-assignments", activeAccountId],
    initialData: seededAssignments,
    queryFn: async () => {
      return fetchAllPages<StudentAssignment>(
        (page) => authenticatedApiFetch(`${getApiUrl()}/assignments/me?page=${page}&page_size=100`, { cache: "no-store" }),
        "Could not load assignments",
        (response, body) => responseErrorMessage(response, body),
      );
    },
  });
  const assignments = assignmentsQuery.data ?? [];
  // Opening this page should show the assignment list first. On small screens a
  // selected assignment is presented as a full-screen sheet, so selecting the
  // first item here made that sheet appear as soon as the page loaded.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("all");
  const [search, setSearch] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const selected = assignments.find((item) => item.id === selectedId) || null;
  const selectAssignment = (id: string | null) => {
    setSelectedId(id);
    setFile(null);
    setUploadPct(null);
    if (inputRef.current) inputRef.current.value = "";
  };
  const isDesktop = useIsDesktop();
  // Clock state so an open page flips pending work to overdue when a deadline passes.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const current = Date.now();
    const upcoming = assignments.filter((item) => !item.submission).map((item) => new Date(item.deadline_at).getTime()).filter((time) => time > current);
    if (!upcoming.length) return;
    // Cap below the 32-bit setTimeout limit; the timer re-arms after each tick.
    const delay = Math.min(Math.min(...upcoming) - current + 250, 2_000_000_000);
    const timer = setTimeout(() => setNow(Date.now()), delay);
    return () => clearTimeout(timer);
  }, [assignments, now]);
  const visible = useMemo(() => assignments.filter((item) => {
    if (status !== "all" && assignmentStatus(item, now) !== status) return false;
    const query = search.trim().toLowerCase();
    return !query || item.title.toLowerCase().includes(query) || item.course?.name.toLowerCase().includes(query);
  }), [assignments, search, status, now]);

  function chooseFile(next: File | null) {
    if (!next) return setFile(null);
    if (!allowedTypes.includes(next.type)) return toast.error("Choose a PDF, Word, PowerPoint, JPG, or PNG file.");
    if (next.size > 50 * 1024 * 1024) return toast.error("Your file must be 50MB or smaller.");
    setFile(next);
  }

  async function submitAssignment() {
    if (!selected || !file) return;
    setSubmitting(true);
    setUploadPct(0);
    try {
      const requestInit = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entity_type: "submission", assignment_id: selected.id, file_name: file.name, content_type: file.type || "application/octet-stream", file_size_bytes: file.size }) };
      const presign = await authenticatedApiFetch(`${getApiUrl()}/storage/presign/upload`, requestInit);
      const presignBody = await presign.json().catch(() => null);
      if (!presign.ok || !presignBody?.data?.presigned_url) throw new Error(presignBody?.error || "Could not prepare your upload.");
      await uploadFileWithProgress(presignBody.data.presigned_url, file, (pct) => setUploadPct(pct));
      setUploadPct(null);
      const response = await authenticatedApiFetch(`${getApiUrl()}/assignments/${selected.id}/submit`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ file_key: presignBody.data.file_key, file_name: file.name, file_type: file.type || "application/octet-stream", file_size_bytes: file.size }) });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Could not submit your assignment.");
      queryClient.setQueryData<StudentAssignment[]>(["student-assignments", activeAccountId], (items = []) => items.map((item) => item.id === selected.id ? { ...item, submission: body.data } : item));
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      toast.success("Assignment submitted successfully.");
    } catch (error) {
      toast.error(safeQueryErrorMessage(error, "Could not submit your assignment. Please try again."));
    } finally { setSubmitting(false); setUploadPct(null); }
  }

  if (assignmentsQuery.isPending) return <div className="mx-auto max-w-[1440px] px-4 py-10 text-center text-sm text-[#716c76]">Loading assignments…</div>;
  if (assignmentsQuery.isError && !assignmentsQuery.data) return <div className="mx-auto max-w-[1440px] px-4 py-10 text-center text-sm text-red-800" role="alert"><p>{safeQueryErrorMessage(assignmentsQuery.error, "Could not load assignments. Please try again.")}</p><button type="button" onClick={() => void assignmentsQuery.refetch()} className="mt-4 rounded-lg bg-[#2e2877] px-4 py-2 font-medium text-white">Try again</button></div>;
  const assignmentDetail = selected ? <><button type="button" onClick={() => selectAssignment(null)} className="float-right inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg lg:hidden" aria-label="Close assignment"><X /></button><p className="text-xs font-medium uppercase tracking-wide text-[#994704]">{selected.course?.name || "Subject"}</p><h2 className="mt-2 pr-10 text-2xl font-medium">{selected.title}</h2><p className="mt-2 text-sm text-[#716c76]">Due {dateTime(selected.deadline_at)}</p><div className="mt-6 border-t border-[#eeeae6] pt-5"><h3 className="font-medium">Assignment question(s)</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#5f5964]">{selected.description}</p></div>{selected.attachment_download_url && <a href={selected.attachment_download_url} target="_blank" rel="noreferrer" className="mt-5 flex items-center justify-between rounded-xl bg-[#f3f0ed] p-4 text-sm font-medium text-[#2e2877]"><span className="flex min-w-0 items-center gap-2"><FileText size={18} /><span className="truncate">{selected.attachment_file_name || "Supporting material"}</span></span><Download size={17} /></a>}
        {selected.submission ? <div className="mt-6 rounded-2xl border border-[#d9e9df] bg-[#f5fbf7] p-5"><div className="flex items-center gap-2 font-medium text-[#267045]"><CheckCircle2 size={19} />{selected.submission.score !== null ? "Graded" : "Submitted"}</div><p className="mt-2 text-sm text-[#5f5964]">Sent {dateTime(selected.submission.submitted_at)}{selected.submission.is_late ? " · Submitted late" : ""}</p>{selected.submission.score !== null && <p className="mt-4 text-3xl font-medium text-[#2e2877]">{selected.submission.score} marks</p>}{selected.submission.feedback && <div className="mt-4 border-t border-[#d9e9df] pt-4"><p className="text-xs font-medium uppercase tracking-wide text-[#716c76]">Tutor feedback</p><p className="mt-2 text-sm leading-6">{selected.submission.feedback}</p></div>}{selected.submission.download_url && <a href={selected.submission.download_url} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-[#2e2877]"><Download size={16} />Download my submission</a>}</div> : <div className="mt-6"><h3 className="font-medium">Submit your work</h3><input ref={inputRef} type="file" className="hidden" accept=".pdf,.docx,.pptx,.jpg,.jpeg,.png" onChange={(event) => { chooseFile(event.target.files?.[0] || null); event.target.value = ""; }} /><button type="button" onClick={() => inputRef.current?.click()} className="mt-3 flex w-full flex-col items-center rounded-2xl border-2 border-dashed border-[#cfc8d2] px-5 py-8 text-center hover:border-[#2e2877]"><UploadCloud className="text-[#2e2877]" /><span className="mt-2 text-sm font-medium">{file ? file.name : "Choose your assignment file"}</span><span className="mt-1 text-xs text-[#77727e]">PDF, Word, PowerPoint, JPG or PNG · up to 50MB</span></button><button type="button" disabled={!file || submitting} onClick={submitAssignment} className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#2e2877] px-5 py-3 text-sm font-medium text-white hover:bg-[#241f60] disabled:cursor-not-allowed disabled:opacity-50"><Send size={17} />{submitting ? (uploadPct !== null ? `Uploading ${uploadPct}%…` : "Submitting…") : "Submit assignment"}</button></div>}</> : null
  return <div className="mx-auto max-w-[1440px] px-4 py-7 pb-24 sm:px-6 lg:px-10 lg:py-10">
    <header><p className="text-sm font-medium text-[#994704]">Coursework</p><h1 className="mt-1 text-2xl font-medium tracking-tight sm:text-3xl">Assignments</h1><p className="mt-2 text-sm text-[#716c76]">Review the question, submit your work, and see feedback from your tutors.</p></header>
    {assignmentsQuery.isError && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="status"><span>Refresh failed; showing your last loaded assignments.</span><button type="button" onClick={() => void assignmentsQuery.refetch()} className="ml-3 font-medium underline">Retry</button></div>}
    <div className="mt-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"><div role="group" aria-label="Filter assignments by status" className="grid grid-cols-3 gap-1 rounded-xl bg-[#eeeae6] p-1 sm:flex">{(["all", "pending", "submitted", "graded", "overdue"] as Status[]).map((item) => <button type="button" key={item} aria-pressed={status === item} onClick={() => setStatus(item)} className={`min-h-10 min-w-0 rounded-lg px-2 py-2 text-xs font-medium capitalize sm:px-4 sm:text-sm ${status === item ? "bg-white text-[#2e2877] shadow-sm" : "text-[#716c76]"}`}>{item}</button>)}</div><label className="relative block lg:w-80"><Search className="absolute left-3 top-3 text-[#8b858f]" size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by title or subject" className="w-full rounded-xl border border-[#ddd7d2] bg-white py-2.5 pl-10 pr-3 text-sm outline-none focus:border-[#2e2877]" /></label></div>
    <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(300px,0.85fr)_minmax(420px,1.4fr)]">
      <section className="space-y-3">{visible.length ? visible.map((item) => { const current = assignmentStatus(item, now); return <button key={item.id} onClick={() => selectAssignment(item.id)} className={`w-full rounded-2xl border bg-white p-4 text-left transition ${selectedId === item.id ? "border-[#2e2877] shadow-sm" : "border-[#e5e1dd] hover:border-[#bcb5c1]"}`}><div className="flex items-start justify-between gap-3"><span className="text-[10px] font-medium uppercase tracking-wide text-[#994704]">{item.course?.name || "Subject"}</span><span className={`rounded-full px-2 py-1 text-[10px] font-medium uppercase ${current === "graded" ? "bg-[#e7f4ec] text-[#267045]" : current === "submitted" ? "bg-[#eeeafe] text-[#2e2877]" : current === "overdue" ? "bg-[#fde8e4] text-[#a43522]" : "bg-[#f7eadc] text-[#994704]"}`}>{current}</span></div><h2 className="mt-2 font-medium">{item.title}</h2><p className="mt-3 flex items-center gap-1.5 text-xs text-[#716c76]"><CalendarDays size={13} />Due {dateTime(item.deadline_at)}</p></button>; }) : <div className="rounded-2xl border border-[#e5e1dd] bg-white py-12 text-center"><FileText className="mx-auto text-[#aaa4ad]" /><p className="mt-3 font-medium">No assignments found</p><p className="mt-1 text-sm text-[#716c76]">Try another filter or search.</p></div>}</section>
      {selected ? (isDesktop
        ? <section className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto rounded-2xl border border-[#e5e1dd] bg-white p-6">{assignmentDetail}</section>
        : <Dialog className="fixed inset-0 z-50 overflow-y-auto bg-[#f8f7f5]" panelClassName="min-h-full p-4 outline-none" label={selected.title} onClose={() => selectAssignment(null)}>{assignmentDetail}</Dialog>) : <section className="hidden rounded-2xl border border-[#e5e1dd] bg-white p-8 text-center lg:block"><FileText className="mx-auto text-[#aaa4ad]" /><p className="mt-3 font-medium">Choose an assignment</p><p className="mt-1 text-sm text-[#716c76]">Its question(s) and submission area will appear here.</p></section>}
    </div>
  </div>;
}
