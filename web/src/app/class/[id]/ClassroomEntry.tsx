"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { accountContextHeaders } from "@/lib/account-preference";
import { accountScopedFetch } from "@/lib/authenticated-fetch";
import { ApiRequestError } from "@/lib/api-request";
import {
  chooseAdminMode, closeWithoutSummary, fetchClassroomAttendance, fetchClassroomState, fetchStudentState, restartLesson, sendConcern, startLesson,
  type LessonAttendance, type RoomToken, type StaffClassroomState, type StudentLinkState,
} from "@/lib/classroom-api";
import { fetchLesson, type LessonDetail } from "@/lib/lessons-api";
import { toast } from "@/lib/toast";
import AdminJoinDialog from "./AdminJoinDialog";
import LessonTools from "./LessonTools";
import { markLessonMissed } from "@/lib/lesson-summary-api";
import { StudentLessonEnded, TutorLessonEnded, type TutorEndedView } from "./LessonEnded";
import OutOfRoom from "./OutOfRoom";
import PlugNmeetClassroom from "./PlugNmeetClassroom";
import PreEntry, { type PreEntryLesson, type PreEntryView } from "./PreEntry";
import StudentWaiting, { type StudentWaitingView } from "./StudentWaiting";
import { useLessonTools, type ToolsRole } from "./useLessonTools";
import { track } from "@/lib/analytics/posthog-client";
import { lessonLinkFor } from "@/lib/lesson-link-return";

const RETRY_MS = 4_000;
const STUDENT_POLL_MS = 5_000;
const ENDED_POLL_MS = 20_000;

type Who = "unknown" | "staff" | "student";
type Load = "loading" | "offline" | "unavailable" | "not_found" | "ready";

function adminLine(admins: Array<{ name: string; mode: "lead" | "watch" }>) {
  return admins.map((item) => (item.mode === "watch" ? `${item.name} (admin) is watching` : `${item.name} (admin) is leading`)).join(". ") || null;
}

/**
 * The page behind /class/:id. A tutor or admin sees the pre-entry card (CR-01), an admin first chooses Lead or Watch
 * (CR-09), a student waits for the tutor (CR-02). Then the room, with Lesson tools for staff and the slim bar for
 * students. When the lesson ends, the ended screens (CR-07, CR-08) take over.
 */
