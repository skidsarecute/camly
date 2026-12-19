import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import IncomingCall from "@/components/IncomingCall";
import ReturnToCall from "@/components/ReturnToCall";
import CallProvider from "@/components/CallProvider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Camly",
  description: "Find your dream E girl. Have fun the safe way.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <CallProvider>
          {children}
          <IncomingCall />
          <ReturnToCall />
        </CallProvider>
      </body>
    </html>
  );
}
