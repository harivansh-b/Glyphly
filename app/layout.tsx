import type { Metadata, Viewport } from "next";
import { Gabarito } from "next/font/google";
import "./globals.css";
import "./scenes.css";

const type = Gabarito({ subsets: ["latin"], variable: "--type" });

export const metadata: Metadata = {
  title: "Glyphly",
  description:
    "Write the alphabet on paper, take a photo, and get your handwriting as a font you can use in any app. Free, with no account.",
  icons: { icon: "/favicon-clean.svg" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#2340e0" },
    { media: "(prefers-color-scheme: dark)", color: "#0d1640" },
  ],
};

// Runs before paint so a saved theme never flashes.
const theme = `try{const t=localStorage.getItem("theme");if(t==="dark"||t==="light")document.documentElement.dataset.theme=t}catch{}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={type.variable} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: theme }} />
        {children}
      </body>
    </html>
  );
}
