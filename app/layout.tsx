import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Geist } from "next/font/google";
import { ViewTransition } from "react";
import "./globals.css";
import { Providers } from "./providers";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const display = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"], weight: ["600", "700", "800"] });

export const metadata: Metadata = {
  title: "PawSaathi: animal rescue coordination",
  description: "Report an animal in need. AI-assisted triage and rescue coordination (hackathon prototype).",
};
export const viewport: Viewport = { themeColor: "#0f766e", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${display.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-[#f7f4ee] font-sans text-stone-900">
        <Providers>
          {/* crossfades between pages on supporting browsers; no effect elsewhere */}
          <ViewTransition>{children}</ViewTransition>
        </Providers>
      </body>
    </html>
  );
}
