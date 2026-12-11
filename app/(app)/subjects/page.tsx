import type { Metadata } from 'next'
import { getAvailableMvpSubjects, getSubjectsWithProgress } from '@/lib/actions/subjects'
import SubjectsView from '@/components/subjects/subjects-view'

export const metadata: Metadata = { title: 'Subjects' }

export default async function SubjectsPage() {
  const [subjects, availableSubjects] = await Promise.all([
    getSubjectsWithProgress(),
    getAvailableMvpSubjects(),
  ])

  return (
    <SubjectsView
      subjects={subjects}
      availableSubjects={availableSubjects}
    />
  )
}
