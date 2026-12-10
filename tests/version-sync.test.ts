import { describe, it, expect } from 'vitest'
import { CURRENT_RELEASE } from '@/lib/version'
import packageJson from '../package.json'

describe('Semantic Version Synchronization', () => {
  it('synchronizes package.json version with CURRENT_RELEASE metadata', () => {
    expect(packageJson.version).toBe(CURRENT_RELEASE.version)
    expect(CURRENT_RELEASE.version).toBe('1.3.6')
    expect(CURRENT_RELEASE.releaseDate).toBe('2026-12-10')
  })

  it('contains complete release metadata structure', () => {
    expect(CURRENT_RELEASE.title).toBe('Richer Guest Demo Workflows')
    expect(CURRENT_RELEASE.changes).toEqual([
      'Demo subjects now let visitors change target grades (separate from the still-planned Target-Grade Marks Planner).',
      'Question-practice logging in demo mode now supports multi-question sessions and editing existing sessions.',
      'Full past papers in the demo now include an editable question-level chapter breakdown.',
    ])
  })
})
