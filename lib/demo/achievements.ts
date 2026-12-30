import { dateInTimeZone } from '@/lib/date'
import { GENERATED_DEMO_CHAPTERS } from './catalogue.generated'
import type { DemoState } from './types'

export interface DemoAchievementDefinition {
  key: string
  name: string
  description: string
  xp_reward: number
  is_secret: boolean
}

/**
 * Exact 20 achievement definitions from `supabase/migrations/20260704000012_seed_achievements.sql`.
 */
export const DEMO_ACHIEVEMENT_DEFINITIONS: DemoAchievementDefinition[] = [
  { key: 'first_blood', name: 'First Blood', description: 'Complete your first chapter notes', xp_reward: 100, is_secret: false },
  { key: 'paper_hunter', name: 'Paper Hunter', description: 'Log your first past paper attempt', xp_reward: 100, is_secret: false },
  { key: 'five_papers', name: 'Veteran', description: 'Log 5 past paper attempts', xp_reward: 150, is_secret: false },
  { key: 'ten_papers', name: 'Paper Master', description: 'Log 10 past paper attempts', xp_reward: 250, is_secret: false },
  { key: 'docs_connected', name: 'Digitised', description: 'Connect your Google Docs account', xp_reward: 75, is_secret: false },
  { key: 'linked_notes', name: 'Organised', description: 'Link a Google Doc to 5 or more chapters', xp_reward: 150, is_secret: false },
  { key: 'multi_subject', name: 'Polymath', description: 'Enrol in 3 or more subjects', xp_reward: 100, is_secret: false },
  { key: 'completionist', name: 'Completionist', description: 'Complete notes for every chapter in a subject', xp_reward: 500, is_secret: false },
  { key: 'high_confidence', name: 'Confident', description: 'Reach an average confidence rating of 4/5 across all chapters', xp_reward: 300, is_secret: false },
  { key: 'ace', name: 'Ace', description: 'Score 90% or above on a past paper', xp_reward: 200, is_secret: false },
  { key: 'perfect_score', name: 'Perfect', description: 'Score 100% on a past paper', xp_reward: 500, is_secret: false },
  { key: 'streak_7', name: 'On a Roll', description: 'Study for 7 consecutive days', xp_reward: 150, is_secret: false },
  { key: 'streak_30', name: 'Unstoppable', description: 'Maintain a 30-day study streak', xp_reward: 500, is_secret: false },
  { key: 'streak_100', name: 'Century', description: 'Reach a 100-day study streak', xp_reward: 2000, is_secret: true },
  { key: 'speed_run', name: 'Speed Run', description: 'Complete 3 missions in a single day', xp_reward: 200, is_secret: false },
  { key: 'consistent', name: 'Consistent', description: 'Complete missions on 14 different days', xp_reward: 300, is_secret: false },
  { key: 'night_owl', name: 'Night Owl', description: 'Study between midnight and 4 AM', xp_reward: 100, is_secret: true },
  { key: 'level_5', name: 'Tactician', description: 'Reach Level 5', xp_reward: 200, is_secret: false },
  { key: 'level_10', name: 'Atlas', description: 'Reach Level 10', xp_reward: 1000, is_secret: false },
  { key: 'atlas_legend', name: 'Atlas Legend', description: 'Reach the maximum level — you are a legend', xp_reward: 5000, is_secret: true },
]

function getLocalHour(isoTimestamp: string, timeZone: string): number | null {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      hour: '2-digit',
    }).formatToParts(new Date(isoTimestamp))
    const hourStr = parts.find((p) => p.type === 'hour')?.value
    if (!hourStr) return null
    const h = Number(hourStr)
    return h === 24 ? 0 : h
  } catch {
    const d = new Date(isoTimestamp)
    return Number.isNaN(d.getTime()) ? null : d.getUTCHours()
  }
}

function isAchievementConditionMet(
  key: string,
  state: DemoState,
  localToday: string
): boolean {
  switch (key) {
    case 'first_blood':
      return Object.values(state.chapterProgress).some((p) => p.notes_status === 'complete')
    case 'paper_hunter':
      return state.papers.length >= 1
    case 'five_papers':
      return state.papers.length >= 5
    case 'ten_papers':
      return state.papers.length >= 10
    case 'docs_connected':
    case 'linked_notes':
      return false // Google Docs integration is excluded from browser-local demo
    case 'multi_subject':
      return Object.values(state.subjectEnrollments).filter((e) => !e.is_archived).length >= 3
    case 'completionist': {
      for (const [subjectId, enr] of Object.entries(state.subjectEnrollments)) {
        if (enr.is_archived) continue
        const code = subjectId.replace('demo-subj-', '')
        const chapters = GENERATED_DEMO_CHAPTERS[code] ?? []
        if (chapters.length === 0) continue
        if (chapters.every((ch) => state.chapterProgress[ch.id]?.notes_status === 'complete')) {
          return true
        }
      }
      return false
    }
    case 'high_confidence': {
      const rated = Object.values(state.chapterProgress).filter(
        (p) => p.confidence !== null && p.confidence !== undefined
      )
      if (rated.length === 0) return false
      const avg = rated.reduce((s, p) => s + (p.confidence ?? 0), 0) / rated.length
      return avg >= 4
    }
    case 'ace':
      return state.papers.some((p) => Number(p.accuracy_pct) >= 90)
    case 'perfect_score':
      return state.papers.some((p) => Number(p.accuracy_pct) === 100)
    case 'streak_7':
      return state.streak.current >= 7
    case 'streak_30':
      return state.streak.current >= 30
    case 'streak_100':
      return state.streak.current >= 100
    case 'speed_run':
      return (
        state.missions.filter((m) => m.status === 'completed' && m.mission_date === localToday)
          .length >= 3
      )
    case 'consistent': {
      const distinctDates = new Set(
        state.missions.filter((m) => m.status === 'completed').map((m) => m.mission_date)
      )
      return distinctDates.size >= 14
    }
    case 'night_owl':
      return state.xpEvents.some((ev) => {
        const hr = getLocalHour(ev.created_at, state.profile.timezone)
        return hr !== null && hr < 4
      })
    case 'level_5':
      return state.profile.current_level >= 5
    case 'level_10':
      return state.profile.current_level >= 10
    case 'atlas_legend':
      return state.profile.current_level >= 15
    default:
      return false
  }
}

/**
 * Evaluates and returns newly unlocked achievements matching PostgreSQL
 * `check_and_unlock_achievements` (`20260826000022_as_a2_fixes.sql`).
 */
export function evaluateDemoAchievements(
  state: DemoState,
  nowIso: string
): Array<{ key: string; xp: number }> {
  const localToday = dateInTimeZone(new Date(nowIso), state.profile.timezone)
  const unlockedKeys = new Set(state.unlockedAchievements.map((a) => a.key))
  const newlyUnlocked: Array<{ key: string; xp: number }> = []

  for (const def of DEMO_ACHIEVEMENT_DEFINITIONS) {
    if (unlockedKeys.has(def.key)) continue
    if (isAchievementConditionMet(def.key, state, localToday)) {
      newlyUnlocked.push({ key: def.key, xp: def.xp_reward })
      unlockedKeys.add(def.key)
    }
  }

  return newlyUnlocked
}
