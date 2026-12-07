"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast as sonnerToast } from "sonner";
import {
  canAccessDashboardPath,
  deniedReason,
  type DashboardCapabilities,
} from "@/config/dashboard-navigation";
import { getApiUrl } from "@/config/api";
import { changelog } from "@/content/changelog";
import {
  AccountSwitcherError,
  switchAccountOnServer,
  useAccountMemberships,
} from "@/components/account/account-switcher";
import { ErrorState, PageLoadingState } from "@/components/dashboard/async-states";
import { NotAvailable } from "@/components/shell/not-available";
import { SearchProvider, SearchTrigger } from "@/components/shell/search-palette";
import { ShellFrame } from "@/components/shell/shell-frame";
import type { ShellAccount, ShellActions, ShellData } from "@/components/shell/types";
import { clearActiveAccountId } from "@/lib/account-preference";
import { loginHref } from "@/lib/auth-continuation";
import { authenticatedApiFetch, SESSION_ENDED_EVENT } from "@/lib/authenticated-fetch";
import { useDashboardSession } from "@/lib/dashboard-session";
import { fetchSearch } from "@/lib/search";
import { useSetupState } from "@/lib/onboarding-api";
import { buildSetupChecklist } from "@/lib/setup-checklist";
import { discardPendingUploads, getPendingUploadCount } from "@/lib/pending-uploads";
import { getSaveQueue } from "@/lib/offline/save-queue";
import { useUploadingCount } from "@/lib/offline/use-autosave-field";
import { useOnline } from "@/lib/offline/use-online";
import { useOfflineBanner } from "@/components/ui/offline-banner";
import { detachBrowserPushOnLogout } from "@/lib/push-notifications";
import { rememberAccountSwitch, rememberRoleSwitch, takeAccountSwitch, takeRoleSwitch } from "@/lib/shell-preferences";
import { track } from "@/lib/analytics/posthog-client";
import { setStoredView } from "@/lib/view-preference";
import { createClient } from "@/lib/supabase/client";
import { toast } from "@/lib/toast";
import { appForMembershipRole, appHome } from "@/lib/account-cookie";
import { useAccountAppGuard } from "@/components/account/use-account-app-guard";

interface DashboardShellProps {
  children: React.ReactNode;
  user: {
    first_name: string;
    last_name: string;
    role: string;
    email?: string;
  };
  setupRequired?: boolean;
}

const links = {
  helpUrl: process.env.NEXT_PUBLIC_HELP_URL || undefined,
  changelogUrl: process.env.NEXT_PUBLIC_CHANGELOG_URL || undefined,
  changelog,
};

async function loadUngradedQuizCount() {
  const response = await authenticatedApiFetch(`${getApiUrl()}/mocks/ungraded-count`);
  if (!response.ok) throw new Error("Could not load the marking count");
  const body = await response.json().catch(() => null);
  const count = Number(body?.data?.count);
  return Number.isFinite(count) && count > 0 ? count : 0;
}

async function loadHomeworkToMarkCount() {
  const response = await authenticatedApiFetch(`${getApiUrl()}/homework?tab=to_mark`);
  if (!response.ok) throw new Error("Could not load the homework count");
  const body = await response.json().catch(() => null);
  const rows: Array<{ to_mark: number }> = body?.data ?? [];
  const count = rows.reduce((sum, r) => sum + (r.to_mark ?? 0), 0);
  return count > 0 ? count : 0;
}

/**
 * Loads what the shell shows (capabilities, accounts, the marking count),
 * decides whether the page may be shown, and renders ShellFrame.
 */
