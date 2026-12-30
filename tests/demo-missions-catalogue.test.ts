import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { getFixedSubjectCombinations } from '@/components/subjects/paper-selection-panel'
import { PaperDetailView } from '@/components/papers/paper-detail-view'
import {
  GENERATED_DEMO_CHAPTERS,
  GENERATED_DEMO_CHAPTER_PAPERS,
  GENERATED_DEMO_PAPERS,
  GENERATED_DEMO_ROUTES,
  GENERATED_DEMO_SUBJECTS,
} from '@/lib/demo/catalogue.generated'
import {
  buildDemoMissionCandidates,
  generateDemoDailyMissionsForDate,
} from '@/lib/demo/missions'
import {
  demoArchiveSubject,
  demoCompleteMission,
  demoConfigureSubjectRoute,
  demoDeletePracticeSession,
  demoLogQuestionPractice,
  demoReplaceMission,
  demoRolloverDailyMissions,
  demoUndoMission,
  demoUpdateChapterNotes,
  demoUpdateExamDate,
  demoUpdateQuestionPractice,
} from '@/lib/demo/reducer'
import { createDemoSeedState } from '@/lib/demo/seed'
import { buildDemoStatsChapterAccuracy } from '@/lib/demo/selectors'
import { loadDemoState, parseDemoState, saveDemoState } from '@/lib/demo/storage'
import { DEMO_SCHEMA_VERSION } from '@/lib/demo/types'

describe('Demo Catalogue Fidelity (independent source & integrity checks)', () => {
  it('matches exact active chapter counts across all 5 A-Level subjects (144 total)', () => {
    expect(GENERATED_DEMO_SUBJECTS.map((s) => s.code)).toEqual(['9709', '9231', '9702', '9701', '9618'])
    expect(GENERATED_DEMO_CHAPTERS['9709']).toHaveLength(38)
    expect(GENERATED_DEMO_CHAPTERS['9231']).toHaveLength(24)
    expect(GENERATED_DEMO_CHAPTERS['9702']).toHaveLength(25)
    expect(GENERATED_DEMO_CHAPTERS['9701']).toHaveLength(37)
    expect(GENERATED_DEMO_CHAPTERS['9618']).toHaveLength(20)
    const total = Object.values(GENERATED_DEMO_CHAPTERS).reduce((sum, list) => sum + list.length, 0)
    expect(total).toBe(144)
  })

  it('maintains uniqueness and referential integrity across chapters, papers, and routes', () => {
    for (const subj of GENERATED_DEMO_SUBJECTS) {
      const code = subj.code
      const chapters = GENERATED_DEMO_CHAPTERS[code]
      const papers = GENERATED_DEMO_PAPERS[code]
      const routes = GENERATED_DEMO_ROUTES[code]
      const mappings = GENERATED_DEMO_CHAPTER_PAPERS[code]

      const chIds = new Set(chapters.map((c) => c.id))
      const pIds = new Set(papers.map((p) => p.id))
      expect(chIds.size).toBe(chapters.length)
      expect(pIds.size).toBe(papers.length)
      expect(new Set(routes.map((r) => `${r.route}:${r.combination_key}`)).size).toBe(routes.length)

      for (const [chId, paperId] of mappings) {
        expect(chIds.has(chId)).toBe(true)
        expect(pIds.has(paperId)).toBe(true)
      }
      for (const route of routes) {
        for (const rp of route.papers) {
          expect(pIds.has(rp.subject_paper_id)).toBe(true)
        }
      }
    }
  })

  it('excludes deprecated Pure 1 Vectors, enforces stage/route rules, and preserves practical-paper exceptions', () => {
    const mathChapters = GENERATED_DEMO_CHAPTERS['9709']
    expect(mathChapters.some((c) => /Deprecated/i.test(c.title))).toBe(false)
    expect(mathChapters.filter((c) => c.component === 'Pure 1')).toHaveLength(8)
    expect(mathChapters.filter((c) => c.component === 'Pure 2').every((c) => c.stage === 'route_dependent')).toBe(true)
    expect(mathChapters.filter((c) => c.component === 'Pure 3').every((c) => c.stage === 'a2')).toBe(true)
    expect(mathChapters.filter((c) => c.component === 'Mechanics').every((c) => c.stage === 'route_dependent')).toBe(true)
    expect(mathChapters.filter((c) => c.component === 'Statistics 2').every((c) => c.stage === 'a2')).toBe(true)

    // Practical papers (9702 Paper 3/5, 9701 Paper 3/5) have 0 mapped chapters in 024
    const physMappedPapers = new Set(GENERATED_DEMO_CHAPTER_PAPERS['9702'].map(([, pid]) => pid))
    expect(physMappedPapers.has('demo-sp-9702-p3')).toBe(false)
    expect(physMappedPapers.has('demo-sp-9702-p5')).toBe(false)

    const chemMappedPapers = new Set(GENERATED_DEMO_CHAPTER_PAPERS['9701'].map(([, pid]) => pid))
    expect(chemMappedPapers.has('demo-sp-9701-p3')).toBe(false)
    expect(chemMappedPapers.has('demo-sp-9701-p5')).toBe(false)

    // Cross-check 024 source still contains deprecated marker excluded above
    const mig024 = fs.readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20260826000024_mvp_syllabus_content.sql'),
      'utf8'
    )
    expect(mig024).toContain('Vectors (Deprecated Pure 1)')
  })

  it('passes deterministic --check regeneration against SQL migrations', () => {
    const output = execFileSync(
      process.execPath,
      [path.join(process.cwd(), 'scripts/generate-demo-catalogue.mjs'), '--check'],
      { encoding: 'utf8' }
    )
    expect(output).toContain('Demo catalogue up to date')
  })
})

