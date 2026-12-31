import crypto from 'node:crypto'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { getAuthenticatedContext } from '@/lib/supabase/authenticated'
import {
  Calculator, Sigma, Zap, FlaskConical, Leaf, Code2, TrendingUp,
  BookOpen, Globe, Type, BookMarked, Brain, Users, Briefcase,
  Receipt, Scale, Film, Waves, GraduationCap, ArrowLeft,
  type LucideIcon,
} from 'lucide-react'
import { getSubjectDetail } from '@/lib/actions/subjects'
import { getTargetGradePlan } from '@/lib/actions/target-planner'
import RouteSelectionBanner from '@/components/subjects/route-selection-banner'
import SubjectDetailClientShell from '@/components/subjects/subject-detail-client'
import { resolveSubjectDetailView } from '@/components/subjects/subject-view-tabs'

const ICON_MAP: Record<string, LucideIcon> = {
  Calculator, Sigma, Zap, FlaskConical, Leaf, Code2, TrendingUp,
  BookOpen, Globe, Type, BookMarked, Brain, Users, Briefcase,
  Receipt, Scale, Film, Waves,
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ subjectId: string }>
}): Promise<Metadata> {
  const { subjectId } = await params
  const data = await getSubjectDetail(subjectId)
  return { title: data?.subject.name ?? 'Subject' }
}

export default async function SubjectDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ subjectId: string }>
  searchParams?: Promise<{ view?: string | string[] }>
}) {
  const { subjectId } = await params
  const resolvedSearchParams = searchParams ? await searchParams : {}
  const activeView = resolveSubjectDetailView(resolvedSearchParams.view)

  const [authContext, data, initialTargetPlan] = await Promise.all([
    getAuthenticatedContext(),
    getSubjectDetail(subjectId),
    getTargetGradePlan(subjectId),
  ])
  if (!data) notFound()

  const accountScope = authContext.user?.id
    ? crypto.createHash('sha256').update(authContext.user.id).digest('hex').slice(0, 16)
    : undefined

  const {
    subject,
    enrollment,
    groups,
    paperSelections,
    stageResults,
    eligibleCarryForwardSittings,
    eligibleCarryForwardSittingsByRoute,
    totalChapters,
    completedChapters,
    inProgressChapters,
    avgConfidence,
    as_readiness,
    a2_readiness,
    daysUntilExam,
  } = data

  const Icon = ICON_MAP[subject.icon] ?? GraduationCap

  const examLabel =
    daysUntilExam !== null
      ? daysUntilExam < 0
        ? 'Exam passed'
        : daysUntilExam === 0
        ? 'Exam today!'
        : `${daysUntilExam} days until exam`
      : null

  const examColor =
    daysUntilExam !== null && daysUntilExam <= 14
      ? 'var(--danger)'
      : daysUntilExam !== null && daysUntilExam <= 60
      ? 'var(--warning)'
      : 'var(--text-muted)'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28, maxWidth: 780 }}>
      {/* Back link */}
      <Link
        href="/subjects"
        className="touch-target-btn"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          minHeight: 44,
          color: 'var(--text-muted)',
          fontSize: '0.875rem',
          textDecoration: 'none',
          fontWeight: 500,
        }}
      >
        <ArrowLeft size={15} />
        All subjects
      </Link>

      {/* Unconfirmed route banner if needed */}
      {enrollment.study_route === 'unconfirmed' && (
        <RouteSelectionBanner
          unconfirmedSubjects={[{ enrollment, subject }]}
        />
      )}

      <SubjectDetailClientShell
        key={subject.id}
        subject={subject}
        enrollment={enrollment}
        headerIcon={<Icon size={24} color={subject.color_hex} strokeWidth={2} />}
        paperSelections={paperSelections}
        stageResults={stageResults}
        eligibleCarryForwardSittings={eligibleCarryForwardSittings}
        eligibleCarryForwardSittingsByRoute={eligibleCarryForwardSittingsByRoute}
        initialTargetPlan={initialTargetPlan}
        asReadiness={as_readiness}
        a2Readiness={a2_readiness}
        groups={groups}
        totalChapters={totalChapters}
        completedChapters={completedChapters}
        inProgressChapters={inProgressChapters}
        avgConfidence={avgConfidence}
        activeView={activeView}
        accountScope={accountScope}
        examLabel={examLabel}
        examColor={examColor}
      />
    </div>
  )
}
