import type { Metadata, Viewport } from "next";
import { Anybody, Instrument_Sans } from "next/font/google";
import "./globals.css";
import "./scenes.css";

const display = Anybody({ axes: ["wdth"], subsets: ["latin"], variable: "--display" });
const body = Instrument_Sans({ subsets: ["latin"], variable: "--body" });

export const metadata: Metadata = {
  title: "Glyphly",
  description:
    "Add a photo of hand-drawn or printed letters. Glyphly traces each one and gives you a font file you can install.",
  icons: { icon: "/favicon-clean.svg" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e76549" },
    { media: "(prefers-color-scheme: dark)", color: "#3a130b" },
  ],
};

// Runs before paint so a saved theme never flashes.
const theme = `try{const t=localStorage.getItem("theme");if(t==="dark"||t==="light")document.documentElement.dataset.theme=t}catch{}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: theme }} />
        {children}
      </body>
    </html>
  );
}
