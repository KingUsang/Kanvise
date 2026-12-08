"use client";

import { viewerZone } from "@/lib/time-zone";
import { useEffect, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookingLinks } from "@/components/dashboard/booking/booking-links";
import { useTour } from "@/components/tour/tour-context";
import { TourJourney } from "@/components/tour/tour-slots";
import { QueryErrorState, QueryFailure } from "@/components/common/query-error-state";
import {
  DashboardHomeSkeleton,
  DashboardHomeView,
} from "@/components/dashboard/home/dashboard-home-view";
import { SetHomeworkDialog } from "@/components/dashboard/homework/set-homework-dialog";
import { authenticatedFetch } from "@/lib/authenticated-fetch";
import { getApiUrl } from "@/config/api";
import { useActiveAccountId } from "@/lib/account-preference";
import { createClient } from "@/lib/supabase/client";
import { toast } from "@/lib/toast";
import { updateKaviDraftStatus } from "@/lib/kavi/api";
import { useKaviAvailability, useKaviSuggestions } from "@/lib/kavi/hooks";
import {
  applyKaviSuggestionCard,
  dismissKaviSuggestion,
  type KaviHomeworkPrefill,
} from "@/lib/kavi/suggestion-actions";
import { lessonQueryKeys, setLessonTopic } from "@/lib/lessons-api";
import { useOnline } from "@/lib/offline/use-online";
import { dashboardQueryKeys, useDashboardSession } from "@/lib/dashboard-session";
import type { DashboardOverview } from "@/lib/dashboard-overview";
import { courseQueryKeys, deleteSampleCourse } from "@/lib/courses-api";
import { onboardingQueryKeys } from "@/lib/onboarding-api";
import { useHasRealCourse, useSampleCourse } from "@/lib/use-sample-course";