describe('Demo Mission Equivalence & Boundary Rules', () => {
  it('generates all 5 SQL mission candidate types with matching XP, durations, and stage/route eligibility', () => {
    const state = createDemoSeedState('2026-12-14')
    const candidates = buildDemoMissionCandidates(state, '2026-12-14')
    const types = new Set(candidates.map((c) => c.type))

    expect(types.has('complete_notes')).toBe(true)
    expect(types.has('revisit_weak_topic')).toBe(true)
    expect(types.has('review_chapter')).toBe(true)
    expect(types.has('confidence_check')).toBe(true)
    expect(types.has('attempt_paper')).toBe(true)

    const weak = candidates.find((c) => c.type === 'revisit_weak_topic')!
    expect(weak.xp_reward).toBe(40)
    expect(weak.estimated_minutes).toBe(30)
    expect(weak.difficulty).toBe('hard')

    const paper = candidates.find((c) => c.type === 'attempt_paper')!
    expect(paper.xp_reward).toBe(75)
    expect(paper.estimated_minutes).toBe(60)
    expect(paper.subject_paper_id).toBeTruthy()
  })

  it('excludes archived subjects, unconfirmed routes, past/null exam dates, and inaccessible A2/route chapters', () => {
    let state = createDemoSeedState('2026-12-14')

    // Switch Physics to as_only -> no Physics A2 chapters in mission candidates
    const physAsSelections = getFixedSubjectCombinations('9702', 'as_only')[0].selections
    const routeRes = demoConfigureSubjectRoute(
      state,
      'demo-subj-9702',
      'as_only',
      physAsSelections
    )
    expect(routeRes.error).toBeUndefined()
    state = routeRes.nextState

    // Clear Chemistry exam date -> no Chemistry mission candidates
    const examRes = demoUpdateExamDate(state, 'demo-subj-9701', null)
    expect(examRes.error).toBeUndefined()
    state = examRes.nextState

    // Archive Mathematics -> no Mathematics mission candidates
    const archRes = demoArchiveSubject(state, 'demo-subj-9709')
    expect(archRes.error).toBeUndefined()
    state = archRes.nextState

    const candidates = buildDemoMissionCandidates(state, '2026-12-14')
    expect(candidates.some((c) => c.subject_id === 'demo-subj-9709')).toBe(false)
    expect(candidates.some((c) => c.subject_id === 'demo-subj-9701')).toBe(false)
    expect(candidates.every((c) => c.subject_id === 'demo-subj-9702')).toBe(true)
    expect(candidates.some((c) => c.target_entity_id.includes('-a2-'))).toBe(false)
  })

  it('marks replaced missions skipped, prevents (type, target) duplicates, enforces 120-min cap, and stops cleanly when exhausted', () => {
    let state = createDemoSeedState('2026-12-14')
    // Archive Physics and Chemistry so Mathematics has a bounded set of candidates, then clear pool
    state = demoArchiveSubject(state, 'demo-subj-9702').nextState
    state = demoArchiveSubject(state, 'demo-subj-9701').nextState
    state = { ...state, replacementPool: [] }

    const pendingMath = state.missions.find((m) => m.status === 'pending')!
    const rep1 = demoReplaceMission(state, pendingMath.id, '2026-12-14T10:00:00.000Z')
    expect(rep1.error).toBeUndefined()
    expect(rep1.result?.new_mission).toBeDefined()
    state = rep1.nextState

    // Old mission is kept as skipped so (type, target_entity_id) cannot be regenerated
    const skippedOld = state.missions.find((m) => m.id === pendingMath.id)
    expect(skippedOld?.status).toBe('skipped')

    const activeMinutes = state.missions
      .filter((m) => m.mission_date === '2026-12-14' && m.status !== 'skipped')
      .reduce((sum, m) => sum + m.estimated_minutes, 0)
    expect(activeMinutes).toBeLessThanOrEqual(120)

    // Repeated replacements eventually exhaust candidates without corrupting unrelated records
    const mathAsRes = demoConfigureSubjectRoute(state, 'demo-subj-9709', 'as_only', [
      { component_name: 'Pure 1', paper_number: 1, stage: 'as' },
      { component_name: 'Pure 2', paper_number: 2, stage: 'as' },
    ])
    expect(mathAsRes.error).toBeUndefined()
    state = mathAsRes.nextState
    const beforePapers = state.papers
    let exhaustedError: string | undefined
    for (let i = 0; i < 200; i += 1) {
      const nextPending = state.missions.find((m) => m.status === 'pending')
      if (!nextPending) break
      const res = demoReplaceMission(state, nextPending.id, '2026-12-14T10:05:00.000Z')
      if (res.error) {
        exhaustedError = res.error
        break
      }
      state = res.nextState
    }
    expect(exhaustedError).toBeTruthy()
    expect(state.papers).toEqual(beforePapers)
  })

  it('supports daily rollover generation respecting workload and variety bounds', () => {
    const state = createDemoSeedState('2026-12-14')
    const rolled = demoRolloverDailyMissions(state, '2026-12-15', '2026-12-15T08:00:00.000Z')
    const todayActive = rolled.missions.filter((m) => m.mission_date === '2026-12-15' && m.status !== 'skipped')
    expect(todayActive.length).toBe(3)
    const mins = todayActive.reduce((s, m) => s + m.estimated_minutes, 0)
    expect(mins).toBeGreaterThanOrEqual(60)
    expect(mins).toBeLessThanOrEqual(120)
    expect(rolled.streak.active_today).toBe(false)

    // Calling generateDemoDailyMissionsForDate again for same date returns [] (budget 0)
    expect(
      generateDemoDailyMissionsForDate(rolled, '2026-12-15', (p) => `${p}-x`, '2026-12-15T09:00:00.000Z')
    ).toEqual([])
  })
})