export default function ClassroomEntry({ classId, classTitle }: { classId: string; classTitle: string; courseName: string | null }) {
  const router = useRouter();
  // PlugNMeet sends people here with ?left=1 when they leave the room or it closes. Don't put them straight back in.
  const searchParams = useSearchParams();
  const [outOfRoom, setOutOfRoom] = useState(searchParams.get("left") === "1");
  const [who, setWho] = useState<Who>("unknown");
  const [load, setLoad] = useState<Load>("loading");
  const [retryKey, setRetryKey] = useState(0);
  const [staff, setStaff] = useState<StaffClassroomState | null>(null);
  const [lesson, setLesson] = useState<LessonDetail | null>(null);
  const [student, setStudent] = useState<StudentLinkState | null>(null);
  const [ready, setReady] = useState<RoomToken | null>(null);
  const [busy, setBusy] = useState<"start" | "restart" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [choiceBusy, setChoiceBusy] = useState(false);
  const [ended, setEnded] = useState(false);
  const [endedView, setEndedView] = useState<TutorEndedView>({ kind: "loading" });
  const [waitingConnect, setWaitingConnect] = useState(false);
  const supabaseRef = useRef(createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!));
  const requestRef = useRef<Promise<RoomToken | null> | null>(null);
  const autoEntered = useRef(false);

  const mode = staff?.admin_mode ?? null;
  const role: ToolsRole = staff?.viewer === "admin" ? (mode === "watch" ? "watch" : "lead") : "tutor";

  // ── Asking for the room token. One request at a time. ─────────────────────
  const requestToken = useCallback((takeover: boolean, signal?: AbortSignal) => {
    if (requestRef.current) return requestRef.current;
    const request = (async () => {
      const { data: { session } } = await supabaseRef.current.auth.getSession();
      if (!session) throw new Error("Your session has expired. Sign in again to continue.");
      const response = await accountScopedFetch(`${process.env.NEXT_PUBLIC_API_URL}/live-classes/${classId}/enter${takeover ? "?takeover=1" : ""}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json", ...accountContextHeaders() },
        cache: "no-store", signal,
      });
      const body = await response.json().catch(() => null);
      if (response.status === 202) return null;
      if (response.status === 409 && body?.data?.state === "waiting_for_host") return null;
      if (!response.ok) throw new Error(body?.error || "We could not open the classroom.");
      return body.data as RoomToken;
    })().finally(() => { requestRef.current = null; });
    requestRef.current = request;
    return request;
  }, [classId]);

  /** Keeps asking until the room is open: the double-click guard and a restored room both answer "not yet". */
  const openRoom = useCallback(async (takeover: boolean) => {
    for (let attempt = 0; attempt < 15; attempt += 1) {
      const token = await requestToken(takeover);
      if (token) return token;
      await new Promise((resolve) => window.setTimeout(resolve, RETRY_MS));
    }
    throw new Error("The classroom is taking a little longer to open. Try again in a moment.");
  }, [requestToken]);

  // A student who came in on their own lesson link and left the room lands here, on PlugNMeet's one leave address.
  // Send them back to their link, which works without an account.
  useEffect(() => {
    if (searchParams.get("left") !== "1") return;
    const token = lessonLinkFor(classId);
    if (token) window.location.replace(`/join/lesson/${encodeURIComponent(token)}?left=1`);
  }, [classId, searchParams]);

  // ── First look: who is this, and what is the lesson doing? ────────────────
  useEffect(() => {
    let stopped = false;
    const run = async () => {
      if (!navigator.onLine) { setLoad("offline"); return; }
      setLoad("loading");
      try {
        const state = await fetchClassroomState(classId);
        if (stopped) return;
        setStaff(state);
        setWho("staff");
        setLoad("ready");
        void fetchLesson(classId).then((detail) => { if (!stopped) setLesson(detail); }).catch(() => undefined);
      } catch (cause) {
        if (stopped) return;
        if (cause instanceof ApiRequestError && cause.status === 403) {
          setWho("student");
          setLoad("ready");
          return;
        }
        if (cause instanceof ApiRequestError && cause.status === 404) { setLoad("not_found"); return; }
        setLoad(navigator.onLine ? "unavailable" : "offline");
      }
    };
    void run();
    const onOnline = () => void run();
    const onOffline = () => setLoad("offline");
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => { stopped = true; window.removeEventListener("online", onOnline); window.removeEventListener("offline", onOffline); };
  }, [classId, retryKey]);

  // ── Staff go straight in once the classroom is open. An admin chooses first. ─
  const goIn = useCallback(async (takeover: boolean) => {
    setError(null);
    try { setReady(await openRoom(takeover)); } catch (cause) { track("classroom_join_error_shown", {}); setBusy(null); setError(cause instanceof Error ? cause.message : "We could not open the classroom."); }
  }, [openRoom]);

  const isAdminViewer = staff?.viewer === "admin";
  const start = useCallback(async () => {
    setBusy("start");
    setError(null);
    try {
      const token = await openRoom(isAdminViewer);
      await startLesson(classId);
      setReady(token);
    } catch (cause) {
      setBusy(null);
      setError(cause instanceof Error ? cause.message : "We couldn't start the lesson.");
    }
  }, [classId, isAdminViewer, openRoom]);

  // Joining starts the lesson. Before the join window it waits for a click, so opening the page days early
  // does not start the lesson and alert students.
  const startsOnEntry = staff?.state === "ready" && staff.students_can_join_from === null && mode !== "watch";

  useEffect(() => {
    if (who !== "staff" || !staff || ready || ended || outOfRoom) return;
    if (isAdminViewer && staff.admin_mode === null && (staff.state === "ready" || staff.state === "running")) { setChoosing(true); return; }
    if (isAdminViewer && staff.admin_mode === "watch" && staff.state === "ready") { setChoosing(true); return; }
    if (staff.state === "running" && !autoEntered.current) {
      autoEntered.current = true;
      toast.info("Back in your lesson.");
      void goIn(isAdminViewer);
    }
    if (startsOnEntry && !autoEntered.current) {
      autoEntered.current = true;
      void start();
    }
  }, [who, staff, ready, ended, isAdminViewer, goIn, outOfRoom, startsOnEntry, start]);

  const chooseMode = async (picked: "lead" | "watch") => {
    setChoiceBusy(true);
    setError(null);
    try {
      await chooseAdminMode(classId, picked);
      setStaff((value) => (value ? { ...value, admin_mode: picked } : value));
      setChoosing(false);
      setChoiceBusy(false);
      if (picked === "watch" || staff?.state === "running") { autoEntered.current = true; void goIn(true); }
    } catch (cause) {
      setChoiceBusy(false);
      setError(cause instanceof Error ? cause.message : "We couldn't save your choice.");
    }
  };

  const restart = async () => {
    setBusy("restart");
    setError(null);
    try {
      await restartLesson(classId);
      setBusy(null);
      setRetryKey((value) => value + 1);
    } catch (cause) {
      setBusy(null);
      setError(cause instanceof Error ? cause.message : "We couldn't restart the lesson.");
    }
  };

  // ── Student: waiting for the tutor ────────────────────────────────────────
  useEffect(() => {
    if (who !== "student" || ready || ended || outOfRoom) return;
    let stopped = false;
    let timer: number | undefined;
    const tick = async () => {
      if (stopped) return;
      if (!navigator.onLine) { setLoad("offline"); timer = window.setTimeout(tick, STUDENT_POLL_MS); return; }
      try {
        const current = await fetchStudentState(classId);
        if (stopped) return;
        setStudent(current);
        setLoad("ready");
        if (current.state === "ended") { setEnded(true); return; }
        if (current.state === "go_in") {
          setWaitingConnect(true);
          const token = await requestToken(false);
          if (stopped) return;
          if (token) { setReady(token); return; }
        } else setWaitingConnect(false);
      } catch (cause) {
        if (stopped) return;
        if (cause instanceof ApiRequestError && cause.status === 404) { setLoad("not_found"); return; }
        setLoad("unavailable");
        return;
      }
      timer = window.setTimeout(tick, STUDENT_POLL_MS);
    };
    void tick();
    const onOnline = () => { window.clearTimeout(timer); void tick(); };
    window.addEventListener("online", onOnline);
    return () => { stopped = true; window.clearTimeout(timer); window.removeEventListener("online", onOnline); };
  }, [who, classId, ready, ended, requestToken, retryKey, outOfRoom]);

  // A student in the room learns the lesson ended (CR-08).
  useEffect(() => {
    if (who !== "student" || !ready || ended) return;
    const timer = window.setInterval(() => {
      void fetchStudentState(classId).then((current) => { setStudent(current); if (current.state === "ended") setEnded(true); }).catch(() => undefined);
    }, ENDED_POLL_MS);
    return () => window.clearInterval(timer);
  }, [who, ready, ended, classId]);

  // ── Tutor: End lesson, then who came ──────────────────────────────────────
  const loadEnded = useCallback(async () => {
    setEndedView({ kind: "loading" });
    try {
      const [attendance, state] = await Promise.all([fetchClassroomAttendance(classId), fetchClassroomState(classId).catch(() => null)]);
      setEndedView(endedReady(attendance, state));
    } catch (cause) {
      setEndedView({ kind: "error", message: cause instanceof Error ? cause.message : "We couldn't load who came." });
    }
  }, [classId]);
  const onEnded = useCallback(() => { setEnded(true); void loadEnded(); }, [loadEnded]);

  // The server closed the room (a student's recording consent changed): back to the pre-entry screen with the reason.
  const onRoomClosed = useCallback((reason: string) => { setReady(null); setBusy(null); setError(reason); }, []);
  const tools = useLessonTools({ classId, role, enabled: who === "staff" && Boolean(ready) && !ended, onEnded, onRoomClosed });

  // ── What to show ──────────────────────────────────────────────────────────
  // Only while the first look is running: a visitor it couldn't place (signed out, offline) falls through to the
  // normal screens below instead of "Loading lesson…" for good.
  if (outOfRoom && !ended && !(who === "unknown" && load !== "loading")) {
    if (who === "unknown") {
      return (
        <main className="flex min-h-screen items-center justify-center bg-[#fbf9f8] px-6 font-sans text-[#27242d]" aria-live="polite">
          <div className="flex items-center gap-3 text-sm font-medium text-[#66616c]">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#d9d5e8] border-t-[#312783] motion-reduce:animate-none" aria-hidden="true" />
            <span>Loading lesson…</span>
          </div>
        </main>
      );
    }
    return <OutOfRoom
      backHref={who === "student" ? "/dashboard/student/lessons" : `/dashboard/lessons/${encodeURIComponent(classId)}`}
      backLabel={who === "student" ? "Back to my lessons" : "Open the lesson"}
      onRejoin={() => {
        autoEntered.current = false;
        setOutOfRoom(false);
        router.replace(`/class/${encodeURIComponent(classId)}`);
      }}
    />;
  }
  if (ended) {
    if (who === "staff") return <TutorLessonEnded lessonId={classId} view={endedView} onRetry={() => void loadEnded()} onClose={async (input) => { await closeWithoutSummary(classId, input); }} onMissed={async (letKnow) => { await markLessonMissed(classId, letKnow); }} />;
    return <StudentLessonEnded tutorName={student?.tutor_first_name ?? null} />;
  }

  if (ready?.provider === "plugnmeet" && ready.join_token && ready.server_url && ready.client_files) {
    const isStudent = who === "student";
    return <PlugNmeetClassroom
      roomId={ready.room_id || classId} joinToken={ready.join_token}
      serverUrl={ready.server_url} clientFiles={ready.client_files}
      classId={classId} isHost={!isStudent}
      classTitle={ready.class_title || classTitle}
      shareUrl={ready.share_url || undefined}
      tools={isStudent ? null : <LessonTools model={tools} />}
      studentBar={isStudent ? {
        recorded: Boolean(student?.recording), adminLine: adminLine(student?.admins ?? []),
        toAdmins: Boolean(student?.concern_to_admins), sendConcern: (input) => sendConcern(classId, input),
      } : undefined}
    />;
  }

  if (load !== "ready" && !(load === "loading" && who === "student")) {
    if (who === "student") return <StudentWaiting lesson={null} view={waitingView(load)} onRetry={() => setRetryKey((value) => value + 1)} />;
    const view: PreEntryView = load === "loading" ? { kind: "loading" } : load === "offline" ? { kind: "offline" } : load === "not_found" ? { kind: "not_found" } : { kind: "unavailable" };
    return <PreEntry lessonId={classId} lesson={null} view={view} onRetry={() => setRetryKey((value) => value + 1)} />;
  }

  if (who === "student") {
    return <StudentWaiting
      lesson={student ? { title: student.title, startsAt: student.scheduled_at, timezone: student.timezone, tutorFirstName: student.tutor_first_name, recorded: student.recording } : null}
      view={student ? studentView(student, waitingConnect) : { kind: "loading" }}
      onRetry={() => setRetryKey((value) => value + 1)}
    />;
  }

  const preLesson: PreEntryLesson | null = lesson ? { title: lesson.title, startsAt: lesson.scheduled_at, endsAt: lesson.ends_at, timezone: lesson.timezone } : null;
  let view: PreEntryView = { kind: "loading" };
  if (staff) {
    if (staff.state === "cancelled") view = { kind: "cancelled" };
    else if (staff.state === "ended") view = { kind: "ended" };
    else if (staff.state === "ended_automatically") view = { kind: "ended_automatically", endedAt: staff.ended_at };
    else if (startsOnEntry && !error) view = { kind: "loading" };
    else if (staff.state === "ready") view = { kind: "ready", joinFrom: staff.students_can_join_from, recording: staff.recording, canStart: mode !== "watch" };
    else view = { kind: "loading" };
  }
  return <>
    <PreEntry lessonId={classId} lesson={preLesson} view={view} busy={busy} error={error} onStart={() => void start()} onRestart={() => void restart()} onRetry={() => setRetryKey((value) => value + 1)} />
    {choosing ? <AdminJoinDialog
      tutorName={lesson?.tutor?.first_name ?? null} tutorInRoom={staff?.state === "running"} busy={choiceBusy} error={error}
      onJoin={(picked) => void chooseMode(picked)} onCancel={() => { router.push(`/dashboard/lessons/${encodeURIComponent(classId)}`); }}
    /> : null}
  </>;
}

function waitingView(load: Load): StudentWaitingView {
  if (load === "offline") return { kind: "offline" };
  if (load === "not_found") return { kind: "error", message: "We can't find this lesson." };
  if (load === "unavailable") return { kind: "error", message: "We can't open your lesson right now. Try again in a minute.", canRetry: true };
  return { kind: "loading" };
}

function studentView(student: StudentLinkState, connecting: boolean): StudentWaitingView {
  switch (student.state) {
    case "cancelled": return { kind: "cancelled" };
    case "ended": return { kind: "ended" };
    case "opens_later": return { kind: "opens_later", opensAt: student.opens_at };
    case "go_in": return { kind: "going_in" };
    case "waiting": return { kind: "waiting", runningLate: student.running_late, connecting };
    default: return { kind: "loading" };
  }
}

function endedReady(attendance: LessonAttendance, state: StaffClassroomState | null): TutorEndedView {
  const started = state?.lesson_started_at ? Date.parse(state.lesson_started_at) : null;
  const finished = state?.lesson_ended_at ? Date.parse(state.lesson_ended_at) : Date.now();
  return {
    kind: "ready", attendance, closed: false, recorded: state?.recording.decision === "recorded",
    durationSeconds: started ? Math.max(0, Math.round((finished - started) / 1000)) : null,
  };
}