export function DashboardShell({
  children,
  user,
  setupRequired = false,
}: DashboardShellProps) {
  const pathname = usePathname() || "/dashboard";
  const queryClient = useQueryClient();
  const sessionQuery = useDashboardSession(!setupRequired);
  const memberships = useAccountMemberships(!setupRequired);
  // A stale app hint can land a student-account selection here; go to the student app.
  useAccountAppGuard(memberships.selected, "staff", !setupRequired);
  const ungraded = useQuery({
    queryKey: ["dashboard-ungraded-quizzes"],
    queryFn: loadUngradedQuizCount,
    enabled: !setupRequired && sessionQuery.isSuccess,
    staleTime: 60_000,
    retry: 1,
  });
  const toMarkHomework = useQuery({
    queryKey: ["dashboard-to-mark-homework"],
    queryFn: loadHomeworkToMarkCount,
    enabled: !setupRequired && sessionQuery.isSuccess,
    staleTime: 60_000,
    retry: 1,
  });
  // Only the account owner has a checklist (02 Permissions); the read answers
  // "not eligible" for everyone else, so it is asked of admins only.
  const setupQuery = useSetupState(
    !setupRequired && sessionQuery.isSuccess && Boolean(sessionQuery.data?.capabilities.isAdmin),
  );
  const [signedOut, setSignedOut] = React.useState(false);
  const signingOutRef = React.useRef(false);

  React.useEffect(() => {
    const supabase = createClient();
    const { data } = supabase.auth.onAuthStateChange((event: string) => {
      if (event === "SIGNED_OUT" && !signingOutRef.current) setSignedOut(true);
      // Signed in again (for example in another tab): carry on and upload
      // what was saved on this device meanwhile (SH-14b). Senders are
      // registered by the autosaving fields; build step 1 has none yet.
      if (event === "SIGNED_IN") {
        setSignedOut(false);
        void getSaveQueue().flush();
      }
    });
    const onSessionEnded = () => {
      if (!signingOutRef.current) setSignedOut(true);
    };
    window.addEventListener(SESSION_ENDED_EVENT, onSessionEnded);
    return () => {
      data.subscription.unsubscribe();
      window.removeEventListener(SESSION_ENDED_EVENT, onSessionEnded);
    };
  }, []);

  // Switching accounts reloads the dashboard; say where the person is now.
  React.useEffect(() => {
    const name = takeAccountSwitch();
    if (name) toast.success(`Now in ${name}.`);
    const view = takeRoleSwitch();
    if (view) toast.success(view === "tutor" ? "Now working as a tutor." : "Now working as an admin.");
  }, []);

  const session = sessionQuery.data;
  const online = useOnline();
  const offlineBanner = useOfflineBanner(online, useUploadingCount());

  // Changes on this device belong to one person in one account (SH-13).
  const scopePersonId = session?.user.id;
  const scopeAccountId = memberships.selected?.school_id;
  React.useEffect(() => {
    if (!scopePersonId || !scopeAccountId) return;
    getSaveQueue().setScope({ personId: scopePersonId, accountId: scopeAccountId });
  }, [scopePersonId, scopeAccountId]);

  const fallbackCapabilities: DashboardCapabilities = {
    isAdmin: user.role === "admin",
    isTutor: user.role === "tutor",
  };
  const setupData = setupQuery.data;
  const checklist =
    setupData?.eligible
      ? buildSetupChecklist({ accountType: setupData.accountType, facts: setupData.facts, skippedSteps: setupData.skippedSteps })
      : null;
  // Rows for later build steps stay hidden, so an empty or finished list shows no card (SH-02).
  const setupProgress =
    checklist && checklist.total > 0 && !checklist.allDone
      ? { completed: checklist.completed, total: checklist.total, label: checklist.label }
      : null;
  const capabilities: DashboardCapabilities = setupRequired
    ? { isAdmin: true, isTutor: false, setupRequired: true }
    : { ...(session?.capabilities || fallbackCapabilities), setupVisible: Boolean(setupProgress) };
  const loading = !setupRequired && !session && sessionQuery.isPending;
  const failed = !setupRequired && !session && sessionQuery.isError;

  const firstName = session?.user.first_name || user.first_name;
  const lastName = session?.user.last_name || user.last_name;
  const selected = memberships.selected;
  const accounts: ShellAccount[] = (memberships.data || []).map((membership) => ({
    id: membership.school_id,
    name: membership.school?.name || "Tutoring account",
    role: membership.role,
    logoUrl: membership.school_id === selected?.school_id ? session?.account.logo_url : null,
  }));
  const accountName = session?.account.name || selected?.school?.name || null;
  const roles = session && session.view.available.length > 1 ? { active: session.view.active, available: session.view.available } : undefined;

  const shellData: ShellData = {
    person: {
      id: session?.user.id || "",
      name: [firstName, lastName].filter(Boolean).join(" ") || "Your account",
      email: session?.user.email || user.email || "",
      photoUrl: session?.user.photo_url ?? null,
    },
    capabilities,
    account: accountName
      ? { id: selected?.school_id ?? null, name: accountName, logoUrl: session?.account.logo_url ?? null }
      : null,
    accounts,
    badges: {
      ungradedQuizzes: ungraded.isSuccess ? ungraded.data : null,
      ungradedQuizzesUnavailable: ungraded.isError,
      toMarkHomework: toMarkHomework.isSuccess ? toMarkHomework.data : null,
    },
    roles,
    setup: setupProgress,
    loading,
  };

  // Switch role (SH-06): remember the view on this device, then reload in it
  // so nothing from the other view stays in memory.
  const switchView = React.useCallback(async (view: "admin" | "tutor", destination?: string) => {
    const accountId = selected?.school_id;
    if (!accountId) return;
    setStoredView(accountId, view);
    rememberRoleSwitch(view);
    track("role_switched", { account_id: accountId, view });
    await queryClient.cancelQueries();
    queryClient.clear();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(destination ?? "/dashboard");
  }, [queryClient, selected?.school_id]);

  const switchingAccountRef = React.useRef(false);
  const actions: ShellActions = {
    switchAccount: async (account) => {
      if (switchingAccountRef.current) return;
      switchingAccountRef.current = true;
      try {
        await switchAccountOnServer(account.id, account.role);
        rememberAccountSwitch(account.name);
        await queryClient.cancelQueries();
        queryClient.clear();
        // A full reload, so nothing from the previous account stays in memory (SH-07).
        // A student account opens the student app, any other role opens /dashboard.
        window.location.assign(appHome(appForMembershipRole(account.role)));
      } catch (error) {
        switchingAccountRef.current = false;
        if (error instanceof AccountSwitcherError && error.code === "SESSION_EXPIRED") {
          setSignedOut(true);
          return;
        }
        sonnerToast.error(
          error instanceof AccountSwitcherError
            ? error.userMessage
            : "We couldn't switch tutoring accounts. Try again.",
        );
      }
    },
    signOut: async () => {
      signingOutRef.current = true;
      try {
        const supabase = createClient();
        const { data: sessionData } = await supabase.auth.getSession();
        await detachBrowserPushOnLogout(sessionData.session?.access_token);
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
        clearActiveAccountId();
        // A full reload clears every cached query from the signed-in session.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.href = "/auth/login";
      } catch (error) {
        signingOutRef.current = false;
        throw error;
      }
    },
    sendFeedback: async (message) => {
      const response = await authenticatedApiFetch(`${getApiUrl()}/feedback`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "feature", description: message, page_url: window.location.pathname }),
      });
      if (!response.ok) throw new Error("Feedback was not sent");
    },
    switchRole: (view) => switchView(view),
    // A full page load into onboarding, outside the shell (ONB-12).
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    createAccount: () => window.location.assign("/onboarding?another=1"),
    getPendingUploadCount,
    discardPendingUploads,
  };

  const allowed = canAccessDashboardPath(pathname, capabilities);

  // A link from an email, push or the bell that needs the other role switches
  // to it, as long as the person holds it (SH-06). With neither: Not available.
  const otherView = session && session.view.available.length > 1 ? (session.view.active === "admin" ? "tutor" : "admin") : null;
  const otherAllowed = otherView
    ? canAccessDashboardPath(pathname, otherView === "admin"
      ? { isAdmin: true, isTutor: capabilities.isTutor, organisationType: capabilities.organisationType }
      : { isAdmin: false, isTutor: true, organisationType: capabilities.organisationType })
    : false;
  const linkSwitchTo = !setupRequired && !loading && !allowed && otherView && otherAllowed ? otherView : null;
  React.useEffect(() => {
    if (linkSwitchTo) void switchView(linkSwitchTo, `${window.location.pathname}${window.location.search}`);
  }, [linkSwitchTo, switchView]);

  let content: React.ReactNode = children;
  if (failed) {
    content = <ErrorState size="card" onRetry={() => void sessionQuery.refetch()} />;
  } else if (linkSwitchTo) {
    content = <PageLoadingState label="Switching role" />;
  } else if (!allowed && !loading) {
    content = <NotAvailable reason={deniedReason(pathname, capabilities)} independent={capabilities.organisationType === "independent"} />;
  } else if (!allowed && loading) {
    // A single-account tutor is never an admin, so admin-only pages can be refused at once.
    // Multi-account users wait for sessionQuery so we never flash an admin-only error when
    // the active account grants admin access.
    const definitelyTutorOnly =
      user.role === "tutor" &&
      selected?.role !== "admin" &&
      (memberships.data?.length ?? 0) <= 1;
    content = definitelyTutorOnly
      ? <NotAvailable reason={deniedReason(pathname, fallbackCapabilities)} />
      : <PageLoadingState label="Loading this page" />;
  }

  // Search needs an account; a new admin setting up their agency has none yet.
  const searchReady = !setupRequired && !failed;
  const redirectTarget = typeof window !== "undefined" ? `${pathname}${window.location.search}` : pathname;
  const frame = (
    <ShellFrame
      shellData={shellData}
      actions={actions}
      links={links}
      signedOut={signedOut}
      signInHref={loginHref({ redirect: redirectTarget })}
      onSignOutStart={() => { signingOutRef.current = true; }}
      searchSlot={searchReady ? (rail) => <SearchTrigger variant="sidebar" rail={rail} /> : undefined}
      phoneSearchSlot={searchReady ? <SearchTrigger variant="phone" /> : undefined}
      offlineBanner={offlineBanner}
    >
      {content}
    </ShellFrame>
  );

  return (
    <SearchProvider capabilities={capabilities} search={fetchSearch} enabled={searchReady}>
      {frame}
    </SearchProvider>
  );
}