describe('Demo Schema-5 Round Trip & Recovery', () => {
  it('round-trips schema 5 state and resets malformed/non-canonical state safely', () => {
    const state = createDemoSeedState('2026-12-14')
    expect(state.schemaVersion).toBe(DEMO_SCHEMA_VERSION)
    const parsed = parseDemoState(JSON.stringify(state))
    expect(parsed?.schemaVersion).toBe(6)

    // Non-canonical old chapter ID triggers clean reset rather than silent remapping
    const legacyState = {
      ...state,
      schemaVersion: 4,
      chapterProgress: {
        'demo-ch-9709-1': { notes_status: 'complete', confidence: 4, updated_at: '2026-12-10T00:00:00.000Z' },
      },
    }
    expect(parseDemoState(JSON.stringify(legacyState))).toBeNull()

    // Storage round-trip and failure fallback
    sessionStorage.clear()
    expect(saveDemoState(state)).toBe('persisted')
    expect(loadDemoState().status).toBe('persisted')
    sessionStorage.setItem('atlas_demo_state_v1', '{bad json')
    expect(loadDemoState().status).toBe('recovered_from_corrupt')
  })
})

describe('Shared PaperDetailView Edge States', () => {
  it('renders ARIA table semantics, unmapped/null labels, multi-component breakdown, and empty state', () => {
    const { rerender } = render(
      React.createElement(PaperDetailView, {
        paper: {
          id: 'p1',
          paper_code: '9709/12/M/J/24-LONG-CUSTOM-VARIANT',
          score_raw: 40,
          score_max: 75,
          accuracy_pct: 53.3,
          attempted_at: '2026-12-10',
          time_taken_mins: 90,
          notes: 'Checked edge cases',
          stage: 'as',
          subjects: { name: 'Mathematics' },
        },
        questions: [
          {
            id: 'q1',
            question_number: null,
            marks_obtained: 20,
            marks_available: 35,
            chapters: null,
          },
          {
            id: 'q2',
            question_number: '2(a)',
            marks_obtained: 20,
            marks_available: 40,
            chapters: {
              title: 'Very Long Chapter Title For Wrapping Verification Across Narrow Viewports',
              component: 'Pure 1',
            },
          },
        ],
        backHref: '/demo/logs',
      })
    )

    expect(screen.getByRole('table', { name: 'Question breakdown' })).toBeTruthy()
    expect(screen.getByText('Unmapped')).toBeTruthy()
    expect(screen.getByText('—')).toBeTruthy()
    expect(screen.getByText('By Component')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Back to Logs/i }).getAttribute('href')).toBe('/demo/logs')

    rerender(
      React.createElement(PaperDetailView, {
        paper: {
          id: 'p2',
          paper_code: '9702/22/O/N/24',
          score_raw: 50,
          score_max: 60,
          accuracy_pct: 83.3,
          attempted_at: '2026-12-10',
          time_taken_mins: null,
          notes: null,
          stage: null,
          subjects: { name: 'Physics' },
        },
        questions: [],
        backHref: '/demo/logs',
      })
    )
    expect(screen.getByText('No questions logged')).toBeTruthy()
  })
})

