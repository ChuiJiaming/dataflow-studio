import type { Metadata } from "next";
import localFont from "next/font/local";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import "./globals.css";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/theme-provider";

const appMono = localFont({
  src: "../public/fonts/SFNSMono.ttf",
  variable: "--font-mono-local",
  display: "swap",
  fallback: ["monospace"],
});

export const metadata: Metadata = {
  title: "精准资助服务系统",
  description: "精准资助数据分析与审计管理平台",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className={`${appMono.variable} font-sans`} suppressHydrationWarning>
      <body className="font-sans antialiased">
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
          <NuqsAdapter>
            <TooltipProvider delay={120}>
              {children}
              <Toaster richColors position="top-right" />
            </TooltipProvider>
          </NuqsAdapter>
        </ThemeProvider>
      </body>
    </html>
  );
}
