import { describe, it, expect, beforeEach, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { evaluateProxyRouteRule } from '@/lib/auth/route-guard'
import { createDemoSeedState } from '@/lib/demo/seed'
import {
  DEMO_STORAGE_KEY,
  loadDemoState,
  parseDemoState,
  resetDemoStorage,
  saveDemoState,
} from '@/lib/demo/storage'
import {
  demoCompleteMission,
  demoLogFullPaper,
  demoLogQuestionPractice,
  demoReplaceMission,
  demoUndoMission,
  demoUpdateChapterNotes,
} from '@/lib/demo/reducer'
import {
  buildDemoStatsChapterAccuracy,
  buildDemoStatsOverview,
  buildDemoStatsStudyIndicators,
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
})
