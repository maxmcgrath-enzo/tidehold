import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Tidehold • Real-Time Strategy',
  description:
    'Build a medieval town, command an army and advance through four ages. Play solo or join online battles with up to eight players.',
  icons: { icon: '/favicon.svg' },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