describe('Demo XP Accounting, Streaks, Achievements & Scoring Parity', () => {
  it('reverses and re-awards daily +25 bonus accurately across replace -> complete all -> undo -> re-complete', () => {
    let state = createDemoSeedState('2026-12-14')
    const baseXp = state.profile.total_xp

    // Replace mission 1 (leaves a skipped record for mission 1!)
    const rep = demoReplaceMission(state, 'demo-mission-1', '2026-12-14T09:00:00.000Z')
    expect(rep.error).toBeUndefined()
    state = rep.nextState
    const replacedId = rep.result!.new_mission!.id
    const mReplXp = state.missions.find((m) => m.id === replacedId)!.xp_reward

    // Complete mission 2 (+35, plus day-7 streak_bonus_7 +150 & streak_7 +150) and mission 3 (+50) -> no daily bonus yet
    const c2 = demoCompleteMission(state, 'demo-mission-2', '2026-12-14T09:05:00.000Z')
    expect(c2.result?.daily_bonus_xp).toBe(0)
    expect(c2.result?.streak_bonus_xp).toBe(150)
    state = c2.nextState

    const c3 = demoCompleteMission(state, 'demo-mission-3', '2026-12-14T09:10:00.000Z')
    expect(c3.result?.daily_bonus_xp).toBe(0)
    state = c3.nextState

    // Complete replaced mission -> last active mission today, skipped mission 1 does NOT block +25 bonus!
    // Also unlocks speed_run (+200 XP) because 3 missions completed today!
    const cRepl = demoCompleteMission(state, replacedId, '2026-12-14T09:15:00.000Z')
    expect(cRepl.result?.daily_bonus_xp).toBe(25)
    expect(cRepl.result?.achievements_unlocked).toEqual(
      expect.arrayContaining([{ key: 'speed_run', xp: 200 }])
    )
    const afterAllXp = cRepl.nextState.profile.total_xp
    expect(afterAllXp).toBe(baseXp + 35 + 150 + 150 + 50 + mReplXp + 25 + 200)
    state = cRepl.nextState

    // Duplicate completion is rejected without adding XP
    expect(demoCompleteMission(state, replacedId, '2026-12-14T09:16:00.000Z').error).toMatch(/already completed/i)

    // Undo replaced mission within 10-minute window -> reverses mission XP + 25 daily bonus + 200 speed_run!
    const undone = demoUndoMission(state, replacedId, '2026-12-14T09:20:00.000Z')
    expect(undone.error).toBeUndefined()
    expect(undone.result?.daily_bonus_xp_reversed).toBe(25)
    expect(undone.result?.achievement_xp_reversed).toBe(200)
    expect(undone.nextState.profile.total_xp).toBe(baseXp + 35 + 150 + 150 + 50)
    expect(undone.nextState.unlockedAchievements.some((a) => a.key === 'speed_run')).toBe(false)

    // Duplicate undo is rejected
    expect(demoUndoMission(undone.nextState, replacedId, '2026-12-14T09:21:00.000Z').error).toMatch(/already been undone/i)

    // Re-complete replaced mission -> awards mission XP + 25 daily bonus + re-unlocks speed_run (+200)
    const reCompleted = demoCompleteMission(undone.nextState, replacedId, '2026-12-14T09:22:00.000Z')
    expect(reCompleted.error).toBeUndefined()
    expect(reCompleted.result?.daily_bonus_xp).toBe(25)
    expect(reCompleted.result?.achievements_unlocked).toEqual(
      expect.arrayContaining([{ key: 'speed_run', xp: 200 }])
    )
    expect(reCompleted.nextState.profile.total_xp).toBe(afterAllXp)
  })

  it('rejects missions from other local dates and expired 10-minute undo windows', () => {
    const state = createDemoSeedState('2026-12-14')
    // Completing on next day without rollover fails local date guard
    expect(demoCompleteMission(state, 'demo-mission-1', '2026-12-15T09:00:00.000Z').error).toMatch(/local calendar day/i)

    const c = demoCompleteMission(state, 'demo-mission-1', '2026-12-14T09:00:00.000Z')
    expect(c.error).toBeUndefined()
    // 11 minutes later -> undo window expired
    expect(demoUndoMission(c.nextState, 'demo-mission-1', '2026-12-14T09:11:00.000Z').error).toMatch(/expired/i)
  })

  it('tracks streak progression, same-day idempotency, gaps, 7-day milestone + achievement, undo reversal, and timezone boundaries', () => {
    // Set streak at 6 ending 2026-12-13 so completing on 2026-12-14 hits 7-day milestone (+150) + streak_7 (+150)!
    let state = createDemoSeedState('2026-12-14')
    state = {
      ...state,
      streak: { current: 6, longest: 11, last_date: '2026-12-13', active_today: false },
      missions: state.missions.map((m) =>
        m.id === 'demo-mission-hist-1'
          ? m
          : m
      ),
    }

    // 2026-12-13T18:30:00Z is 2026-12-14 02:30 AM in Asia/Kuala_Lumpur (UTC+8) -> triggers night_owl (+100) + streak_7 (+150) + streak_bonus_7 (+150)
    const hit7 = demoCompleteMission(state, 'demo-mission-1', '2026-12-13T18:30:00.000Z')
    expect(hit7.error).toBeUndefined()
    expect(hit7.result?.streak_days).toBe(7)
    expect(hit7.result?.streak_bonus_xp).toBe(150)
    expect(hit7.result?.achievement_xp).toBe(250) // streak_7 (150) + night_owl (100)
    expect(hit7.nextState.streak.longest).toBe(11)

    // Same-day repeat completion does NOT increment streak or re-award streak_7/night_owl
    const sameDay = demoCompleteMission(hit7.nextState, 'demo-mission-2', '2026-12-14T14:00:00.000Z')
    expect(sameDay.result?.streak_days).toBe(7)
    expect(sameDay.result?.streak_bonus_xp).toBe(0)

    // Undo of hit7 reverses mission + streak_bonus_7 + streak_7 + night_owl and recalculates streak from history (6)
    const undone7 = demoUndoMission(hit7.nextState, 'demo-mission-1', '2026-12-13T18:35:00.000Z')
    expect(undone7.result?.streak_bonus_xp_reversed).toBe(150)
    expect(undone7.result?.achievement_xp_reversed).toBe(250)
    expect(undone7.nextState.profile.total_xp).toBe(state.profile.total_xp)
    expect(undone7.nextState.streak.current).toBe(6)
    expect(undone7.nextState.streak.longest).toBe(11)

    // Gap resets current streak to 1 while preserving longest (11); paper logging awards +75 XP and updates streak
    const afterGap = demoRolloverDailyMissions(state, '2026-12-20', '2026-12-20T08:00:00.000Z')
    expect(afterGap.streak.current).toBe(0)
    expect(afterGap.streak.longest).toBe(11)
    const gapMission = afterGap.missions.find((m) => m.mission_date === '2026-12-20' && m.status === 'pending')!
    const gapComplete = demoCompleteMission(afterGap, gapMission.id, '2026-12-20T10:00:00.000Z')
    expect(gapComplete.nextState.streak.current).toBe(1)
    expect(gapComplete.nextState.streak.longest).toBe(11)

    // Timezone boundary: 2026-12-15T01:00:00Z is still 2026-12-14 in America/Los_Angeles (UTC-8)!
    const laState: typeof state = {
      ...state,
      profile: { ...state.profile, timezone: 'America/Los_Angeles' },
    }
    const laComplete = demoCompleteMission(laState, 'demo-mission-1', '2026-12-15T01:00:00.000Z')
    expect(laComplete.error).toBeUndefined()
    expect(laComplete.nextState.streak.last_date).toBe('2026-12-14')
  })

  it('changes candidate ordering with subject priority and chapter review timestamps / revision counts', () => {
    const base = createDemoSeedState('2026-12-14')

    // Raise Chemistry priority from 2 -> 5 and lower Mathematics from 4 -> 1
    const prioritized = {
      ...base,
      subjectEnrollments: {
        ...base.subjectEnrollments,
        'demo-subj-9701': { ...base.subjectEnrollments['demo-subj-9701'], priority: 5 },
        'demo-subj-9709': { ...base.subjectEnrollments['demo-subj-9709'], priority: 1 },
      },
    }
    const baseCandidates = buildDemoMissionCandidates(base, '2026-12-14', '2026-12-14T12:00:00.000Z')
    const prioCandidates = buildDemoMissionCandidates(prioritized, '2026-12-14', '2026-12-14T12:00:00.000Z')

    const baseChem = baseCandidates.find((c) => c.subject_id === 'demo-subj-9701' && c.type === 'review_chapter')!
    const prioChem = prioCandidates.find((c) => c.subject_id === 'demo-subj-9701' && c.type === 'review_chapter')!
    expect(prioChem.score).toBeGreaterThan(baseChem.score)

    // Recently reviewed + higher revision_count lowers recency_penalty and score
    const reviewedState = {
      ...base,
      chapterProgress: {
        ...base.chapterProgress,
        'demo-ch-9709-pure-1-1': {
          notes_status: 'complete' as const,
          confidence: 5,
          updated_at: '2026-12-14T11:00:00.000Z',
          last_reviewed_at: '2026-12-14T11:00:00.000Z',
          revision_count: 5,
        },
      },
    }
    const revCandidates = buildDemoMissionCandidates(reviewedState, '2026-12-14', '2026-12-14T12:00:00.000Z')
    const beforePure1 = baseCandidates.find((c) => c.target_entity_id === 'demo-ch-9709-pure-1-1' && c.type === 'review_chapter')!
    const afterPure1 = revCandidates.find((c) => c.target_entity_id === 'demo-ch-9709-pure-1-1' && c.type === 'review_chapter')!
    expect(afterPure1.score).toBeLessThan(beforePure1.score)
  })

  it('rejects duplicate unlockedAchievements and invalid xpEvents in untrusted saved state', () => {
    const seed = createDemoSeedState('2026-12-14')
    expect(
      parseDemoState(
        JSON.stringify({
          ...seed,
          unlockedAchievements: [
            { key: 'first_blood', unlocked_at: '2026-12-14T08:00:00.000Z' },
            { key: 'first_blood', unlocked_at: '2026-12-14T09:00:00.000Z' },
          ],
        })
      )
    ).toBeNull()

    expect(
      parseDemoState(
        JSON.stringify({
          ...seed,
          xpEvents: [{ id: 'bad', event_type: 'unknown_type', xp_amount: 10, reference_id: null, created_at: '2026-12-14T08:00:00.000Z' }],
        })
      )
    ).toBeNull()
  })
})

