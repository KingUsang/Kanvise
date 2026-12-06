import type { Metadata, Viewport } from "next";
import "@fontsource/poppins/latin-300.css";
import "@fontsource/poppins/latin-400.css";
import "@fontsource/poppins/latin-500.css";
import "@fontsource/poppins/latin-600.css";
import "@fontsource/poppins/latin-700.css";
import "@fontsource/material-symbols-outlined";
import "./globals.css";
import "katex/dist/katex.min.css";
import { Suspense } from "react";
import NavigationProgress from "@/components/navigation/NavigationProgress";
import { AppToaster } from "@/components/ui/toaster";
import { ServiceWorkerRegistration } from "@/components/pwa/service-worker-registration";
import { InstallPrompt } from "@/components/pwa/install-prompt";
import { AnalyticsConsentBanner } from "@/components/privacy/analytics-consent-banner";
import { BrowserPushEngagementTracker } from "@/components/pwa/browser-push-engagement-tracker";
import { QueryProvider } from "@/components/providers/query-provider";
import { UnsavedChangesProvider } from "@/components/navigation/UnsavedChangesContext";
import { Analytics } from "@vercel/analytics/next";
import { AnalyticsIdentity } from "@/components/providers/analytics-identity";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#2e2877",
};

export const metadata: Metadata = {
  applicationName: "Kanvise",
  title: "Kanvise | One workspace for smarter tutoring",
  description:
    "Teach live, manage learners, assess learning and see who needs attention in one connected tutoring workspace.",
  icons: {
    icon: "/kanvise_logo_small_blue.png",
    apple: "/icons/apple-touch-icon.png",
  },
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Kanvise",
    statusBarStyle: "black-translucent",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="no-scrollbar">
      <body className="font-sans antialiased overflow-x-hidden no-scrollbar">
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        <UnsavedChangesProvider>
          <QueryProvider>{children}</QueryProvider>
        </UnsavedChangesProvider>
        <ServiceWorkerRegistration />
        <InstallPrompt />
        <AnalyticsConsentBanner />
        <BrowserPushEngagementTracker />
        <Analytics />
        <AnalyticsIdentity />
        <Suspense fallback={null}>
          <AppToaster />
        </Suspense>
      </body>
    </html>
  );
}
