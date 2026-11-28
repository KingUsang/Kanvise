"use client";

import { usePathname } from "next/navigation";
import { useQuery } from '@tanstack/react-query';
import { authenticatedFetch } from '@/lib/authenticated-fetch';
import { createClient } from '@/lib/supabase/client';
import { getApiUrl } from '@/config/api';
import type { StudentDashboardData } from '@/lib/student-dashboard';
import { fetchStudentNotifications, studentQueryKeys } from '@/lib/student-app-api';
import { StudentShellFrame } from './student-shell-frame';

export const studentDashboardQueryKey = ['student-dashboard'] as const;

/** The student's name and tutor or agency (also read by Home). */
export function useStudentDashboard() {
  return useQuery<StudentDashboardData>({
    queryKey: studentDashboardQueryKey,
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
  const dashboard = useStudentDashboard().data;
  const notifications = useQuery({ queryKey: studentQueryKeys.notifications, queryFn: fetchStudentNotifications, refetchInterval: 60_000 });
  const personName = dashboard ? [dashboard.student.first_name, dashboard.student.last_name].filter(Boolean).join(' ') : '';
  return <StudentShellFrame accountName={dashboard?.school?.name || 'Kanvise'} personName={personName || 'Student'} unread={notifications.data?.unread_count ?? 0} pathname={pathname}>{children}</StudentShellFrame>;
}
