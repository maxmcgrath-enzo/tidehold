import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Tidehold • Real-Time Strategy',
  description:
    'Fortify your settlement, advance through four ages and besiege the rival Town Hall in a solo skirmish or a two-player battle.',
  icons: { icon: '/favicon.svg' },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
