'use client'

import DashboardView from '@/components/dashboard/dashboard-view'
import { useDemo } from '@/lib/demo/provider'
import { buildDemoDashboardData } from '@/lib/demo/selectors'

export function DemoDashboardView() {
  const { state, completeMission, undoMission, replaceMission } = useDemo()
  const data = buildDemoDashboardData(state)

  return (
    <DashboardView
      initialData={data}
      unconfirmedSubjects={[]}
      demoMode
      subjectsHrefPrefix="/demo/subjects"
      onCompleteMissionDemo={completeMission}
      onUndoMissionDemo={undoMission}
      onReplaceMissionDemo={replaceMission}
      readinessDisclosure="Demo readiness is a browser-local estimate (not computed by the database RPC)."
    />
  )
}
