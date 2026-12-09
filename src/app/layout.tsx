import type { Metadata, Viewport } from "next";
import { Suspense, type ReactNode } from "react";
import { Inter } from "next/font/google";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { PipelineProvider } from "@/components/PipelineProvider";
import { PoweredBy } from "@/components/PoweredBy";
import { PwaRegister } from "@/components/PwaRegister";
import { crmBasePath, crmConfig, publicCrmConfig, withBasePath } from "@/lib/config";
import { PREVIEW_READ_ONLY, previewReadOnly } from "@/lib/database-host";
import { loadGeneralSettings } from "@/lib/general-settings";
import { loadHeaderStatus } from "@/lib/header-status-load";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { loadPipelineSettings } from "@/lib/pipeline-settings";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const [config, general] = [crmConfig(), await loadGeneralSettings()];
  return {
    title: general.name,
    description: `Personal CRM for a job search and ${config.fractionalLabel}.`,
    robots: { index: false, follow: false },
    applicationName: general.name,
    manifest: withBasePath(crmBasePath(), "/manifest.webmanifest"),
    appleWebApp: { capable: true, title: "CRM", statusBarStyle: "default" },
  };
}

export const viewport: Viewport = {
  themeColor: "#2C5882",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const themeScript = `(function(){try{if(localStorage.getItem("ale-crm-theme")==="dark")document.documentElement.classList.add("dark")}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="flex min-h-dvh flex-col">
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <Suspense fallback={<p className="px-4 py-8 text-sm text-ink-muted">Loading...</p>}>
          <PipelineFrame>{children}</PipelineFrame>
        </Suspense>
        <PwaRegister />
      </body>
    </html>
  );
}

async function PipelineFrame({ children }: { children: ReactNode }) {
  await connection();
  const [settings, general, signedIn] = await Promise.all([loadPipelineSettings(), loadGeneralSettings(), isSignedIn()]);
  const brand = publicCrmConfig();
  // The login page never learns whether AI or Google is connected.
  const status = signedIn ? await loadHeaderStatus() : brand.status;
  const value = {
    ...brand,
    name: general.name,
    ownerSiteUrl: general.ownerSiteUrl,
    calendarName: general.calendarName,
    jobLabel: settings.job,
    fractionalLabel: settings.fractional,
    secondPipeline: settings.secondEnabled,
    status,
  };
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: `window.__CRM_CONFIG__=${JSON.stringify(value)}` }} />
      <PipelineProvider value={value}>
        <div className="flex min-h-dvh flex-1 flex-col">
          {previewReadOnly() ? (
            <p role="status" className="bg-accent-warm-bg px-4 py-2 text-center text-sm font-semibold text-accent-warm-dark">
              {PREVIEW_READ_ONLY}
            </p>
          ) : null}
          {children}
          <PoweredBy />
        </div>
      </PipelineProvider>
    </>
  );
}

async function isSignedIn(): Promise<boolean> {
  const jar = await cookies();
  return verifySessionToken(jar.get(SESSION_COOKIE)?.value, process.env.APP_SECRET);
}
