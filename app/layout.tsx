import "@livekit/components-styles";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import AnizoniBootSplash from "./AnizoniBootSplash";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Anizoni", template: "%s | Anizoni" },
  description: "Anizoni — anime, community and friends. Enter a world built for anime fans.",
  manifest: "/manifest.json",
  applicationName: "Anizoni",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Anizoni",
  },
  icons: {
    icon: "/favicon.ico",
    shortcut: "/favicon.ico",
    apple: "/apple-icon.png",
  },
  openGraph: {
    title: "Anizoni",
    description: "Anime, community and friends — enter the Anizoni World.",
    siteName: "Anizoni",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#090014",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        {children}
        <AnizoniBootSplash />
      </body>
    </html>
  );
}
