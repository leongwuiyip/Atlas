import type { Metadata } from 'next'
import { DemoShell } from '@/components/demo/demo-shell'
import { dateInTimeZone } from '@/lib/date'
import { DemoProvider } from '@/lib/demo/provider'
import { DEMO_TIMEZONE } from '@/lib/demo/seed'

export const metadata: Metadata = {
  title: 'Recruiter Demo | A-Level Atlas',
  description: 'Explore A-Level Atlas without signing in using clearly labelled sample student data.',
}

export default function DemoLayout({ children }: { children: React.ReactNode }) {
  const initialSeedDate = dateInTimeZone(new Date(), DEMO_TIMEZONE)

  return (
    <DemoProvider initialSeedDate={initialSeedDate}>
      <DemoShell>{children}</DemoShell>
    </DemoProvider>
  )
}
