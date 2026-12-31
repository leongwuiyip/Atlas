import { describe, it, expect, beforeEach, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { evaluateProxyRouteRule } from '@/lib/auth/route-guard'
import { createDemoSeedState, buildDemoCatalogue } from '@/lib/demo/seed'
import {
  DEMO_STORAGE_KEY,
  loadDemoState,
  parseDemoState,
  resetDemoStorage,
  saveDemoState,
} from '@/lib/demo/storage'
import {
  demoAddSubject,
  demoArchiveSubject,
  demoCompleteMission,
  demoConfigureSubjectRoute,
  demoDeletePracticeSession,
  demoLogFullPaper,
  demoLogQuestionPractice,
  demoReplaceMission,
  demoTagPaperStage,
  demoTransitionToA2,
  demoUndoMission,
  demoUpdateChapterNotes,
  demoUpdateExamDate,
  demoUpdateFullPaper,
  demoUpdatePaperQuestions,
  demoUpdateQuestionPractice,
  demoUpdateTargetGrade,
  type DemoFullPaperInput,
} from '@/lib/demo/reducer'
import {
  buildDemoDashboardData,
  buildDemoLogsData,
  buildDemoStatsChapterAccuracy,
  buildDemoStatsOverview,
  buildDemoStatsStudyIndicators,
  buildDemoSubjectDetail,
  buildDemoSubjectsManagementData,
  resolveDemoPaperBreakdownEligibility,
} from '@/lib/demo/selectors'
import {
  clearSessionCache,
  getCachedStatsOverview,
  setCachedStatsOverview,
  setSessionUserId,
} from '@/lib/session-cache'

describe('Recruiter Demo Isolation & State Integrity', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
    clearSessionCache()
    vi.restoreAllMocks()
  })

  it('persists demo state under isolated sessionStorage key and preserves across reload', () => {
    const initial = loadDemoState()
    expect(initial.status).toBe('persisted')
    expect(window.sessionStorage.getItem(DEMO_STORAGE_KEY)).not.toBeNull()

    const { nextState } = demoCompleteMission(initial.state, 'demo-mission-1')
    expect(saveDemoState(nextState)).toBe('persisted')

    const reloaded = loadDemoState()
    expect(reloaded.status).toBe('persisted')
    expect(reloaded.state.missions.find((m) => m.id === 'demo-mission-1')?.status).toBe('completed')
    expect(reloaded.state.profile.total_xp).toBeGreaterThan(initial.state.profile.total_xp)
  })

  it('resets demo state cleanly to initial sample student data', () => {
    const initial = loadDemoState()
    const { nextState } = demoCompleteMission(initial.state, 'demo-mission-1')
    saveDemoState(nextState)

    const reset = resetDemoStorage()
    expect(reset.status).toBe('persisted')
    expect(
      reset.state.missions
        .filter((m) => m.mission_date === reset.state.seedDate)
        .every((m) => m.status === 'pending')
    ).toBe(true)
    expect(reset.state.profile.total_xp).toBe(initial.state.profile.total_xp)
  })

  it('falls back gracefully to in-memory state when sessionStorage throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })

    const loaded = loadDemoState()
    expect(loaded.status).toBe('memory_fallback')
    expect(loaded.state.profile.username).toBe('maya_sample')
    expect(saveDemoState(loaded.state)).toBe('memory_fallback')
    expect(resetDemoStorage().status).toBe('memory_fallback')
  })

  it('rejects malformed, incompatible, oversized, and adversarial saved state', () => {
    // 1. Malformed JSON
    expect(parseDemoState('{not-json')).toBeNull()

    // 2. Incompatible schemaVersion
    const seed = createDemoSeedState('2026-12-09')
    expect(parseDemoState(JSON.stringify({ ...seed, schemaVersion: 999 }))).toBeNull()

    // 3. Adversarial prototype-pollution keys
    const protoPayload = '{"schemaVersion":1,"__proto__":{"polluted":true}}'
    expect(parseDemoState(protoPayload)).toBeNull()
    expect(parseDemoState(JSON.stringify({ ...seed, extra: { constructor: {} } }))).toBeNull()

    // 4. Score invariant violation (score_raw > score_max)
    const badPaper = {
      ...seed,
      papers: [{ ...seed.papers[0], score_raw: 999, score_max: 75 }],
    }
    expect(parseDemoState(JSON.stringify(badPaper))).toBeNull()

    // 5. Oversized payload
    expect(parseDemoState('x'.repeat(300_000))).toBeNull()

    // 6. Deeply nested arrays and objects (must return null without throwing RangeError)
    const deepArray50 = `${'['.repeat(50)}1${']'.repeat(50)}`
    expect(() => parseDemoState(deepArray50)).not.toThrow()
    expect(parseDemoState(deepArray50)).toBeNull()

    const deepArray15k = `${'['.repeat(15_000)}1${']'.repeat(15_000)}`
    expect(() => parseDemoState(deepArray15k)).not.toThrow()
    expect(parseDemoState(deepArray15k)).toBeNull()

    const deepObj50 = `${'{"a":'.repeat(50)}1${'}'.repeat(50)}`
    expect(() => parseDemoState(deepObj50)).not.toThrow()
    expect(parseDemoState(deepObj50)).toBeNull()

    const deepObj10k = `${'{"a":'.repeat(10_000)}1${'}'.repeat(10_000)}`
    expect(() => parseDemoState(deepObj10k)).not.toThrow()
    expect(parseDemoState(deepObj10k)).toBeNull()

    // 7. Forbidden key at depth inside object/array
    let nestedForbidden: Record<string, unknown> = { prototype: { polluted: true } }
    for (let i = 0; i < 10; i += 1) {
      nestedForbidden = { level: [nestedForbidden] }
    }
    expect(parseDemoState(JSON.stringify({ ...seed, nestedForbidden }))).toBeNull()

    // 8. loadDemoState recovers from corrupt and deeply-nested storage as 'recovered_from_corrupt'
    window.sessionStorage.setItem(DEMO_STORAGE_KEY, '{corrupt')
    const recovered = loadDemoState()
    expect(recovered.status).toBe('recovered_from_corrupt')
    expect(recovered.state.profile.username).toBe('maya_sample')

    window.sessionStorage.setItem(DEMO_STORAGE_KEY, deepArray15k)
    const recoveredDeep = loadDemoState()
    expect(recoveredDeep.status).toBe('recovered_from_corrupt')
    expect(recoveredDeep.state.profile.username).toBe('maya_sample')
  })

  it('supports mission completion, undo, and replacement while preserving unrelated records', () => {
    const seed = createDemoSeedState('2026-12-09')
    const initialPapersCount = seed.papers.length

    // Complete (advances Maya Lin's 6-day streak to 7 -> +45 mission + 150 streak_bonus_7 + 150 streak_7)
    const completed = demoCompleteMission(seed, 'demo-mission-1', '2026-12-09T10:00:00.000Z')
    expect(completed.error).toBeUndefined()
    expect(completed.nextState.profile.total_xp).toBe(seed.profile.total_xp + 45 + 150 + 150)
    expect(completed.nextState.papers).toHaveLength(initialPapersCount)

    // Undo
    const undone = demoUndoMission(completed.nextState, 'demo-mission-1', '2026-12-09T10:05:00.000Z')
    expect(undone.error).toBeUndefined()
    expect(undone.nextState.profile.total_xp).toBe(seed.profile.total_xp)
    expect(undone.nextState.missions[0].status).toBe('pending')

    // Replace
    const replaced = demoReplaceMission(undone.nextState, 'demo-mission-1', '2026-12-09T10:06:00.000Z')
    expect(replaced.error).toBeUndefined()
    expect(replaced.nextState.missions[0].id).not.toBe('demo-mission-1')
    expect(replaced.nextState.missions.filter((m) => m.status !== 'skipped')).toHaveLength(seed.missions.length)
    expect(replaced.nextState.papers).toHaveLength(initialPapersCount)
  })

  it('logs full paper and question practice and recomputes analytics coherently', () => {
    const seed = createDemoSeedState('2026-12-09')
    const beforeOverview = buildDemoStatsOverview(seed, 'demo-subj-9709')
    const beforePapersCount = Number(beforeOverview.summaryStats[0].value)

    // Log full paper
    const paperRes = demoLogFullPaper(seed, {
      subjectId: 'demo-subj-9709',
      stage: 'as',
      subjectPaperId: 'demo-sp-9709-p1',
      paperNumber: 1,
      paperCode: '9709/12/M/J/25',
      year: 2025,
      session: 'may_jun',
      attemptedAt: '2026-12-09',
      scoreRaw: 70,
      scoreMax: 75,
      timeTakenMins: 95,
      notes: 'Clean run',
      questions: [
        {
          questionNumber: 'All',
          chapterId: 'demo-ch-9709-pure-1-1',
          marksObtained: 70,
          marksAvailable: 75,
        },
      ],
    })
    expect(paperRes.error).toBeUndefined()

    const afterPaperOverview = buildDemoStatsOverview(paperRes.nextState, 'demo-subj-9709')
    expect(Number(afterPaperOverview.summaryStats[0].value)).toBe(beforePapersCount + 1)
    expect(afterPaperOverview.trend.length).toBe(beforeOverview.trend.length + 1)

    // Log question practice
    const practiceRes = demoLogQuestionPractice(paperRes.nextState, {
      subjectId: 'demo-subj-9702',
      stage: 'as',
      sessionDate: '2026-12-09',
      title: 'Circuits follow-up',
      durationMins: 25,
      notes: null,
      provenance: { subjectPaperId: 'demo-sp-9702-p2', paperNumber: 2 },
      items: [
        {
          itemOrder: 1,
          questionLabel: 'Q2',
          marksObtained: 18,
          marksAvailable: 20,
          chapterIds: ['demo-ch-9702-as-core-10'],
          provenanceMode: 'inherit',
        },
      ],
    })
    expect(practiceRes.error).toBeUndefined()

    const physicsAccuracy = buildDemoStatsChapterAccuracy(practiceRes.nextState, 'demo-subj-9702')
    const circuitsRow = physicsAccuracy.find((c) => c.chapter_id === 'demo-ch-9702-as-core-10')
    expect(circuitsRow).toBeDefined()
    expect(circuitsRow!.attempt_count).toBeGreaterThan(1)

    const indicators = buildDemoStatsStudyIndicators(practiceRes.nextState, 'demo-subj-9702')
    expect(indicators.length).toBeGreaterThan(0)
    expect(indicators[0].predicted.predictedPercentage).not.toBeNull()

    // Chapter notes update preserves papers/sessions
    const afterNotes = demoUpdateChapterNotes(practiceRes.nextState, 'demo-ch-9702-as-core-10', 'complete')
    expect(afterNotes.papers).toHaveLength(paperRes.nextState.papers.length)
    expect(afterNotes.practiceSessions).toHaveLength(practiceRes.nextState.practiceSessions.length)
  })

  it('keeps demo storage separate from authenticated session-cache namespace across transitions and reset', () => {
    // 1. Authenticated session caches user-A stats
    setSessionUserId('real-user-123')
    setCachedStatsOverview(
      null,
      {
        subjectId: null,
        trend: [],
        trendSubjects: [],
        summaryStats: [{ label: 'Papers logged', value: 99 }],
        componentStats: [],
        activeSubjectName: null,
        timestamp: Date.now(),
      },
      'real-user-123'
    )

    // 2. Enter demo, mutate demo state, reset demo, and corrupt demo storage
    const demoLoaded = loadDemoState()
    expect(demoLoaded.state.papers.length).not.toBe(99)
    const { nextState } = demoCompleteMission(demoLoaded.state, 'demo-mission-1')
    saveDemoState(nextState)
    resetDemoStorage()
    window.sessionStorage.setItem(DEMO_STORAGE_KEY, '{corrupt')
    expect(loadDemoState().status).toBe('recovered_from_corrupt')

    // 3. Authenticated cache is untouched; signing out/switching user clears authenticated cache without touching demo
    expect(getCachedStatsOverview(null)?.summaryStats[0].value).toBe(99)
    expect(window.sessionStorage.getItem(DEMO_STORAGE_KEY)).not.toContain('real-user-123')

    setSessionUserId(null)
    expect(getCachedStatsOverview(null)).toBeNull()
    expect(loadDemoState().state.profile.username).toBe('maya_sample')
  })

  it('preserves global route guards: /demo is public while /dashboard and /subjects remain protected', () => {
    expect(evaluateProxyRouteRule({ pathname: '/demo', hasValidClaims: false }).action).toBe('next')
    expect(evaluateProxyRouteRule({ pathname: '/demo/stats', hasValidClaims: false }).action).toBe('next')
    expect(evaluateProxyRouteRule({ pathname: '/dashboard', hasValidClaims: false })).toEqual({
      action: 'redirect',
      destination: '/login',
      searchParams: { next: '/dashboard' },
    })
    expect(evaluateProxyRouteRule({ pathname: '/subjects', hasValidClaims: false })).toEqual({
      action: 'redirect',
      destination: '/login',
      searchParams: { next: '/subjects' },
    })
  })

  it('verifies demo modules never import Supabase clients or runtime server actions', () => {
    const root = process.cwd()
    const demoDirs = ['app/demo', 'components/demo', 'lib/demo']

    for (const dir of demoDirs) {
      const fullDir = path.join(root, dir)
      const walk = (current: string): string[] => {
        const entries = fs.readdirSync(current, { withFileTypes: true })
        return entries.flatMap((entry) => {
          const p = path.join(current, entry.name)
          return entry.isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(entry.name) ? [p] : []
        })
      }
      for (const file of walk(fullDir)) {
        const content = fs.readFileSync(file, 'utf8')
        const importStatements = content.match(/^import\s+[\s\S]*?from\s+['"][^'"]+['"]/gm) ?? []
        for (const stmt of importStatements) {
          expect(stmt, `Forbidden supabase import in ${file}`).not.toMatch(/from\s+['"]@\/lib\/supabase\//)
          if (!/^import\s+type\b/.test(stmt)) {
            expect(stmt, `Forbidden runtime server action import in ${file}`).not.toMatch(
              /from\s+['"]@\/lib\/actions\//
            )
          }
        }
      }
    }
  })

  it('rejects unauthenticated protected server mutations cleanly', async () => {
    vi.doMock('@/lib/supabase/authenticated', () => ({
      getAuthenticatedContext: async () => ({ user: null }),
    }))
    vi.doMock('@/lib/supabase/server', () => ({
      createClient: async () => ({
        auth: {
          getUser: async () => ({ data: { user: null } }),
        },
      }),
    }))
    vi.doMock('next/cache', () => ({
      revalidatePath: vi.fn(),
    }))

    const { completeMission, undoMission, replaceMission } = await import('@/lib/actions/dashboard')
    const { updateChapterStatus } = await import('@/lib/actions/chapters')
    const { updateTargetGrade } = await import('@/lib/actions/subjects')
    const { createPracticeSession } = await import('@/lib/actions/practice-sessions')

    const cRes = await completeMission('demo-mission-1')
    expect(cRes.error).toBe('Not authenticated')
    expect(cRes.result).toBeUndefined()

    const uRes = await undoMission('demo-mission-1')
    expect(uRes.error).toBe('Not authenticated')

    const rRes = await replaceMission('demo-mission-1')
    expect(rRes.error).toBe('Not authenticated')

    const chRes = await updateChapterStatus('demo-ch-9709-pure-1-1', 'complete')
    expect(chRes.error).toBe('Not authenticated')

    const tgRes = await updateTargetGrade('00000000-0000-4000-8000-000000000001', 'A*')
    expect(tgRes.error).toBe('Not authenticated')

    const pRes = await createPracticeSession({
      subjectId: '00000000-0000-4000-8000-000000000001',
      stage: 'as',
      sessionDate: '2026-12-09',
      items: [
        {
          itemOrder: 1,
          marksObtained: 10,
          marksAvailable: 20,
          chapterIds: ['00000000-0000-4000-8000-000000000002'],
          provenanceMode: 'none',
        },
      ],
    })
    expect(pRes.error).toMatch(/Not authenticated/)
  })

  it('supports target-grade updates, persistence, validation, and reset', () => {
    const initial = loadDemoState()
    expect(initial.state.targetGrades['demo-subj-9709']).toBe('A*')

    const invalidSubj = demoUpdateTargetGrade(initial.state, 'unknown-subj', 'B')
    expect(invalidSubj.error).toBeDefined()

    const updated = demoUpdateTargetGrade(initial.state, 'demo-subj-9709', 'B')
    expect(updated.error).toBeUndefined()
    expect(updated.nextState.targetGrades['demo-subj-9709']).toBe('B')
    expect(updated.nextState.papers).toHaveLength(initial.state.papers.length)

    saveDemoState(updated.nextState)
    expect(loadDemoState().state.targetGrades['demo-subj-9709']).toBe('B')

    const reset = resetDemoStorage()
    expect(reset.state.targetGrades['demo-subj-9709']).toBe('A*')
  })

  it('supports multi-question create, edit, delete, and full-paper breakdown validation', () => {
    const seed = createDemoSeedState('2026-12-09')

    // Multi-question create
    const created = demoLogQuestionPractice(seed, {
      subjectId: 'demo-subj-9709',
      stage: 'as',
      sessionDate: '2026-12-09',
      title: 'Multi-question P1 set',
      durationMins: 30,
      notes: null,
      provenance: { subjectPaperId: 'demo-sp-9709-p1', paperNumber: 1, sourceLabel: 'Past paper' },
      items: [
        {
          itemOrder: 1,
          questionLabel: 'Q1',
          marksObtained: 8,
          marksAvailable: 10,
          chapterIds: ['demo-ch-9709-pure-1-1'],
          provenanceMode: 'inherit',
        },
        {
          itemOrder: 2,
          questionLabel: 'Q2',
          marksObtained: 6,
          marksAvailable: 10,
          chapterIds: ['demo-ch-9709-pure-1-2'],
          provenanceMode: 'inherit',
        },
      ],
    })
    expect(created.error).toBeUndefined()
    const createdSession = created.nextState.practiceSessions.find((s) => s.id === created.sessionId)!
    expect(createdSession.items).toHaveLength(2)
    expect(createdSession.total_score_raw).toBe(14)
    expect(createdSession.total_score_max).toBe(20)

    // Edit session
    const edited = demoUpdateQuestionPractice(created.nextState, {
      sessionId: created.sessionId!,
      title: 'Edited P1 set',
      sessionDate: '2026-12-09',
      durationMins: 35,
      notes: null,
      provenance: { subjectPaperId: 'demo-sp-9709-p1', paperNumber: 1, sourceLabel: 'Past paper' },
      items: [
        {
          itemOrder: 1,
          questionLabel: 'Q1',
          marksObtained: 10,
          marksAvailable: 10,
          chapterIds: ['demo-ch-9709-pure-1-1'],
          provenanceMode: 'inherit',
        },
      ],
    })
    expect(edited.error).toBeUndefined()
    const editedSession = edited.nextState.practiceSessions.find((s) => s.id === created.sessionId)!
    expect(editedSession.title).toBe('Edited P1 set')
    expect(editedSession.total_score_raw).toBe(10)
    expect(editedSession.total_score_max).toBe(10)

    // Full-paper breakdown validation: impossible remainder, exact complete total, valid partial, and analytics
    // demo-paper-1 has score_raw = 61, score_max = 75
    const badMaxBreakdown = demoUpdatePaperQuestions(edited.nextState, 'demo-paper-1', [
      { chapterId: 'demo-ch-9709-pure-1-1', marksObtained: 60, marksAvailable: 80 },
    ])
    expect(badMaxBreakdown.error).toMatch(/exceed paper max/i)
    expect(badMaxBreakdown.nextState).toBe(edited.nextState)

    // Impossible remainder: 30 obtained / 65 available leaves 31 obtained in 10 remaining available!
    const impossibleRemainder = demoUpdatePaperQuestions(edited.nextState, 'demo-paper-1', [
      { chapterId: 'demo-ch-9709-pure-1-1', marksObtained: 30, marksAvailable: 65 },
    ])
    expect(impossibleRemainder.error).toMatch(/impossible remainder/i)
    expect(impossibleRemainder.nextState).toBe(edited.nextState)

    // Complete breakdown (75 available) with mismatched obtained (60 !== 61)
    const mismatchedComplete = demoUpdatePaperQuestions(edited.nextState, 'demo-paper-1', [
      { chapterId: 'demo-ch-9709-pure-1-1', marksObtained: 60, marksAvailable: 75 },
    ])
    expect(mismatchedComplete.error).toMatch(/must equal paper score/i)

    // Valid partial breakdown (20/25 -> 41 remaining in 50 available)
    const validPartial = demoUpdatePaperQuestions(edited.nextState, 'demo-paper-1', [
      { chapterId: 'demo-ch-9709-pure-1-1', marksObtained: 20, marksAvailable: 25 },
    ])
    expect(validPartial.error).toBeUndefined()
    const unrelatedPaperQsBefore = edited.nextState.paperQuestions.filter((q) => q.paper_id !== 'demo-paper-1')
    const unrelatedPaperQsAfter = validPartial.nextState.paperQuestions.filter((q) => q.paper_id !== 'demo-paper-1')
    expect(unrelatedPaperQsAfter).toEqual(unrelatedPaperQsBefore)

    // Valid complete breakdown (30/35 + 31/40 = 61/75)
    const goodBreakdown = demoUpdatePaperQuestions(validPartial.nextState, 'demo-paper-1', [
      { chapterId: 'demo-ch-9709-pure-1-1', marksObtained: 30, marksAvailable: 35 },
      { chapterId: 'demo-ch-9709-pure-1-2', marksObtained: 31, marksAvailable: 40 },
    ])
    expect(goodBreakdown.error).toBeUndefined()
    const mathAcc = buildDemoStatsChapterAccuracy(goodBreakdown.nextState, 'demo-subj-9709')
    expect(mathAcc.some((c) => c.chapter_id === 'demo-ch-9709-pure-1-1')).toBe(true)

    // Delete session preserves unrelated records
    const afterDelete = demoDeletePracticeSession(goodBreakdown.nextState, created.sessionId!)
    expect(afterDelete.practiceSessions).toHaveLength(seed.practiceSessions.length)
    expect(afterDelete.papers).toHaveLength(seed.papers.length)
  })

  it('round-trips 51+ questions and >600 minute duration through storage and rejects oversized state before saving', () => {
    const seed = createDemoSeedState('2026-12-09')

    // 51 items + 1440 mins duration + 1000 available marks on an item
    const items51 = Array.from({ length: 51 }, (_, idx) => ({
      itemOrder: idx + 1,
      questionLabel: `Q${idx + 1}`,
      marksObtained: idx === 0 ? 800 : 1,
      marksAvailable: idx === 0 ? 1000 : 2,
      chapterIds: ['demo-ch-9709-pure-1-1'],
      provenanceMode: 'none' as const,
    }))

    const res51 = demoLogQuestionPractice(seed, {
      subjectId: 'demo-subj-9709',
      stage: 'as',
      sessionDate: '2026-12-09',
      title: '51-question marathon',
      durationMins: 1440,
      notes: 'n'.repeat(1500),
      items: items51,
    })
    expect(res51.error).toBeUndefined()
    saveDemoState(res51.nextState)

    const reloaded = loadDemoState()
    expect(reloaded.status).toBe('persisted')
    const savedSession = reloaded.state.practiceSessions.find((s) => s.id === res51.sessionId)!
    expect(savedSession).toBeDefined()
    expect(savedSession.items).toHaveLength(51)
    expect(savedSession.duration_mins).toBe(1440)
    expect(savedSession.notes).toHaveLength(1500)

    // Exceeding MAX_SAVED_STATE_BYTES (512 KB) across multiple huge sessions is rejected cleanly before mutating
    let current = res51.nextState
    let rejectedError: string | undefined
    for (let batch = 0; batch < 10; batch += 1) {
      const hugeItems = Array.from({ length: 200 }, (_, idx) => ({
        itemOrder: idx + 1,
        questionLabel: `Q${idx + 1}`,
        marksObtained: 1,
        marksAvailable: 2,
        notes: 'x'.repeat(900),
        chapterIds: ['demo-ch-9709-pure-1-1'],
        provenanceMode: 'none' as const,
      }))
      const next = demoLogQuestionPractice(current, {
        subjectId: 'demo-subj-9709',
        stage: 'as',
        sessionDate: '2026-12-09',
        title: `Huge batch ${batch}`,
        durationMins: 601,
        items: hugeItems,
      })
      if (next.error) {
        rejectedError = next.error
        expect(next.nextState).toBe(current)
        break
      }
      current = next.nextState
    }
    expect(rejectedError).toMatch(/storage limit/i)
  })

  it('performs clean one-time reset for legacy pre-v6 saved session state instead of fabricating award history', () => {
    const seed = createDemoSeedState('2026-12-09')
    const { targetGrades: _omitted, ...rest } = seed
    void _omitted
    const v1Payload = {
      ...rest,
      schemaVersion: 1,
      profile: { ...seed.profile, total_xp: 1250 },
    }
    window.sessionStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(v1Payload))

    const loaded = loadDemoState()
    expect(loaded.status).toBe('recovered_from_corrupt')
    expect(loaded.state.schemaVersion).toBe(6)
    expect(loaded.state.targetGrades['demo-subj-9709']).toBe('A*')
  })

  it('enforces paper, stage, route, and legacy-mapping eligibility on full-paper breakdowns without distorting analytics', () => {
    const seed = createDemoSeedState('2026-12-09')
    const bundles = buildDemoCatalogue('2026-12-09')
    const mathBundle = bundles.find((b) => b.subject.id === 'demo-subj-9709')!
    const physicsBundle = bundles.find((b) => b.subject.id === 'demo-subj-9702')!

    const mathP1Paper = seed.papers.find(
      (p) => p.subject_id === 'demo-subj-9709' && p.subject_paper_id === 'demo-sp-9709-p1'
    )!
    expect(mathP1Paper).toBeDefined()

    const initialMathAccuracy = JSON.stringify(buildDemoStatsChapterAccuracy(seed, 'demo-subj-9709'))
    const initialPhysicsAccuracy = JSON.stringify(buildDemoStatsChapterAccuracy(seed, 'demo-subj-9702'))

    // 1. Different-paper chapter (Pure 3 on Pure 1) is rejected and preserves analytics
    const diffPaperRes = demoUpdatePaperQuestions(seed, mathP1Paper.id, [
      { chapterId: 'demo-ch-9709-pure-3-8', marksObtained: 10, marksAvailable: 15 },
    ])
    expect(diffPaperRes.error).toMatch(/eligible chapter mapped to this paper/i)
    expect(diffPaperRes.nextState).toBe(seed)
    expect(JSON.stringify(buildDemoStatsChapterAccuracy(diffPaperRes.nextState, 'demo-subj-9709'))).toBe(
      initialMathAccuracy
    )

    // 2. Wrong-stage chapter (A2 Pure 3 on AS Pure 1) is rejected
    const wrongStageChapRes = demoUpdatePaperQuestions(seed, mathP1Paper.id, [
      { chapterId: 'demo-ch-9709-pure-3-8', marksObtained: 10, marksAvailable: 15 },
    ])
    expect(wrongStageChapRes.error).toMatch(/eligible chapter mapped to this paper/i)
    expect(wrongStageChapRes.nextState).toBe(seed)

    // 3. Valid mapped chapters on Math P1 succeed and update analytics
    const validRes = demoUpdatePaperQuestions(seed, mathP1Paper.id, [
      { chapterId: 'demo-ch-9709-pure-1-1', marksObtained: 14, marksAvailable: 15 },
      { chapterId: 'demo-ch-9709-pure-1-2', marksObtained: 20, marksAvailable: 25 },
    ])
    expect(validRes.error).toBeUndefined()
    const updatedAccuracy = buildDemoStatsChapterAccuracy(validRes.nextState, 'demo-subj-9709')
    expect(updatedAccuracy.some((r) => r.chapter_id === 'demo-ch-9709-pure-1-1')).toBe(true)

    // 4. Locked-stage paper (Physics P4 A2 when Physics is staged at AS) is not editable
    const lockedPhysicsPaper = {
      ...seed.papers.find((p) => p.subject_id === 'demo-subj-9702')!,
      id: 'demo-paper-locked-a2',
      subject_paper_id: 'demo-sp-9702-p4',
      paper_number: 4,
      paper_code: '9702/42/M/J/25',
      stage: 'a2' as const,
    }
    const lockedElig = resolveDemoPaperBreakdownEligibility(physicsBundle, lockedPhysicsPaper)
    expect(lockedElig.editable).toBe(false)
    expect(lockedElig.eligibleChapterIds).toEqual([])

    const stateWithLockedPaper = { ...seed, papers: [lockedPhysicsPaper, ...seed.papers] }
    const lockedSubmit = demoUpdatePaperQuestions(stateWithLockedPaper, lockedPhysicsPaper.id, [
      { chapterId: 'demo-ch-9702-a2-core-12', marksObtained: 10, marksAvailable: 20 },
    ])
    expect(lockedSubmit.error).toMatch(/no chapters are eligible/i)
    expect(lockedSubmit.nextState).toBe(stateWithLockedPaper)
    expect(JSON.stringify(buildDemoStatsChapterAccuracy(lockedSubmit.nextState, 'demo-subj-9702'))).toBe(
      initialPhysicsAccuracy
    )

    // 5. Legacy (subject_paper_id: null) and unresolved (unknown subject_paper_id) papers are read-only
    const legacyPaper = { ...mathP1Paper, id: 'demo-paper-legacy', subject_paper_id: null }
    const unresolvedPaper = {
      ...mathP1Paper,
      id: 'demo-paper-unresolved',
      subject_paper_id: 'demo-sp-unknown-9999',
    }
    const noStagePaper = { ...mathP1Paper, id: 'demo-paper-no-stage', stage: null }

    expect(resolveDemoPaperBreakdownEligibility(mathBundle, legacyPaper).editable).toBe(false)
    expect(resolveDemoPaperBreakdownEligibility(mathBundle, unresolvedPaper).editable).toBe(false)
    expect(resolveDemoPaperBreakdownEligibility(mathBundle, noStagePaper).editable).toBe(false)

    const stateWithLegacy = {
      ...seed,
      papers: [legacyPaper, unresolvedPaper, noStagePaper, ...seed.papers],
    }
    expect(
      demoUpdatePaperQuestions(stateWithLegacy, legacyPaper.id, [
        { chapterId: 'demo-ch-9709-pure-1-1', marksObtained: 10, marksAvailable: 15 },
      ]).error
    ).toMatch(/legacy paper/i)
    expect(
      demoUpdatePaperQuestions(stateWithLegacy, unresolvedPaper.id, [
        { chapterId: 'demo-ch-9709-pure-1-1', marksObtained: 10, marksAvailable: 15 },
      ]).error
    ).toMatch(/cannot be resolved/i)
    expect(
      demoUpdatePaperQuestions(stateWithLegacy, noStagePaper.id, [
        { chapterId: 'demo-ch-9709-pure-1-1', marksObtained: 10, marksAvailable: 15 },
      ]).error
    ).toMatch(/no stage assigned/i)

    // 6. demoLogFullPaper rejects tagging an ineligible chapter
    const badFullPaper = demoLogFullPaper(seed, {
      subjectId: 'demo-subj-9709',
      stage: 'as',
      subjectPaperId: 'demo-sp-9709-p1',
      paperNumber: 1,
      paperCode: '9709/12/M/J/25',
      year: 2025,
      session: 'may_jun',
      attemptedAt: '2026-12-09',
      scoreRaw: 55,
      scoreMax: 75,
      timeTakenMins: 75,
      notes: null,
      questions: [
        {
          questionNumber: 'All',
          chapterId: 'demo-ch-9709-pure-3-8',
          marksObtained: 55,
          marksAvailable: 75,
        },
      ],
    })
    expect(badFullPaper.error).toMatch(/not eligible/i)
    expect(badFullPaper.nextState).toBe(seed)

    // 7. demoLogFullPaper rejects locked stage, incompatible stage/paper, null paperId, and mismatched paperNumber even with no tagged questions
    const lockedStagePaper = demoLogFullPaper(seed, {
      subjectId: 'demo-subj-9702',
      stage: 'a2',
      subjectPaperId: 'demo-sp-9702-p4',
      paperNumber: 4,
      paperCode: '9702/42/M/J/25',
      year: 2025,
      session: 'may_jun',
      attemptedAt: '2026-12-10',
      scoreRaw: 70,
      scoreMax: 100,
      timeTakenMins: 120,
      notes: null,
      questions: [],
    })
    expect(lockedStagePaper.error).toMatch(/not unlocked/i)
    expect(lockedStagePaper.nextState).toBe(seed)

    const incompatStagePaper = demoLogFullPaper(seed, {
      subjectId: 'demo-subj-9709',
      stage: 'a2',
      subjectPaperId: 'demo-sp-9709-p1', // fixed_as Pure 1 cannot be logged as A2
      paperNumber: 1,
      paperCode: '9709/12/M/J/25',
      year: 2025,
      session: 'may_jun',
      attemptedAt: '2026-12-10',
      scoreRaw: 60,
      scoreMax: 75,
      timeTakenMins: 75,
      notes: null,
      questions: [],
    })
    expect(incompatStagePaper.error).toMatch(/not valid/i)
    expect(incompatStagePaper.nextState).toBe(seed)

    const nullPaperIdRes = demoLogFullPaper(seed, {
      subjectId: 'demo-subj-9709',
      stage: 'as',
      subjectPaperId: null,
      paperNumber: 1,
      paperCode: '9709/12/M/J/25',
      year: 2025,
      session: 'may_jun',
      attemptedAt: '2026-12-10',
      scoreRaw: 60,
      scoreMax: 75,
      timeTakenMins: 75,
      notes: null,
      questions: [],
    })
    expect(nullPaperIdRes.error).toMatch(/not valid/i)
    expect(nullPaperIdRes.nextState).toBe(seed)

    const mismatchedNumRes = demoLogFullPaper(seed, {
      subjectId: 'demo-subj-9709',
      stage: 'a2',
      subjectPaperId: 'demo-sp-9709-p3',
      paperNumber: 1,
      paperCode: '9709/32/M/J/25',
      year: 2025,
      session: 'may_jun',
      attemptedAt: '2026-12-10',
      scoreRaw: 60,
      scoreMax: 75,
      timeTakenMins: 75,
      notes: null,
      questions: [],
    })
    expect(mismatchedNumRes.error).toMatch(/does not match/i)
    expect(mismatchedNumRes.nextState).toBe(seed)

    // Valid route-dependent combination (Math AS Statistics 1 with no questions, and A2 Mechanics with chapter)
    const validStats1 = demoLogFullPaper(seed, {
      subjectId: 'demo-subj-9709',
      stage: 'as',
      subjectPaperId: 'demo-sp-9709-p5',
      paperNumber: 5,
      paperCode: '9709/52/M/J/25',
      year: 2025,
      session: 'may_jun',
      attemptedAt: '2026-12-10',
      scoreRaw: 42,
      scoreMax: 50,
      timeTakenMins: 75,
      notes: null,
      questions: [],
    })
    expect(validStats1.error).toBeUndefined()
    expect(validStats1.nextState.papers[0].paper_number).toBe(5)

    const beforeMech = buildDemoStatsChapterAccuracy(validStats1.nextState, 'demo-subj-9709').find(
      (r) => r.chapter_id === 'demo-ch-9709-mechanics-1'
    )
    const validMech = demoLogFullPaper(validStats1.nextState, {
      subjectId: 'demo-subj-9709',
      stage: 'a2',
      subjectPaperId: 'demo-sp-9709-p4',
      paperNumber: 4,
      paperCode: '9709/42/M/J/25',
      year: 2025,
      session: 'may_jun',
      attemptedAt: '2026-12-10',
      scoreRaw: 45,
      scoreMax: 50,
      timeTakenMins: 75,
      notes: null,
      questions: [
        {
          questionNumber: 'All',
          chapterId: 'demo-ch-9709-mechanics-1',
          marksObtained: 45,
          marksAvailable: 50,
        },
      ],
    })
    expect(validMech.error).toBeUndefined()
    const mechAccuracy = buildDemoStatsChapterAccuracy(validMech.nextState, 'demo-subj-9709').find(
      (r) => r.chapter_id === 'demo-ch-9709-mechanics-1'
    )
    expect(mechAccuracy?.total_obtained).toBe((beforeMech?.total_obtained ?? 0) + 45)
    expect(mechAccuracy?.total_available).toBe((beforeMech?.total_available ?? 0) + 50)

    // 8. Rejects invalid variants and direct paperCode/subject/component/year/session mismatches while preserving unrelated records
    const invalidVariant = demoLogFullPaper(seed, {
      subjectId: 'demo-subj-9709',
      stage: 'a2',
      subjectPaperId: 'demo-sp-9709-p3',
      paperNumber: 3,
      variant: 0,
      paperCode: '9709/30/M/J/25',
      year: 2025,
      session: 'may_jun',
      attemptedAt: '2026-12-10',
      scoreRaw: 60,
      scoreMax: 75,
      timeTakenMins: 75,
      notes: null,
      questions: [],
    })
    expect(invalidVariant.error).toMatch(/variant must be an integer from 1 to 9/i)
    expect(invalidVariant.nextState).toBe(seed)

    const mismatchCases = [
      { code: '9702/32/M/J/25', msg: /does not match selected subject/i },
      { code: '9709/12/M/J/25', msg: /does not match Paper 3/i },
      { code: '9709/30/M/J/25', msg: /variant \(0\) must be an integer from 1 to 9/i },
      { code: '9709/32/O/N/25', msg: /does not match selected session/i },
      { code: '9709/32/M/J/24', msg: /does not match selected year/i },
      { code: 'CUSTOM-999', msg: /must match the format/i },
    ]
    for (const mc of mismatchCases) {
      const res = demoLogFullPaper(seed, {
        subjectId: 'demo-subj-9709',
        stage: 'a2',
        subjectPaperId: 'demo-sp-9709-p3',
        paperNumber: 3,
        paperCode: mc.code,
        year: 2025,
        session: 'may_jun',
        attemptedAt: '2026-12-10',
        scoreRaw: 60,
        scoreMax: 75,
        timeTakenMins: 75,
        notes: null,
        questions: [],
      })
      expect(res.error).toMatch(mc.msg)
      expect(res.nextState).toBe(seed)
    }

    // Every variant exposed by the shared logger is accepted.
    for (const v of [1, 2, 3, 4, 5, 6, 7, 8, 9] as const) {
      const okRes = demoLogFullPaper(seed, {
        subjectId: 'demo-subj-9709',
        stage: 'a2',
        subjectPaperId: 'demo-sp-9709-p3',
        paperNumber: 3,
        variant: v,
        paperCode: `9709/3${v}/F/M/24`,
        year: 2024,
        session: 'feb_mar',
        attemptedAt: '2026-12-10',
        scoreRaw: 62,
        scoreMax: 75,
        timeTakenMins: 75,
        notes: null,
        questions: [],
      })
      expect(okRes.error).toBeUndefined()
      expect(okRes.nextState.papers[0].paper_code).toBe(`9709/3${v}/F/M/24`)
    }
  })

  it('creates, edits, and reloads variants 5 and 9 while rejecting invalid variant inputs without changing state', () => {
    const seed = createDemoSeedState('2026-12-10')
    const input: DemoFullPaperInput = {
      subjectId: 'demo-subj-9709', stage: 'a2',
      subjectPaperId: 'demo-sp-9709-p3', paperNumber: 3,
      variant: 5, paperCode: '9709/35/M/J/25', year: 2025,
      session: 'may_jun', attemptedAt: '2026-12-10',
      scoreRaw: 60, scoreMax: 75, timeTakenMins: 90, notes: null, questions: [],
    }
    const created = demoLogFullPaper(seed, input)
    expect(created.error).toBeUndefined()
    expect(created.paperId).toBeTruthy()
    expect(saveDemoState(created.nextState)).toBe('persisted')
    const reloaded = loadDemoState().state
    expect(reloaded.papers.find((p) => p.id === created.paperId)?.paper_code).toBe('9709/35/M/J/25')

    const edited = demoUpdateFullPaper(reloaded, created.paperId!, {
      ...input, variant: 9, paperCode: '9709/39/M/J/25',
    })
    expect(edited.error).toBeUndefined()
    expect(saveDemoState(edited.nextState)).toBe('persisted')
    expect(loadDemoState().state.papers.find((p) => p.id === created.paperId)?.paper_code).toBe('9709/39/M/J/25')

    for (const variant of [0, 10, 1.5, NaN, '5', null] as unknown[]) {
      const invalid = { ...input, variant: variant as number }
      const createRejected = demoLogFullPaper(seed, invalid)
      expect(createRejected.error).toMatch(/variant must be an integer from 1 to 9/i)
      expect(createRejected.nextState).toBe(seed)
      const editRejected = demoUpdateFullPaper(reloaded, created.paperId!, invalid)
      expect(editRejected.error).toMatch(/variant must be an integer from 1 to 9/i)
      expect(editRejected.nextState).toBe(reloaded)
    }
    for (const paperCode of ['9709/30/M/J/25', '9709/310/M/J/25', '9709/3x/M/J/25']) {
      const rejected = demoLogFullPaper(seed, { ...input, variant: undefined, paperCode })
      expect(rejected.error).toBeTruthy()
      expect(rejected.nextState).toBe(seed)
    }
    const mismatch = demoLogFullPaper(seed, { ...input, paperCode: '9709/39/M/J/25' })
    expect(mismatch.error).toMatch(/does not match selected variant/i)
    expect(mismatch.nextState).toBe(seed)
  })

  it('validates question rows and partial/complete breakdown invariants in demoLogFullPaper', () => {
    const seed = createDemoSeedState('2026-12-10')

    // Rejects empty question number
    const emptyQ = demoLogFullPaper(seed, {
      subjectId: 'demo-subj-9709',
      stage: 'as',
      subjectPaperId: 'demo-sp-9709-p1',
      paperNumber: 1,
      variant: 1,
      paperCode: '9709/11/M/J/25',
      year: 2025,
      session: 'may_jun',
      attemptedAt: '2026-12-10',
      scoreRaw: 10,
      scoreMax: 10,
      timeTakenMins: 15,
      notes: null,
      questions: [{ questionNumber: ' ', chapterId: 'demo-ch-9709-pure-1-1', marksObtained: 10, marksAvailable: 10 }],
    })
    expect(emptyQ.error).toMatch(/question number is required/i)
    expect(emptyQ.nextState).toBe(seed)

    // Rejects impossible remainder (72/75 paper with 5/10 tagged -> 67/65 remaining)
    const impossible = demoLogFullPaper(seed, {
      subjectId: 'demo-subj-9709',
      stage: 'as',
      subjectPaperId: 'demo-sp-9709-p1',
      paperNumber: 1,
      variant: 1,
      paperCode: '9709/11/M/J/25',
      year: 2025,
      session: 'may_jun',
      attemptedAt: '2026-12-10',
      scoreRaw: 72,
      scoreMax: 75,
      timeTakenMins: 75,
      notes: null,
      questions: [{ questionNumber: '1', chapterId: 'demo-ch-9709-pure-1-1', marksObtained: 5, marksAvailable: 10 }],
    })
    expect(impossible.error).toMatch(/cannot exceed remaining available marks/i)
    expect(impossible.nextState).toBe(seed)
  })

  it('persists question_number labels like 2(a) across demoLogFullPaper, reload, and demoUpdatePaperQuestions while keeping missing labels null on old v1.3.5/v1.3.6 states', () => {
    const seed = createDemoSeedState('2026-12-10')

    // 1. Log paper with multiple labelled questions including 2(a) and 2(b)
    const logged = demoLogFullPaper(seed, {
      subjectId: 'demo-subj-9709',
      stage: 'as',
      subjectPaperId: 'demo-sp-9709-p1',
      paperNumber: 1,
      variant: 2,
      paperCode: '9709/12/M/J/25',
      year: 2025,
      session: 'may_jun',
      attemptedAt: '2026-12-10',
      scoreRaw: 15,
      scoreMax: 20,
      timeTakenMins: 30,
      notes: 'Question labels test',
      questions: [
        { questionNumber: '2(a)', chapterId: 'demo-ch-9709-pure-1-1', marksObtained: 8, marksAvailable: 10 },
        { questionNumber: '2(b)', chapterId: 'demo-ch-9709-pure-1-2', marksObtained: 7, marksAvailable: 10 },
      ],
    })
    expect(logged.error).toBeUndefined()
    const createdQs = logged.nextState.paperQuestions.filter((q) => q.paper_id === logged.paperId)
    expect(createdQs.map((q) => q.question_number)).toEqual(['2(a)', '2(b)'])

    // 2. Round-trip through parseDemoState (simulating sessionStorage reload)
    const reloaded = parseDemoState(JSON.stringify(logged.nextState))
    expect(reloaded).not.toBeNull()
    const reloadedQs = reloaded!.paperQuestions.filter((q) => q.paper_id === logged.paperId)
    expect(reloadedQs.map((q) => q.question_number)).toEqual(['2(a)', '2(b)'])

    // 3. Updating breakdown preserves/updates question numbers without discarding them
    const updated = demoUpdatePaperQuestions(reloaded!, logged.paperId!, [
      { questionNumber: '2(a)', chapterId: 'demo-ch-9709-pure-1-1', marksObtained: 9, marksAvailable: 10 },
      { questionNumber: '2(b)', chapterId: 'demo-ch-9709-pure-1-2', marksObtained: 6, marksAvailable: 10 },
    ])
    expect(updated.error).toBeUndefined()
    const updatedQs = updated.nextState.paperQuestions.filter((q) => q.paper_id === logged.paperId)
    expect(updatedQs.map((q) => q.question_number)).toEqual(['2(a)', '2(b)'])

    // 4. Schema-6 records lacking question_number preserve null (never inferred), while pre-v6 payloads reset cleanly
    const noLabelV6 = JSON.parse(JSON.stringify(seed))
    noLabelV6.paperQuestions = noLabelV6.paperQuestions.map((q: Record<string, unknown>) => {
      const rest = { ...q }
      delete rest.question_number
      return rest
    })
    const parsedNoLabel = parseDemoState(JSON.stringify(noLabelV6))
    expect(parsedNoLabel).not.toBeNull()
    expect(parsedNoLabel!.paperQuestions.length).toBe(seed.paperQuestions.length)
    expect(parsedNoLabel!.paperQuestions.every((q) => q.question_number == null)).toBe(true)

    const legacyV1 = JSON.parse(JSON.stringify(seed))
    legacyV1.schemaVersion = 1
    expect(parseDemoState(JSON.stringify(legacyV1))).toBeNull()
  })

  it('supports study-route/stage switching, paper combinations, and preserves off-route practice as historical until switched back', () => {
    const seed = createDemoSeedState('2026-12-10')

    // Initially Math (9709) is staged A2 with Pure 1 + Stats 1 (AS) and Pure 3 + Mechanics (A2)
    // demo-ps-2 has Mechanics (Q4) and Pure 3 (Q7) -> eligible on initial route
    const initialLogs = buildDemoLogsData(seed, 'demo-subj-9709')
    const initialPs2 = initialLogs.sessions.find((s) => s.id === 'demo-ps-2')!
    expect(initialPs2.route_status).toBe('current')
    expect(initialPs2.eligible_for_readiness).toBe(true)

    // Switch Math to AS Level Only (Pure 1 + Pure 2) -> A2 chapters lock, Pure 2 unlocks, demo-ps-2 becomes historical
    const asOnlyRes = demoConfigureSubjectRoute(seed, 'demo-subj-9709', 'as_only', [
      { component_name: 'Pure 1', paper_number: 1, stage: 'as' },
      { component_name: 'Pure 2', paper_number: 2, stage: 'as' },
    ])
    expect(asOnlyRes.error).toBeUndefined()
    const asOnlyDetail = buildDemoSubjectDetail(asOnlyRes.nextState, 'demo-subj-9709')!
    expect(asOnlyDetail.enrollment.study_route).toBe('as_only')
    expect(asOnlyDetail.enrollment.current_stage).toBe('as')
    expect(asOnlyDetail.a2_readiness).toBeNull()
    expect(asOnlyDetail.groups.some((g) => g.name === 'Pure 2' && g.chapters.some((c) => c.isAccessible))).toBe(true)
    expect(asOnlyDetail.groups.some((g) => g.name === 'Pure 3' && g.chapters.every((c) => !c.isAccessible))).toBe(true)

    // Practice session demo-ps-2 is preserved in history but marked historical / ineligible
    const asOnlyLogs = buildDemoLogsData(asOnlyRes.nextState, 'demo-subj-9709')
    const offRoutePs2 = asOnlyLogs.sessions.find((s) => s.id === 'demo-ps-2')!
    expect(offRoutePs2.route_status).toBe('historical')
    expect(offRoutePs2.eligible_for_readiness).toBe(false)
    expect(offRoutePs2.eligible_score_max).toBe(0)

    // Switch to staged (starts at AS) then unlock A2 with Stats 1 + Mechanics -> demo-ps-2 regains eligibility
    const stagedRes = demoConfigureSubjectRoute(asOnlyRes.nextState, 'demo-subj-9709', 'staged', [
      { component_name: 'Pure 1', paper_number: 1, stage: 'as' },
      { component_name: 'Statistics 1', paper_number: 5, stage: 'as' },
      { component_name: 'Pure 3', paper_number: 3, stage: 'a2' },
      { component_name: 'Mechanics', paper_number: 4, stage: 'a2' },
    ])
    expect(stagedRes.error).toBeUndefined()
    const a2Res = demoTransitionToA2(stagedRes.nextState, 'demo-subj-9709', {
      unlockMethod: 'normal_transition',
      resultType: 'actual',
      scoreObtained: 84,
      scoreMaximum: 100,
      examSeries: 'may_jun',
      examYear: 2026,
      carryForward: true,
    })
    expect(a2Res.error).toBeUndefined()
    const restoredLogs = buildDemoLogsData(a2Res.nextState, 'demo-subj-9709')
    const restoredPs2 = restoredLogs.sessions.find((s) => s.id === 'demo-ps-2')!
    expect(restoredPs2.route_status).toBe('current')
    expect(restoredPs2.eligible_for_readiness).toBe(true)

    // Invalid route/combination submissions fail closed without mutating state
    const badCombo = demoConfigureSubjectRoute(seed, 'demo-subj-9709', 'as_only', [
      { component_name: 'Pure 3', paper_number: 3, stage: 'a2' },
    ])
    expect(badCombo.error).toMatch(/valid paper combination/i)
    expect(badCombo.nextState).toBe(seed)

    const unconfirmed = demoConfigureSubjectRoute(seed, 'demo-subj-9709', 'unconfirmed', [])
    expect(unconfirmed.error).toMatch(/valid study route/i)
    expect(unconfirmed.nextState).toBe(seed)
  })

  it('supports adding, archiving, and restoring sample subjects within 1-5 active limits while preserving history', () => {
    const seed = createDemoSeedState('2026-12-10')

    // Add Further Math (4th) and Computer Science (5th)
    const addFm = demoAddSubject(seed, 'demo-subj-9231')
    expect(addFm.error).toBeUndefined()
    const addCs = demoAddSubject(addFm.nextState, 'demo-subj-9618')
    expect(addCs.error).toBeUndefined()
    expect(buildDemoSubjectsManagementData(addCs.nextState).activeSubjects.length).toBe(5)

    // Archive Physics (9702): preserves papers/practice/XP, excludes from active missions, allows restore
    const archPhys = demoArchiveSubject(addCs.nextState, 'demo-enr-9702')
    expect(archPhys.error).toBeUndefined()
    const mgmtAfterArch = buildDemoSubjectsManagementData(archPhys.nextState)
    expect(mgmtAfterArch.activeSubjects.length).toBe(4)
    expect(mgmtAfterArch.archivedSubjects.map((s) => s.subject.id)).toEqual(['demo-subj-9702'])
    expect(archPhys.nextState.papers.some((p) => p.subject_id === 'demo-subj-9702')).toBe(true)
    expect(archPhys.nextState.profile.total_xp).toBe(seed.profile.total_xp)
    expect(buildDemoDashboardData(archPhys.nextState).today_missions.some((m) => m.subject_paper_id === 'demo-sp-9702-p2')).toBe(false)

    // Restore Physics
    const restorePhys = demoAddSubject(archPhys.nextState, 'demo-subj-9702')
    expect(restorePhys.error).toBeUndefined()
    expect(buildDemoSubjectsManagementData(restorePhys.nextState).activeSubjects.length).toBe(5)
    expect(buildDemoSubjectsManagementData(restorePhys.nextState).archivedSubjects.length).toBe(0)

    // Enforce MIN_ACTIVE_SUBJECTS = 1
    let reduced = seed
    reduced = demoArchiveSubject(reduced, 'demo-enr-9702').nextState
    reduced = demoArchiveSubject(reduced, 'demo-enr-9701').nextState
    const lastRemoval = demoArchiveSubject(reduced, 'demo-enr-9709')
    expect(lastRemoval.error).toMatch(/at least 1 active subject/i)
    expect(lastRemoval.nextState).toBe(reduced)
  })

  it('supports setting, changing, clearing, and validating exam dates and full-paper editing', () => {
    const seed = createDemoSeedState('2026-12-10')
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'))
    try {
      // Exam date set, change, clear, and invalid rejection
      const setPast = demoUpdateExamDate(seed, 'demo-subj-9709', '2026-12-01')
      expect(setPast.error).toBeUndefined()
      expect(buildDemoSubjectDetail(setPast.nextState, 'demo-subj-9709')!.daysUntilExam).toBe(-9)

      const cleared = demoUpdateExamDate(setPast.nextState, 'demo-subj-9709', null)
      expect(cleared.error).toBeUndefined()
      expect(buildDemoSubjectDetail(cleared.nextState, 'demo-subj-9709')!.daysUntilExam).toBeNull()
    } finally {
      vi.useRealTimers()
    }

    const badDate = demoUpdateExamDate(seed, 'demo-subj-9709', 'invalid-date')
    expect(badDate.error).toMatch(/valid exam date/i)
    expect(badDate.nextState).toBe(seed)

    // Full-paper editing updates paper + question labels + analytics while preserving unrelated records
    const logged = demoLogFullPaper(seed, {
      subjectId: 'demo-subj-9702',
      stage: 'as',
      subjectPaperId: 'demo-sp-9702-p1',
      paperNumber: 1,
      variant: 1,
      paperCode: '9702/11/M/J/25',
      year: 2025,
      session: 'may_jun',
      attemptedAt: '2026-12-10',
      scoreRaw: 10,
      scoreMax: 10,
      timeTakenMins: 20,
      notes: 'Initial',
      questions: [{ questionNumber: '2(a)', chapterId: 'demo-ch-9702-as-core-1', marksObtained: 10, marksAvailable: 10 }],
    })
    expect(logged.error).toBeUndefined()

    const edited = demoUpdateFullPaper(logged.nextState, logged.paperId!, {
      subjectId: 'demo-subj-9702',
      stage: 'as',
      subjectPaperId: 'demo-sp-9702-p1',
      paperNumber: 1,
      variant: 2,
      paperCode: '9702/12/M/J/25',
      year: 2025,
      session: 'may_jun',
      attemptedAt: '2026-12-10',
      scoreRaw: 14,
      scoreMax: 20,
      timeTakenMins: 25,
      notes: 'Edited',
      questions: [
        { questionNumber: '2(a)', chapterId: 'demo-ch-9702-as-core-1', marksObtained: 8, marksAvailable: 10 },
        { questionNumber: '2(b)', chapterId: 'demo-ch-9702-as-core-7', marksObtained: 6, marksAvailable: 10 },
      ],
    })
    expect(edited.error).toBeUndefined()
    const editedPaper = edited.nextState.papers.find((p) => p.id === logged.paperId)!
    expect(editedPaper.paper_code).toBe('9702/12/M/J/25')
    expect(editedPaper.score_raw).toBe(14)
    expect(editedPaper.notes).toBe('Edited')
    expect(edited.nextState.paperQuestions.filter((q) => q.paper_id === logged.paperId).map((q) => q.question_number)).toEqual(['2(a)', '2(b)'])
    expect(edited.nextState.papers.length).toBe(logged.nextState.papers.length)
  })

  it('skips pending subject/chapter/paper missions on archive without reappearing on restore while preserving completed missions, XP, and replacement behavior', () => {
    const seed = createDemoSeedState()
    // Add one completed Math mission, one subject-targeted pending Math mission, and keep existing pending chapter/paper missions
    const customState = {
      ...seed,
      missions: [
        ...seed.missions,
        {
          id: 'demo-mission-math-done',
          user_id: seed.missions[0].user_id,
          mission_date: seed.seedDate,
          type: 'review_chapter' as const,
          target_entity_type: 'chapter' as const,
          target_entity_id: 'demo-ch-9709-pure-1-1',
          subject_paper_id: 'demo-sp-9709-p1',
          title: 'Completed Math review',
          description: null,
          xp_reward: 30,
          status: 'completed' as const,
          difficulty: 'easy' as const,
          estimated_minutes: 15,
          completed_at: '2026-12-10T09:00:00.000Z',
          generated_at: '2026-12-10T07:00:00.000Z',
        },
        {
          id: 'demo-mission-math-subj',
          user_id: seed.missions[0].user_id,
          mission_date: seed.seedDate,
          type: 'confidence_check' as const,
          target_entity_type: 'subject' as const,
          target_entity_id: 'demo-subj-9709',
          subject_paper_id: null,
          title: 'Subject-level Math check',
          description: null,
          xp_reward: 25,
          status: 'pending' as const,
          difficulty: 'easy' as const,
          estimated_minutes: 10,
          completed_at: null,
          generated_at: '2026-12-10T07:00:00.000Z',
        },
      ],
    }

    const beforeXp = customState.profile.total_xp
    const beforePapers = customState.papers.length
    const beforeSessions = customState.practiceSessions.length

    // Archive Mathematics (9709)
    const archived = demoArchiveSubject(customState, 'demo-subj-9709', '2026-12-10T10:00:00.000Z')
    expect(archived.error).toBeUndefined()

    // Pending Math missions (both chapter/paper-targeted and subject-targeted) are skipped
    const skippedSubjectMission = archived.nextState.missions.find((m) => m.id === 'demo-mission-math-subj')!
    expect(skippedSubjectMission.status).toBe('skipped')
    expect(skippedSubjectMission.skip_reason).toBe('subject_archived')
    expect(skippedSubjectMission.skipped_at).toBe('2026-12-10T10:00:00.000Z')
    expect(demoCompleteMission(archived.nextState, 'demo-mission-math-subj').error).toMatch(/pending/i)

    // Completed Math mission, XP, papers, sessions, and unrelated Physics/Chemistry pending missions are preserved
    expect(archived.nextState.missions.find((m) => m.id === 'demo-mission-math-done')!.status).toBe('completed')
    expect(archived.nextState.profile.total_xp).toBe(beforeXp)
    expect(archived.nextState.papers.length).toBe(beforePapers)
    expect(archived.nextState.practiceSessions.length).toBe(beforeSessions)

    // Dashboard hides skipped missions and keeps completed + active unrelated missions
    const archivedDash = buildDemoDashboardData(archived.nextState)
    expect(archivedDash.today_missions.some((m) => m.id === 'demo-mission-math-subj')).toBe(false)
    expect(archivedDash.today_missions.some((m) => m.id === 'demo-mission-math-done')).toBe(true)

    // Replacement skips archived-subject candidates in replacementPool
    const pendingActive = archivedDash.today_missions.find((m) => m.status === 'pending')!
    const replaced = demoReplaceMission(archived.nextState, pendingActive.id)
    expect(replaced.error).toBeUndefined()
    const newMission = replaced.nextState.missions.find((m) => m.id === replaced.result?.new_mission?.id)!
    expect(newMission.subject_paper_id).not.toMatch(/^demo-sp-9709-/)

    // Save + reload + restore Mathematics: skipped missions stay skipped and do not reappear
    saveDemoState(replaced.nextState)
    const reloaded = loadDemoState()
    const restored = demoAddSubject(reloaded.state, 'demo-subj-9709')
    expect(restored.error).toBeUndefined()
    expect(restored.nextState.missions.find((m) => m.id === 'demo-mission-math-subj')!.status).toBe('skipped')
    const restoredDash = buildDemoDashboardData(restored.nextState)
    expect(restoredDash.today_missions.some((m) => m.id === 'demo-mission-math-subj')).toBe(false)
  })

  it('persists, validates, displays, resets, and migrates A2 transition AS stageResults', () => {
    const seed = createDemoSeedState('2026-12-10')

    // Invalid inputs rejected cleanly
    expect(
      demoTransitionToA2(seed, 'demo-subj-9702', {
        unlockMethod: 'normal_transition',
        resultType: 'actual',
        scoreObtained: 95,
        scoreMaximum: 90,
        examSeries: 'may_jun',
        examYear: 2026,
        carryForward: true,
      }).error
    ).toMatch(/exceed/i)

    expect(
      demoTransitionToA2(seed, 'demo-subj-9702', {
        unlockMethod: 'manual',
        resultType: 'expected',
        scoreObtained: 80,
        scoreMaximum: 100,
        examSeries: 'may_jun',
        examYear: 2026,
        carryForward: true,
      }).error
    ).toMatch(/actual/i)

    expect(
      demoTransitionToA2(seed, 'demo-subj-9702', {
        unlockMethod: 'manual',
        resultType: 'forecast',
        scoreObtained: 80,
      }).error
    ).toMatch(/together/i)

    // Standard normal_transition on Physics (9702)
    const normal = demoTransitionToA2(seed, 'demo-subj-9702', {
      unlockMethod: 'normal_transition',
      resultType: 'actual',
      scoreObtained: 84,
      scoreMaximum: 100,
      examSeries: 'may_jun',
      examYear: 2026,
      carryForward: true,
    })
    expect(normal.error).toBeUndefined()
    expect(normal.nextState.stageResults).toHaveLength(1)

    // Save + reload preserves stageResults in state and buildDemoSubjectDetail
    saveDemoState(normal.nextState)
    const reloaded = loadDemoState()
    const physDetail = buildDemoSubjectDetail(reloaded.state, 'demo-subj-9702')!
    expect(physDetail.stageResults).toHaveLength(1)
    expect(physDetail.stageResults[0]).toMatchObject({
      score_obtained: 84,
      score_maximum: 100,
      result_type: 'actual',
      exam_series: 'may_jun',
      exam_year: 2026,
      carry_forward: true,
    })

    // Alternative manual transition with estimate from AS Level Only (Math 9709: Pure 1 + Pure 2 -> Staged)
    const mathAsOnly = demoConfigureSubjectRoute(reloaded.state, 'demo-subj-9709', 'as_only', [
      { component_name: 'Pure 1', paper_number: 1, stage: 'as' },
      { component_name: 'Pure 2', paper_number: 2, stage: 'as' },
    ])
    expect(mathAsOnly.error).toBeUndefined()
    const alt = demoTransitionToA2(mathAsOnly.nextState, 'demo-subj-9709', {
      unlockMethod: 'manual',
      resultType: 'forecast',
      scoreObtained: 78,
      scoreMaximum: 100,
      examSeries: 'oct_nov',
      examYear: 2026,
      carryForward: false,
      paperSelections: [
        { component_name: 'Pure 1', paper_number: 1, stage: 'as' },
        { component_name: 'Statistics 1', paper_number: 5, stage: 'as' },
        { component_name: 'Pure 3', paper_number: 3, stage: 'a2' },
        { component_name: 'Mechanics', paper_number: 4, stage: 'a2' },
      ],
    })
    expect(alt.error).toBeUndefined()
    const mathDetail = buildDemoSubjectDetail(alt.nextState, 'demo-subj-9709')!
    expect(mathDetail.stageResults[0]).toMatchObject({
      result_type: 'forecast',
      score_obtained: 78,
      score_maximum: 100,
      carry_forward: false,
    })

    // Reset restores empty stageResults and sample defaults
    const reset = resetDemoStorage()
    expect(reset.state.stageResults).toEqual([])
    expect(buildDemoSubjectDetail(reset.state, 'demo-subj-9702')!.enrollment.current_stage).toBe('as')

    // Pre-v6 state without stageResults triggers clean one-time reset
    const legacyV3 = { ...seed, schemaVersion: 3 } as Record<string, unknown>
    delete legacyV3.stageResults
    expect(parseDemoState(JSON.stringify(legacyV3))).toBeNull()
  })

  it('rejects untrusted saved-state relationship violations while preserving valid historical/off-route records and round-trips', () => {
    const seed = createDemoSeedState('2026-12-10')

    // 1. Unknown subject ID in subjectEnrollments
    expect(
      parseDemoState(
        JSON.stringify({
          ...seed,
          subjectEnrollments: {
            ...seed.subjectEnrollments,
            'demo-subj-unknown': {
              is_archived: false,
              study_route: 'as_only',
              current_stage: 'as',
              a2_unlocked_at: null,
              a2_unlock_method: null,
              exam_date: null,
              paper_selections: [{ component_name: 'Pure 1', paper_number: 1, stage: 'as' }],
            },
          },
        })
      )
    ).toBeNull()

    // 2. All-unknown active enrollments (even if active count === 1)
    expect(
      parseDemoState(
        JSON.stringify({
          ...seed,
          subjectEnrollments: {
            'demo-subj-9709': { ...seed.subjectEnrollments['demo-subj-9709'], is_archived: true },
            'demo-subj-fake': {
              is_archived: false,
              study_route: 'as_only',
              current_stage: 'as',
              a2_unlocked_at: null,
              a2_unlock_method: null,
              exam_date: null,
              paper_selections: [{ component_name: 'Fake', paper_number: 1, stage: 'as' }],
            },
          },
        })
      )
    ).toBeNull()

    // 3. Unsupported route / stage / unlock-metadata mismatches
    expect(
      parseDemoState(
        JSON.stringify({
          ...seed,
          subjectEnrollments: {
            ...seed.subjectEnrollments,
            'demo-subj-9702': {
              ...seed.subjectEnrollments['demo-subj-9702'],
              study_route: 'as_only',
              current_stage: 'a2',
            },
          },
        })
      )
    ).toBeNull()

    expect(
      parseDemoState(
        JSON.stringify({
          ...seed,
          subjectEnrollments: {
            ...seed.subjectEnrollments,
            'demo-subj-9702': {
              ...seed.subjectEnrollments['demo-subj-9702'],
              study_route: 'staged',
              current_stage: 'a2',
              a2_unlocked_at: null,
              a2_unlock_method: null,
            },
          },
        })
      )
    ).toBeNull()

    // 4. Invalid route / stage / paper-selection combinations
    expect(
      parseDemoState(
        JSON.stringify({
          ...seed,
          subjectEnrollments: {
            ...seed.subjectEnrollments,
            'demo-subj-9709': {
              ...seed.subjectEnrollments['demo-subj-9709'],
              study_route: 'as_only',
              current_stage: 'as',
              a2_unlocked_at: null,
              a2_unlock_method: null,
              paper_selections: [
                { component_name: 'Pure 1', paper_number: 1, stage: 'as' },
                { component_name: 'Pure 3', paper_number: 3, stage: 'a2' },
              ],
            },
          },
        })
      )
    ).toBeNull()

    expect(
      parseDemoState(
        JSON.stringify({
          ...seed,
          subjectEnrollments: {
            ...seed.subjectEnrollments,
            'demo-subj-9709': {
              ...seed.subjectEnrollments['demo-subj-9709'],
              study_route: 'staged',
              current_stage: 'as',
              a2_unlocked_at: null,
              a2_unlock_method: null,
              paper_selections: [
                { component_name: 'Pure 1', paper_number: 1, stage: 'as' },
                { component_name: 'Pure 2', paper_number: 2, stage: 'as' },
                { component_name: 'Pure 3', paper_number: 3, stage: 'a2' },
                { component_name: 'Mechanics', paper_number: 4, stage: 'a2' },
              ],
            },
          },
        })
      )
    ).toBeNull()

    // 5. Invalid stageResults reference (unknown user_subject_id or non-enrolled subject)
    expect(
      parseDemoState(
        JSON.stringify({
          ...seed,
          stageResults: [
            {
              id: 'ssr-bad-1',
              user_subject_id: 'demo-enr-unknown',
              stage: 'as',
              result_type: 'actual',
              score_obtained: 80,
              score_maximum: 100,
              exam_series: 'may_jun',
              exam_year: 2026,
              carry_forward: true,
              created_at: '2026-12-10T08:00:00.000Z',
              updated_at: '2026-12-10T08:00:00.000Z',
            },
          ],
        })
      )
    ).toBeNull()

    // 6. Cross-subject paper/question/session reference violations
    expect(
      parseDemoState(
        JSON.stringify({
          ...seed,
          papers: [
            {
              ...seed.papers[0],
              id: 'bad-cross-paper',
              subject_id: 'demo-subj-9709',
              subject_paper_id: 'demo-sp-9702-p1', // Physics paper under Math
            },
          ],
        })
      )
    ).toBeNull()

    // 7. Valid historical/off-route records (archived subject papers & off-route practice) round-trip cleanly
    const asOnlyMath = demoConfigureSubjectRoute(seed, 'demo-subj-9709', 'as_only', [
      { component_name: 'Pure 1', paper_number: 1, stage: 'as' },
      { component_name: 'Pure 2', paper_number: 2, stage: 'as' },
    ]).nextState
    const archivedMath = demoArchiveSubject(asOnlyMath, 'demo-subj-9709').nextState
    const roundTripped = parseDemoState(JSON.stringify(archivedMath))
    expect(roundTripped).not.toBeNull()
    expect(roundTripped!.papers.some((p) => p.subject_id === 'demo-subj-9709')).toBe(true)
    expect(roundTripped!.practiceSessions.some((s) => s.subject_id === 'demo-subj-9709' && s.route_status === 'historical')).toBe(true)
  })

  it('excludes ineligible full-paper questions and standalone practice from current-route chapter analytics while preserving history and restoring on switch-back', () => {
    const seed = createDemoSeedState('2026-12-10')

    // 1. Before change: Math (9709) staged A2 includes Pure 1 (demo-paper-1) + Pure 3 (demo-paper-2) + standalone practice (demo-ps-2)
    const beforeStats = buildDemoStatsChapterAccuracy(seed, 'demo-subj-9709')
    const beforeCh5 = beforeStats.find((r) => r.chapter_id === 'demo-ch-9709-pure-3-8')!
    const beforeCh6 = beforeStats.find((r) => r.chapter_id === 'demo-ch-9709-pure-3-9')!
    expect(beforeCh5).toMatchObject({ total_obtained: 42, total_available: 55 })
    expect(beforeCh6).toMatchObject({ total_obtained: 24, total_available: 35 })

    const beforeDetail = buildDemoSubjectDetail(seed, 'demo-subj-9709')!
    const detailCh5Before = beforeDetail.groups.flatMap((g) => g.chapters).find((c) => c.chapter.id === 'demo-ch-9709-pure-3-8')!
    expect(Math.round(detailCh5Before.avgScore!)).toBe(76)

    // 2. Switch Math to as_only (Pure 1 + Pure 2): Pure 3 full paper & standalone practice become ineligible
    const offRoute = demoConfigureSubjectRoute(seed, 'demo-subj-9709', 'as_only', [
      { component_name: 'Pure 1', paper_number: 1, stage: 'as' },
      { component_name: 'Pure 2', paper_number: 2, stage: 'as' },
    ]).nextState

    // Preserved in raw history
    expect(offRoute.papers.some((p) => p.id === 'demo-paper-2')).toBe(true)
    expect(offRoute.paperQuestions.some((q) => q.paper_id === 'demo-paper-2')).toBe(true)

    // Excluded from current-route chapter analytics (both Stats and Subject Detail), while Pure 1 remains exact
    const offStats = buildDemoStatsChapterAccuracy(offRoute, 'demo-subj-9709')
    expect(offStats.find((r) => r.chapter_id === 'demo-ch-9709-pure-3-8')).toBeUndefined()
    expect(offStats.find((r) => r.chapter_id === 'demo-ch-9709-pure-3-9')).toBeUndefined()
    expect(offStats.find((r) => r.chapter_id === 'demo-ch-9709-mechanics-1')).toBeUndefined()
    expect(offStats.find((r) => r.chapter_id === 'demo-ch-9709-pure-1-1')).toMatchObject({
      total_obtained: 22,
      total_available: 25,
    })

    const offDetail = buildDemoSubjectDetail(offRoute, 'demo-subj-9709')!
    const detailCh5Off = offDetail.groups.flatMap((g) => g.chapters).find((c) => c.chapter.id === 'demo-ch-9709-pure-3-8')!
    expect(detailCh5Off.avgScore).toBeNull()

    // 3. Reload preserves off-route exclusions and history
    saveDemoState(offRoute)
    const reloaded = loadDemoState().state
    expect(buildDemoStatsChapterAccuracy(reloaded, 'demo-subj-9709').find((r) => r.chapter_id === 'demo-ch-9709-pure-3-8')).toBeUndefined()

    // 4. Archive Physics (9702): Physics current-route chapter analytics become empty, history preserved, Math untouched
    const archivedPhys = demoArchiveSubject(reloaded, 'demo-subj-9702').nextState
    expect(buildDemoStatsChapterAccuracy(archivedPhys, 'demo-subj-9702')).toEqual([])
    const physDetailArchived = buildDemoSubjectDetail(archivedPhys, 'demo-subj-9702')!
    expect(physDetailArchived.groups.flatMap((g) => g.chapters).every((c) => c.avgScore === null)).toBe(true)
    expect(archivedPhys.papers.some((p) => p.subject_id === 'demo-subj-9702')).toBe(true)
    expect(buildDemoStatsChapterAccuracy(archivedPhys, 'demo-subj-9709').find((r) => r.chapter_id === 'demo-ch-9709-pure-1-1')).toMatchObject({
      total_obtained: 22,
      total_available: 25,
    })

    // 5. Switch Math back to full_level (Pure 1 + Pure 3 + Mechanics + Stats 1) and restore Physics -> evidence restored
    const restoredPhys = demoAddSubject(archivedPhys, 'demo-subj-9702').nextState
    const restoredMath = demoConfigureSubjectRoute(restoredPhys, 'demo-subj-9709', 'full_level', [
      { component_name: 'Pure 1', paper_number: 1, stage: 'as' },
      { component_name: 'Pure 3', paper_number: 3, stage: 'a2' },
      { component_name: 'Mechanics', paper_number: 4, stage: 'as' },
      { component_name: 'Statistics 1', paper_number: 5, stage: 'a2' },
    ]).nextState

    const restoredStats = buildDemoStatsChapterAccuracy(restoredMath, 'demo-subj-9709')
    expect(restoredStats.find((r) => r.chapter_id === 'demo-ch-9709-pure-3-8')).toMatchObject({
      total_obtained: 42,
      total_available: 55,
    })
    expect(restoredStats.find((r) => r.chapter_id === 'demo-ch-9709-pure-3-9')).toMatchObject({
      total_obtained: 24,
      total_available: 35,
    })
    expect(buildDemoStatsChapterAccuracy(restoredMath, 'demo-subj-9702').length).toBeGreaterThan(0)
  })

  it('provides the full 144-chapter SQL-derived catalogue, dynamic mission replacement, paper stage tagging, and one-time reset for legacy non-canonical chapters', () => {
    const bundles = buildDemoCatalogue('2026-12-14', undefined, { includeUnenrolled: true })
    const counts = Object.fromEntries(bundles.map((b) => [b.subject.code, b.chapters.length]))
    expect(counts).toEqual({
      '9709': 38,
      '9231': 24,
      '9702': 25,
      '9701': 37,
      '9618': 20,
    })

    // Practical papers: Physics P3/P5 and Chemistry P3/P5 have no direct chapter rows; CS P4 maps Ch 19 & 20
    const phys = bundles.find((b) => b.subject.code === '9702')!
    expect(phys.routeContext.chapters.some((c) => c.paperIds.includes('demo-sp-9702-p3'))).toBe(false)
    expect(phys.routeContext.chapters.some((c) => c.paperIds.includes('demo-sp-9702-p5'))).toBe(false)
    const cs = bundles.find((b) => b.subject.code === '9618')!
    const csP4Chapters = cs.routeContext.chapters.filter((c) => c.paperIds.includes('demo-sp-9618-p4')).map((c) => c.number)
    expect(csP4Chapters).toEqual([19, 20])

    // Dynamic mission replacement continues working when static replacementPool is empty
    const seed = createDemoSeedState('2026-12-14')
    const exhausted = { ...seed, replacementPool: [] }
    const repl = demoReplaceMission(exhausted, exhausted.missions[0].id)
    expect(repl.error).toBeUndefined()
    expect(repl.result?.new_mission.id).not.toBe(exhausted.missions[0].id)

    // Paper stage tagging updates untagged paper cleanly
    const untagged = seed.papers.find((p) => p.stage === null)!
    expect(untagged).toBeDefined()
    const tagged = demoTagPaperStage(seed, untagged.id, 'a2')
    expect(tagged.error).toBeUndefined()
    expect(tagged.nextState.papers.find((p) => p.id === untagged.id)?.stage).toBe('a2')

    // Legacy v4 saved state with old non-canonical chapter ID triggers clean one-time reset
    const legacyNonCanonical = {
      ...seed,
      schemaVersion: 4,
      chapterProgress: {
        'demo-ch-9709-4': { notes_status: 'complete', confidence: 5, updated_at: '2026-12-10T08:00:00.000Z' },
      },
    }
    expect(parseDemoState(JSON.stringify(legacyNonCanonical))).toBeNull()
  })
})
