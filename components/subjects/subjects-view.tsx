'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Archive, BookOpen, RotateCcw } from 'lucide-react'
import SubjectCard from '@/components/subjects/subject-card'
import SubjectManager from '@/components/subjects/subject-manager'
import RouteSelectionBanner from '@/components/subjects/route-selection-banner'
import type { SubjectEnrollmentMutationResult, SubjectWithProgress } from '@/lib/actions/subjects'
import type { Subject } from '@/types'

interface SubjectsViewProps {
  subjects: SubjectWithProgress[]
  availableSubjects: Subject[]
  archivedSubjects?: SubjectWithProgress[]
  demoMode?: boolean
  hrefPrefix?: string
  readinessDisclosure?: string
  onAddDemo?: (subjectId: string) => Promise<SubjectEnrollmentMutationResult> | SubjectEnrollmentMutationResult
  onArchiveDemo?: (enrollmentId: string) => Promise<SubjectEnrollmentMutationResult> | SubjectEnrollmentMutationResult
  onRestoreDemo?: (subjectId: string) => Promise<SubjectEnrollmentMutationResult> | SubjectEnrollmentMutationResult
}

export default function SubjectsView({
  subjects,
  availableSubjects,
  archivedSubjects = [],
  demoMode = false,
  hrefPrefix = '/subjects',
  readinessDisclosure,
  onAddDemo,
  onArchiveDemo,
  onRestoreDemo,
}: SubjectsViewProps) {
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const unconfirmed = demoMode ? [] : subjects.filter((s) => s.enrollment.study_route === 'unconfirmed')

  const handleRestore = async (subjectId: string) => {
    if (demoMode && !onRestoreDemo) {
      setRestoreError('Demo subject restore handler is unavailable.')
      return
    }
    setRestoreError(null)
    if (onRestoreDemo) {
      const result = await onRestoreDemo(subjectId)
      if (result.error) {
        setRestoreError(result.error)
      }
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Route selection prompt banner if any subject is unconfirmed */}
      {unconfirmed.length > 0 && (
        <RouteSelectionBanner
          unconfirmedSubjects={unconfirmed.map((s) => ({
            enrollment: s.enrollment,
            subject: s.subject,
          }))}
        />
      )}

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h1 className="text-heading-1" style={{ margin: 0 }}>
            My Subjects
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', margin: '4px 0 0' }}>
            {subjects.length} subject{subjects.length !== 1 ? 's' : ''} enrolled
          </p>
          {readinessDisclosure && (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.78rem', margin: '4px 0 0' }}>
              {readinessDisclosure}
            </p>
          )}
        </div>
        <SubjectManager
          activeSubjects={subjects}
          availableSubjects={availableSubjects}
          demoMode={demoMode}
          onAddDemo={onAddDemo}
          onArchiveDemo={onArchiveDemo}
        />
      </div>

      {subjects.length === 0 ? (
        <div
          style={{
            textAlign: 'center',
            padding: '64px 32px',
            background: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-lg)',
          }}
        >
          <BookOpen size={40} style={{ color: 'var(--text-muted)', marginBottom: 16 }} />
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: 0 }}>
            No subjects enrolled. Complete onboarding or add a subject to get started.
          </p>
        </div>
      ) : (
        <div className="subjects-grid">
          {subjects.map((s) => (
            <SubjectCard key={s.subject.id} data={s} hrefPrefix={hrefPrefix} />
          ))}
        </div>
      )}

      {archivedSubjects.length > 0 && (
        <section aria-label="Archived sample subjects" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <h2 className="text-heading-3" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Archive size={16} aria-hidden="true" />
              Archived subjects ({archivedSubjects.length})
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Archived subjects stop generating new missions, while their chapter progress, past papers, and XP remain preserved.
            </p>
          </div>
          {restoreError && (
            <p role="alert" style={{ margin: 0, fontSize: '0.82rem', color: 'var(--error)' }}>
              {restoreError}
            </p>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {archivedSubjects.map(({ subject, completedChapters, totalChapters }) => (
              <div
                key={subject.id}
                className="card"
                style={{
                  padding: '14px 18px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12,
                  opacity: 0.85,
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ width: 10, height: 10, borderRadius: '50%', background: subject.color_hex }} />
                    <strong>{subject.name}</strong>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {subject.code} · Archived
                    </span>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                    {completedChapters}/{totalChapters} chapters preserved
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Link
                    href={`${hrefPrefix}/${subject.id}`}
                    className="btn btn-ghost touch-target-btn"
                    style={{ minHeight: 44, fontSize: '0.82rem' }}
                  >
                    Inspect
                  </Link>
                  <button
                    type="button"
                    className="btn btn-primary touch-target-btn"
                    onClick={() => void handleRestore(subject.id)}
                    aria-label={`Restore ${subject.name}`}
                    style={{ minHeight: 44, fontSize: '0.82rem', gap: 6 }}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>Restore</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
