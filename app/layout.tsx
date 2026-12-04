import type { Metadata } from "next";
import "./globals.css";
import "./theme.css";
import ToolShell from "./tool-shell";

export const metadata: Metadata = {
  title: "Glyphly",
  description: "Turn found lettering into a usable typographic direction.",
  icons: { icon: "/favicon-clean.svg" },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <ToolShell />
      </body>
    </html>
  );
}
