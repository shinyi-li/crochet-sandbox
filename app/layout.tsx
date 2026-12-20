import { Fredoka, Nunito } from "next/font/google"
import type { ReactNode } from "react"
import "./globals.css"
import { THEME_BOOT_SCRIPT } from "./themeBoot"

const heading = Fredoka({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-heading" })
const body = Nunito({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--font-body" })

export const metadata = {
  title: "Crochet sandbox",
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The boot script sets data-theme before React hydrates, so the server's
    // markup and the browser's differ on that one attribute by design.
    <html lang="en" className={`${heading.variable} ${body.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  )
}
