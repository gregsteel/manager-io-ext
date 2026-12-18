import type { Metadata, Viewport } from "next";
import { Outfit } from "next/font/google";
import { getBrand } from "@/lib/brand";
import "./globals.css";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  display: "swap",
});

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  const { appName } = getBrand();
  return {
  title: appName,
  description: "Capture a receipt and save it on the server.",
  applicationName: appName,
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: appName,
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: "/icon",
    apple: "/apple-icon",
  },
  manifest: "/manifest.webmanifest",
  };
}

export function generateViewport(): Viewport {
  return {
  themeColor: getBrand().themeColor ?? "#e8eef2",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  };
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  const buildSha = process.env.BUILD_SHA ?? "unknown";
  const buildTime = process.env.BUILD_TIME ?? "unknown";

  const { themeColor } = getBrand();
  const accentStyle = themeColor
    ? ({
        "--accent": themeColor,
        "--accent-pressed": `color-mix(in srgb, ${themeColor} 80%, black)`,
        "--accent-soft": `color-mix(in srgb, ${themeColor} 18%, white)`,
      } as React.CSSProperties)
    : undefined;

  return (
    <html
      lang="en"
      className={`${outfit.variable} h-full antialiased`}
      style={accentStyle}
    >
      <body className="min-h-dvh bg-background font-sans text-foreground">
        <div
          className="min-h-dvh"
          style={{
            background:
              "radial-gradient(120% 80% at 50% -10%, #f7fafc 0%, transparent 55%), linear-gradient(180deg, var(--background) 0%, var(--background-deep) 100%)",
          }}
        >
          {children}
        </div>
        <p className="pointer-events-none fixed bottom-1 right-2 z-40 text-[10px] text-muted/60">
          {buildSha} · {buildTime}
        </p>
      </body>
    </html>
  );
}
