import { describe, it, expect } from 'vitest'
import { CURRENT_RELEASE } from '@/lib/version'
import packageJson from '../package.json'

describe('Semantic Version Synchronization', () => {
  it('synchronizes package.json version with CURRENT_RELEASE metadata', () => {
    expect(packageJson.version).toBe(CURRENT_RELEASE.version)
    expect(CURRENT_RELEASE.version).toBe('1.3.5')
    expect(CURRENT_RELEASE.releaseDate).toBe('2026-12-09')
  })

  it('contains complete release metadata structure', () => {
    expect(CURRENT_RELEASE.title).toBe('Recruiter Guest Demo')
    expect(CURRENT_RELEASE.changes).toEqual([
      'Visitors can now explore Atlas without signing in via a clearly labelled sample-student demo.',
      'All demo missions, chapter updates, and practice logs stay isolated in browser session storage and never touch real accounts.',
      'Includes a dismissible three-step tour, project overview, and one-click demo reset.',
    ])
  })
})
