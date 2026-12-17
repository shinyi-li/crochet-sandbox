import { Fredoka, Nunito } from "next/font/google"
import type { ReactNode } from "react"
import "./globals.css"

const heading = Fredoka({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-heading" })
const body = Nunito({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--font-body" })

export const metadata = {
  title: "Crochet sandbox",
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${heading.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  )
}
