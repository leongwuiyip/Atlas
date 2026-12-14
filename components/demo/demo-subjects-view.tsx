'use client'

import SubjectsView from '@/components/subjects/subjects-view'
import { useDemo } from '@/lib/demo/provider'
import { buildDemoSubjectsManagementData } from '@/lib/demo/selectors'

export function DemoSubjectsView() {
  const { state, addSubject, archiveSubject } = useDemo()
  const { activeSubjects, archivedSubjects, availableSubjects } =
    buildDemoSubjectsManagementData(state)

  return (
    <SubjectsView
      subjects={activeSubjects}
      availableSubjects={availableSubjects}
      archivedSubjects={archivedSubjects}
      demoMode
      hrefPrefix="/demo/subjects"
      readinessDisclosure="Demo readiness scores are browser-local estimates."
      onAddDemo={addSubject}
      onArchiveDemo={archiveSubject}
      onRestoreDemo={addSubject}
    />
  )
}