describe('Demo Practice XP & Notes Timestamp Parity', () => {
  it('creates, edits, and deletes question practice without awarding XP or altering level, ledger, streak, or achievements', () => {
    const base = createDemoSeedState('2026-12-14')
    // Near Level 6 threshold (1500 XP): accidental +15 would cross Level 6!
    const nearThreshold = {
      ...base,
      profile: {
        ...base.profile,
        total_xp: 1495,
        current_level: 5,
        level_title: 'Tactician',
      },
    }

    const beforeProfile = JSON.stringify(nearThreshold.profile)
    const beforeXpEvents = JSON.stringify(nearThreshold.xpEvents)
    const beforeStreak = JSON.stringify(nearThreshold.streak)
    const beforeAchievements = JSON.stringify(nearThreshold.unlockedAchievements)

    const logged = demoLogQuestionPractice(
      nearThreshold,
      {
        subjectId: 'demo-subj-9709',
        stage: 'as',
        sessionDate: '2026-12-14',
        title: 'Pure 1 Quadratics drill',
        durationMins: 25,
        notes: 'Source parity check',
        provenance: {},
        items: [
          {
            itemOrder: 1,
            questionLabel: 'Q1',
            marksObtained: 9,
            marksAvailable: 10,
            chapterIds: ['demo-ch-9709-pure-1-1'],
            provenanceMode: 'inherit',
          },
        ],
      },
      '2026-12-14T10:00:00.000Z'
    )
    expect(logged.error).toBeUndefined()
    expect(logged.sessionId).toBeTruthy()
    expect(JSON.stringify(logged.nextState.profile)).toBe(beforeProfile)
    expect(JSON.stringify(logged.nextState.xpEvents)).toBe(beforeXpEvents)
    expect(JSON.stringify(logged.nextState.streak)).toBe(beforeStreak)
    expect(JSON.stringify(logged.nextState.unlockedAchievements)).toBe(beforeAchievements)
    expect(logged.nextState.practiceSessions.length).toBe(nearThreshold.practiceSessions.length + 1)

    const acc = buildDemoStatsChapterAccuracy(logged.nextState, 'demo-subj-9709')
    expect(acc.some((c) => c.chapter_id === 'demo-ch-9709-pure-1-1' && c.total_available >= 10)).toBe(true)

    const edited = demoUpdateQuestionPractice(
      logged.nextState,
      {
        sessionId: logged.sessionId!,
        sessionDate: '2026-12-14',
        title: 'Pure 1 Quadratics drill (edited)',
        durationMins: 30,
        notes: 'Updated',
        provenance: {},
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
      },
      '2026-12-14T10:05:00.000Z'
    )
    expect(edited.error).toBeUndefined()
    expect(JSON.stringify(edited.nextState.profile)).toBe(beforeProfile)

    const deleted = demoDeletePracticeSession(edited.nextState, logged.sessionId!)
    expect(JSON.stringify(deleted.profile)).toBe(beforeProfile)
    expect(deleted.practiceSessions.length).toBe(nearThreshold.practiceSessions.length)
  })

  it('writes last_reviewed_at on every notes-status save while preserving XP, revision_count, streak, and candidate scoring rules', () => {
    const base = createDemoSeedState('2026-12-14')
    const chId = 'demo-ch-9702-as-core-11' // seeded as notes_status: 'none', last_reviewed_at: null, revision_count: 0

    // Before update: 14 days default recency_penalty = 1.0
    const beforeCand = buildDemoMissionCandidates(base, '2026-12-14', '2026-12-14T12:00:00.000Z').find(
      (c) => c.target_entity_id === chId && c.type === 'review_chapter'
    )!

    // 1. none -> in_progress: updates last_reviewed_at, +10 XP, revision_count stays 0, streak unchanged
    const s1 = demoUpdateChapterNotes(base, chId, 'in_progress', '2026-12-14T10:00:00.000Z')
    expect(s1.chapterProgress[chId].last_reviewed_at).toBe('2026-12-14T10:00:00.000Z')
    expect(s1.chapterProgress[chId].revision_count).toBe(0)
    expect(s1.profile.total_xp).toBe(base.profile.total_xp + 10)
    expect(s1.streak).toEqual(base.streak)

    // Candidate score drops immediately because daysSinceReviewed = 0 -> recency_penalty = 0
    const afterInProgCand = buildDemoMissionCandidates(s1, '2026-12-14', '2026-12-14T12:00:00.000Z').find(
      (c) => c.target_entity_id === chId && c.type === 'review_chapter'
    )!
    expect(afterInProgCand.score).toBeLessThan(beforeCand.score)

    // 2. Repeated save (in_progress -> in_progress): updates last_reviewed_at, 0 extra XP, revision_count stays 0
    const s2 = demoUpdateChapterNotes(s1, chId, 'in_progress', '2026-12-14T10:30:00.000Z')
    expect(s2.chapterProgress[chId].last_reviewed_at).toBe('2026-12-14T10:30:00.000Z')
    expect(s2.chapterProgress[chId].revision_count).toBe(0)
    expect(s2.profile.total_xp).toBe(s1.profile.total_xp)

    // 3. in_progress -> complete: updates last_reviewed_at, revision_count -> 1, +50 XP + day-7 streak milestone (+150)
    const s3 = demoUpdateChapterNotes(s2, chId, 'complete', '2026-12-14T11:00:00.000Z')
    expect(s3.chapterProgress[chId].last_reviewed_at).toBe('2026-12-14T11:00:00.000Z')
    expect(s3.chapterProgress[chId].revision_count).toBe(1)
    expect(s3.profile.total_xp).toBe(s2.profile.total_xp + 50 + 150)
    expect(s3.streak.current).toBe(7)

    // 4. complete -> none: updates last_reviewed_at, 0 extra XP, revision_count preserved at 1
    const s4 = demoUpdateChapterNotes(s3, chId, 'none', '2026-12-14T11:30:00.000Z')
    expect(s4.chapterProgress[chId].last_reviewed_at).toBe('2026-12-14T11:30:00.000Z')
    expect(s4.chapterProgress[chId].revision_count).toBe(1)
    expect(s4.profile.total_xp).toBe(s3.profile.total_xp)
  })
})
