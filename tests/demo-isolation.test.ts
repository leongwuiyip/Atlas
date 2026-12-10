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
  demoCompleteMission,
  demoDeletePracticeSession,
  demoLogFullPaper,
  demoLogQuestionPractice,
  demoReplaceMission,
  demoUndoMission,
  demoUpdateChapterNotes,
  demoUpdatePaperQuestions,
  demoUpdateQuestionPractice,
  demoUpdateTargetGrade,
} from '@/lib/demo/reducer'
import {
  buildDemoStatsChapterAccuracy,
  buildDemoStatsOverview,
  buildDemoStatsStudyIndicators,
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
    expect(reset.state.missions.every((m) => m.status === 'pending')).toBe(true)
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

    // Complete
    const completed = demoCompleteMission(seed, 'demo-mission-1', new Date().toISOString())
    expect(completed.error).toBeUndefined()
    expect(completed.nextState.profile.total_xp).toBe(seed.profile.total_xp + 45)
    expect(completed.nextState.papers).toHaveLength(initialPapersCount)

    // Undo
    const undone = demoUndoMission(completed.nextState, 'demo-mission-1')
    expect(undone.error).toBeUndefined()
    expect(undone.nextState.profile.total_xp).toBe(seed.profile.total_xp)
    expect(undone.nextState.missions[0].status).toBe('pending')

    // Replace
    const replaced = demoReplaceMission(undone.nextState, 'demo-mission-1')
    expect(replaced.error).toBeUndefined()
    expect(replaced.nextState.missions[0].id).not.toBe('demo-mission-1')
    expect(replaced.nextState.missions).toHaveLength(seed.missions.length)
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
          chapterId: 'demo-ch-9709-1',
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
          chapterIds: ['demo-ch-9702-3'],
          provenanceMode: 'inherit',
        },
      ],
    })
    expect(practiceRes.error).toBeUndefined()

    const physicsAccuracy = buildDemoStatsChapterAccuracy(practiceRes.nextState, 'demo-subj-9702')
    const circuitsRow = physicsAccuracy.find((c) => c.chapter_id === 'demo-ch-9702-3')
    expect(circuitsRow).toBeDefined()
    expect(circuitsRow!.attempt_count).toBeGreaterThan(1)

    const indicators = buildDemoStatsStudyIndicators(practiceRes.nextState, 'demo-subj-9702')
    expect(indicators.length).toBeGreaterThan(0)
    expect(indicators[0].predicted.predictedPercentage).not.toBeNull()

    // Chapter notes update preserves papers/sessions
    const afterNotes = demoUpdateChapterNotes(practiceRes.nextState, 'demo-ch-9702-3', 'complete')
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

    const chRes = await updateChapterStatus('demo-ch-9709-1', 'complete')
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
          chapterIds: ['demo-ch-9709-1'],
          provenanceMode: 'inherit',
        },
        {
          itemOrder: 2,
          questionLabel: 'Q2',
          marksObtained: 6,
          marksAvailable: 10,
          chapterIds: ['demo-ch-9709-2'],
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
          chapterIds: ['demo-ch-9709-1'],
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
      { chapterId: 'demo-ch-9709-1', marksObtained: 60, marksAvailable: 80 },
    ])
    expect(badMaxBreakdown.error).toMatch(/exceed paper max/i)
    expect(badMaxBreakdown.nextState).toBe(edited.nextState)

    // Impossible remainder: 30 obtained / 65 available leaves 31 obtained in 10 remaining available!
    const impossibleRemainder = demoUpdatePaperQuestions(edited.nextState, 'demo-paper-1', [
      { chapterId: 'demo-ch-9709-1', marksObtained: 30, marksAvailable: 65 },
    ])
    expect(impossibleRemainder.error).toMatch(/impossible remainder/i)
    expect(impossibleRemainder.nextState).toBe(edited.nextState)

    // Complete breakdown (75 available) with mismatched obtained (60 !== 61)
    const mismatchedComplete = demoUpdatePaperQuestions(edited.nextState, 'demo-paper-1', [
      { chapterId: 'demo-ch-9709-1', marksObtained: 60, marksAvailable: 75 },
    ])
    expect(mismatchedComplete.error).toMatch(/must equal paper score/i)

    // Valid partial breakdown (20/25 -> 41 remaining in 50 available)
    const validPartial = demoUpdatePaperQuestions(edited.nextState, 'demo-paper-1', [
      { chapterId: 'demo-ch-9709-1', marksObtained: 20, marksAvailable: 25 },
    ])
    expect(validPartial.error).toBeUndefined()
    const unrelatedPaperQsBefore = edited.nextState.paperQuestions.filter((q) => q.paper_id !== 'demo-paper-1')
    const unrelatedPaperQsAfter = validPartial.nextState.paperQuestions.filter((q) => q.paper_id !== 'demo-paper-1')
    expect(unrelatedPaperQsAfter).toEqual(unrelatedPaperQsBefore)

    // Valid complete breakdown (30/35 + 31/40 = 61/75)
    const goodBreakdown = demoUpdatePaperQuestions(validPartial.nextState, 'demo-paper-1', [
      { chapterId: 'demo-ch-9709-1', marksObtained: 30, marksAvailable: 35 },
      { chapterId: 'demo-ch-9709-2', marksObtained: 31, marksAvailable: 40 },
    ])
    expect(goodBreakdown.error).toBeUndefined()
    const mathAcc = buildDemoStatsChapterAccuracy(goodBreakdown.nextState, 'demo-subj-9709')
    expect(mathAcc.some((c) => c.chapter_id === 'demo-ch-9709-1')).toBe(true)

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
      chapterIds: ['demo-ch-9709-1'],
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
        chapterIds: ['demo-ch-9709-1'],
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

  it('upgrades v1.3.5 (schemaVersion: 1) saved session state cleanly without losing progress', () => {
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
    expect(loaded.status).toBe('persisted')
    expect(loaded.state.schemaVersion).toBe(2)
    expect(loaded.state.profile.total_xp).toBe(1250)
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

    // 1. Different-paper chapter (Statistics 1 on Pure 1) is rejected and preserves analytics
    const diffPaperRes = demoUpdatePaperQuestions(seed, mathP1Paper.id, [
      { chapterId: 'demo-ch-9709-3', marksObtained: 10, marksAvailable: 15 },
    ])
    expect(diffPaperRes.error).toMatch(/eligible chapter mapped to this paper/i)
    expect(diffPaperRes.nextState).toBe(seed)
    expect(JSON.stringify(buildDemoStatsChapterAccuracy(diffPaperRes.nextState, 'demo-subj-9709'))).toBe(
      initialMathAccuracy
    )

    // 2. Wrong-stage chapter (A2 Pure 3 on AS Pure 1) is rejected
    const wrongStageChapRes = demoUpdatePaperQuestions(seed, mathP1Paper.id, [
      { chapterId: 'demo-ch-9709-5', marksObtained: 10, marksAvailable: 15 },
    ])
    expect(wrongStageChapRes.error).toMatch(/eligible chapter mapped to this paper/i)
    expect(wrongStageChapRes.nextState).toBe(seed)

    // 3. Valid mapped chapters on Math P1 succeed and update analytics
    const validRes = demoUpdatePaperQuestions(seed, mathP1Paper.id, [
      { chapterId: 'demo-ch-9709-1', marksObtained: 14, marksAvailable: 15 },
      { chapterId: 'demo-ch-9709-2', marksObtained: 20, marksAvailable: 25 },
    ])
    expect(validRes.error).toBeUndefined()
    const updatedAccuracy = buildDemoStatsChapterAccuracy(validRes.nextState, 'demo-subj-9709')
    expect(updatedAccuracy.some((r) => r.chapter_id === 'demo-ch-9709-1')).toBe(true)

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
      { chapterId: 'demo-ch-9702-4', marksObtained: 10, marksAvailable: 20 },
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
        { chapterId: 'demo-ch-9709-1', marksObtained: 10, marksAvailable: 15 },
      ]).error
    ).toMatch(/legacy paper/i)
    expect(
      demoUpdatePaperQuestions(stateWithLegacy, unresolvedPaper.id, [
        { chapterId: 'demo-ch-9709-1', marksObtained: 10, marksAvailable: 15 },
      ]).error
    ).toMatch(/cannot be resolved/i)
    expect(
      demoUpdatePaperQuestions(stateWithLegacy, noStagePaper.id, [
        { chapterId: 'demo-ch-9709-1', marksObtained: 10, marksAvailable: 15 },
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
          chapterId: 'demo-ch-9709-5',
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
      (r) => r.chapter_id === 'demo-ch-9709-7'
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
          chapterId: 'demo-ch-9709-7',
          marksObtained: 45,
          marksAvailable: 50,
        },
      ],
    })
    expect(validMech.error).toBeUndefined()
    const mechAccuracy = buildDemoStatsChapterAccuracy(validMech.nextState, 'demo-subj-9709').find(
      (r) => r.chapter_id === 'demo-ch-9709-7'
    )
    expect(mechAccuracy?.total_obtained).toBe((beforeMech?.total_obtained ?? 0) + 45)
    expect(mechAccuracy?.total_available).toBe((beforeMech?.total_available ?? 0) + 50)

    // 8. Rejects invalid variants and direct paperCode/subject/component/year/session mismatches while preserving unrelated records
    const invalidVariant = demoLogFullPaper(seed, {
      subjectId: 'demo-subj-9709',
      stage: 'a2',
      subjectPaperId: 'demo-sp-9709-p3',
      paperNumber: 3,
      variant: 9,
      paperCode: '9709/39/M/J/25',
      year: 2025,
      session: 'may_jun',
      attemptedAt: '2026-12-10',
      scoreRaw: 60,
      scoreMax: 75,
      timeTakenMins: 75,
      notes: null,
      questions: [],
    })
    expect(invalidVariant.error).toMatch(/variant must be 1, 2, or 3/i)
    expect(invalidVariant.nextState).toBe(seed)

    const mismatchCases = [
      { code: '9702/32/M/J/25', msg: /does not match selected subject/i },
      { code: '9709/12/M/J/25', msg: /does not match Paper 3/i },
      { code: '9709/39/M/J/25', msg: /variant \(9\) must be 1, 2, or 3/i },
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

    // Valid variant 1 & 3 succeed
    for (const v of [1, 3] as const) {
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
      questions: [{ questionNumber: ' ', chapterId: 'demo-ch-9709-1', marksObtained: 10, marksAvailable: 10 }],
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
      questions: [{ questionNumber: '1', chapterId: 'demo-ch-9709-1', marksObtained: 5, marksAvailable: 10 }],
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
        { questionNumber: '2(a)', chapterId: 'demo-ch-9709-1', marksObtained: 8, marksAvailable: 10 },
        { questionNumber: '2(b)', chapterId: 'demo-ch-9709-2', marksObtained: 7, marksAvailable: 10 },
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
      { questionNumber: '2(a)', chapterId: 'demo-ch-9709-1', marksObtained: 9, marksAvailable: 10 },
      { questionNumber: '2(b)', chapterId: 'demo-ch-9709-2', marksObtained: 6, marksAvailable: 10 },
    ])
    expect(updated.error).toBeUndefined()
    const updatedQs = updated.nextState.paperQuestions.filter((q) => q.paper_id === logged.paperId)
    expect(updatedQs.map((q) => q.question_number)).toEqual(['2(a)', '2(b)'])

    // 4. Old v1.3.5 (schemaVersion 1) and v1.3.6 states lacking question_number parse safely with null (never inferred)
    const legacyV1 = JSON.parse(JSON.stringify(seed))
    legacyV1.schemaVersion = 1
    delete legacyV1.targetGrades
    legacyV1.paperQuestions = legacyV1.paperQuestions.map((q: Record<string, unknown>) => {
      const rest = { ...q }
      delete rest.question_number
      return rest
    })
    const parsedLegacy = parseDemoState(JSON.stringify(legacyV1))
    expect(parsedLegacy).not.toBeNull()
    expect(parsedLegacy!.paperQuestions.length).toBe(seed.paperQuestions.length)
    expect(parsedLegacy!.paperQuestions.every((q) => q.question_number == null)).toBe(true)
  })
})