export function DashboardHomeClient() {
  const sessionQuery = useDashboardSession();
  const activeAccountId = useActiveAccountId();
  const supabase = createClient();
  const queryClient = useQueryClient();
  // The tour welcomes invited staff itself (23), so the older Welcome banner stays out of its way.
  const tourKind = useTour()?.data.kind;
  const tourWelcomes = tourKind === "invited_admin" || tourKind === "invited_tutor";
  // The sample course banner is for admins in the admin view. Agency tutors never get a sample.
  const adminView = Boolean(sessionQuery.data?.capabilities.isAdmin && sessionQuery.data.view.active === "admin");
  const sampleQuery = useSampleCourse(adminView);
  const realCourse = useHasRealCourse(adminView && Boolean(sampleQuery.sample));
  const sampleLoading = adminView && (sampleQuery.loading || (Boolean(sampleQuery.sample) && realCourse.loading));
  const showSample = Boolean(sampleQuery.sample) && realCourse.hasCourse === false;
  const online = useOnline();
  const [weekOffset, setWeekOffset] = useState(0);
  const [mineOnly, setMineOnly] = useState(false);
  const [kaviHomeworkDraft, setKaviHomeworkDraft] = useState<KaviHomeworkPrefill | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const kaviAvailability = useKaviAvailability(sessionQuery.isSuccess);
  const kaviSuggestionsEnabled = Boolean(kaviAvailability.data?.features.suggestion_cards);
  const kaviSuggestions = useKaviSuggestions({
    scope: "dashboard",
    enabled: sessionQuery.isSuccess && kaviSuggestionsEnabled,
  });

  const overviewQuery = useQuery({
    queryKey: [...dashboardQueryKeys.summary, "overview", weekOffset, mineOnly],
    enabled: sessionQuery.isSuccess,
    staleTime: 30_000,
    refetchInterval: 60_000,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<DashboardOverview> => {
      const params = new URLSearchParams({ tz: viewerZone(), week: String(weekOffset) });
      if (mineOnly) params.set("mine", "1");
      const response = await authenticatedFetch(
        supabase,
        `${getApiUrl()}/dashboard/overview?${params.toString()}`,
      );
      const body = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(body?.error || "We could not load your dashboard");
      return body.data as DashboardOverview;
    },
  });

  if (sessionQuery.isError || (overviewQuery.isError && !overviewQuery.data)) {
    const retry = sessionQuery.isError ? sessionQuery : overviewQuery;
    return (
      <>
        <h1 className="sr-only">Today</h1>
        <QueryErrorState
          error={retry.error}
          fallback="We could not load your dashboard."
          retrying={retry.isFetching}
          onRetry={() => void retry.refetch()}
        />
      </>
    );
  }
  if (!sessionQuery.data || !overviewQuery.data) return <DashboardHomeSkeleton />;

  return (
    <div>
      <QueryFailure query={overviewQuery} />
      <DashboardHomeView
        overview={tourWelcomes ? { ...overviewQuery.data, welcome: null } : overviewQuery.data}
        journey={<TourJourney />}
        firstName={sessionQuery.data.user.first_name}
        agencyName={sessionQuery.data.account.name ?? ""}
        welcomeKey={`${sessionQuery.data.user.id}:${activeAccountId ?? ""}`}
        now={now}
        mineOnly={mineOnly}
        onMineOnlyChange={setMineOnly}
        onWeekChange={setWeekOffset}
        sampleCourse={showSample ? sampleQuery.sample : null}
        sampleLoading={sampleLoading}
        online={online}
        kaviSuggestionsEnabled={kaviSuggestionsEnabled}
        kaviCards={kaviSuggestions.data?.cards ?? []}
        kaviDraftId={kaviSuggestions.data?.draft_id ?? null}
        onUseKaviCard={async (card) => {
          await applyKaviSuggestionCard({
            card,
            draftId: kaviSuggestions.data?.draft_id ?? null,
            accountId: activeAccountId,
            queryClient,
            onOpenHomework: setKaviHomeworkDraft,
          });
        }}
        onDismissSuggestion={dismissKaviSuggestion}
        bookingLinks={sessionQuery.data.capabilities.isTutor || sessionQuery.data.view.canTeach ? <BookingLinks compact /> : null}
        onUseSuggestion={async (suggestion) => {
          try {
            await setLessonTopic(suggestion.lesson_id, { plan_topic_id: suggestion.topic.id });
          } catch {
            toast.info("We couldn't set the topic. Try again.");
            throw new Error("topic_failed");
          }
          void queryClient.invalidateQueries({ queryKey: lessonQueryKeys.all(activeAccountId) });
          void queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.summary });
          toast.undo({
            text: `Topic set to ${suggestion.topic.title}.`,
            onUndo: () => {
              void setLessonTopic(suggestion.lesson_id, { plan_topic_id: null })
                .catch(() => toast.info("We couldn't undo that. Open the lesson to change the topic."))
                .finally(() => {
                  void queryClient.invalidateQueries({ queryKey: lessonQueryKeys.all(activeAccountId) });
                  void queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.summary });
                });
            },
          });
        }}
        onDeleteSample={async () => {
          await deleteSampleCourse();
          toast.success("Sample data deleted.");
          void queryClient.invalidateQueries({ queryKey: courseQueryKeys.all(activeAccountId) });
          void queryClient.invalidateQueries({ queryKey: onboardingQueryKeys.setup });
        }}
      />
      {kaviHomeworkDraft ? (
        <SetHomeworkDialog
          open
          courseId={kaviHomeworkDraft.courseId}
          initialTitle={kaviHomeworkDraft.title}
          initialDescription={kaviHomeworkDraft.instructions}
          fromKaviSuggestion
          onClose={() => setKaviHomeworkDraft(null)}
          onSuccess={() => {
            if (kaviHomeworkDraft.draftId) {
              void updateKaviDraftStatus(kaviHomeworkDraft.draftId, "used").catch(() => undefined);
            }
            setKaviHomeworkDraft(null);
            toast.success("Homework set.");
          }}
        />
      ) : null}
    </div>
  );
}
