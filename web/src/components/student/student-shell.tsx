"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useQuery } from '@tanstack/react-query';
import { authenticatedFetch } from '@/lib/authenticated-fetch';
import { createClient } from '@/lib/supabase/client';
import { getApiUrl } from '@/config/api';
import type { StudentDashboardData } from '@/lib/student-dashboard';
import { fetchStudentNotifications, studentQueryKeys } from '@/lib/student-app-api';
import { AccountSwitcher, useAccountMemberships } from '@/components/account/account-switcher';
import { useAccountAppGuard } from '@/components/account/use-account-app-guard';
import { takeAccountSwitch } from '@/lib/shell-preferences';
import { toast } from '@/lib/toast';
import { useActiveAccountId } from '@/lib/account-preference';
import { StudentShellFrame } from './student-shell-frame';

export const studentDashboardQueryKey = (accountId: string | null) => ['student-dashboard', accountId] as const;

/** The student's name and tutor or agency (also read by Home). */
export function useStudentDashboard() {
  const accountId = useActiveAccountId();
  return useQuery<StudentDashboardData>({
    queryKey: studentDashboardQueryKey(accountId),
    queryFn: async () => {
      const response = await authenticatedFetch(createClient(), `${getApiUrl()}/dashboard/student`, { cache: 'no-store' });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || 'Could not load your account');
      return body.data;
    },
  });
}

/** The data-aware student shell. The frame itself is in student-shell-frame.tsx. */
export function StudentShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const accountId = useActiveAccountId();
  const dashboard = useStudentDashboard().data;
  const notifications = useQuery({ queryKey: studentQueryKeys.notifications(accountId), queryFn: fetchStudentNotifications, refetchInterval: 60_000 });
  // A person with a tutoring account of their own as well can switch from here.
  const memberships = useAccountMemberships();
  // A stale app hint can land a staff-account selection here; go to the staff app.
  useAccountAppGuard(memberships.selected, 'student');
  useEffect(() => {
    const name = takeAccountSwitch();
    if (name) toast.success(`Now in ${name}.`);
  }, []);
  const personName = dashboard ? [dashboard.student.first_name, dashboard.student.last_name].filter(Boolean).join(' ') : '';
  return <StudentShellFrame accountName={dashboard?.school?.name || 'Kanvise'} personName={personName || 'Student'} unread={notifications.data?.unread_count ?? 0} pathname={pathname} accountSwitcher={<AccountSwitcher compact onlyWithSeveral />}>{children}</StudentShellFrame>;
}
