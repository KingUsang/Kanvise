import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/dashboard/shell";
import { appRole } from "@/lib/account-cookie";
import { serverActiveAccountApp } from "@/lib/server/server-account";

/** Signs the request in and picks the shell (DashboardLayout streams a skeleton while this waits). */
export async function SignedInDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/auth/login");
  }

  // app_metadata is server-controlled and authoritative. user_metadata is
  // presentation data only.
  const claimRole =
    user.app_metadata?.kanvise_role ||
    user.app_metadata?.role ||
    "student";
  // A person can be a student in one account and a tutor in another. The
  // selected account's app hint decides which shell wraps the page, as it does
  // for the redirects in middleware; without it the claim decides.
  const role = appRole(claimRole, await serverActiveAccountApp());
  // The app_metadata claim decides this, as middleware does for the setup
  // redirect. The kanvise_account cookie is only a UUID-shaped preference that
  // cannot be checked against memberships here (dashboard Server Components may
  // not call the API), so a stale cookie must never mark an Admin as set up.
  const hasAccount = Boolean(user.app_metadata?.school_id);

  // Student pages provide their own navigation shell. Avoid loading the
  // admin/tutor dashboard endpoint for a role it was not designed to serve.
  if (role === "student" && !(claimRole === "admin" && !hasAccount)) {
    return <div className="font-sans">{children}</div>;
  }

  const userInfo = {
    first_name: user.user_metadata?.first_name || "",
    last_name: user.user_metadata?.last_name || "",
    role,
    email: user.email || "",
  };

  // A new Admin must be able to render the setup screen before a school exists.
  // Middleware confines that session to /dashboard/school-setup.
  if (claimRole === "admin" && !hasAccount) {
    return (
      <div className="font-sans">
        <DashboardShell user={userInfo} setupRequired>
          {children}
        </DashboardShell>
      </div>
    );
  }

  return (
    <div className="font-sans">
      <DashboardShell user={userInfo}>{children}</DashboardShell>
    </div>
  );
}
