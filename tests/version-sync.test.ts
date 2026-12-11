import { describe, it, expect } from 'vitest'
import { CURRENT_RELEASE } from '@/lib/version'
import packageJson from '../package.json'

describe('Semantic Version Synchronization', () => {
  it('synchronizes package.json version with CURRENT_RELEASE metadata', () => {
    expect(packageJson.version).toBe(CURRENT_RELEASE.version)
    expect(CURRENT_RELEASE.version).toBe('1.3.7')
    expect(CURRENT_RELEASE.releaseDate).toBe('2026-12-10')
  })

  it('contains complete release metadata structure', () => {
    expect(CURRENT_RELEASE.title).toBe('Study Routes, Subject Setup & Paper Editing in Demo')
    expect(CURRENT_RELEASE.changes).toEqual([
      'Demo subjects now support switching study routes (AS Only, Staged, Full Level), unlocking A2, and selecting valid paper combinations using the shared setup controls.',
      'Visitors can add supported sample subjects, archive or restore subjects while preserving history, and set, change, or clear sample exam dates.',
      'Logged demo full papers can now be reopened and edited with question numbers, chapter mappings, and validation, while keeping the Target-Grade Marks Planner planned.',
    ])
  })
})
