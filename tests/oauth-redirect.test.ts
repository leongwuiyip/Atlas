import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import {
  isAllowedAtlasPreviewHostname,
  resolveOAuthOrigin,
  sanitizeAuthRedirectPath,
  type OAuthOriginEnv,
} from '@/lib/auth/oauth-origin'

const mockHeaders = vi.hoisted(() => vi.fn<() => Promise<Headers>>())
const mockRedirect = vi.hoisted(() =>
  vi.fn((url: string): never => {
    const err = new Error(`NEXT_REDIRECT:${url}`) as Error & { digest?: string }
    err.digest = `NEXT_REDIRECT;replace;${url}`
    throw err
  })
)
const mockSignInWithOAuth = vi.hoisted(() => vi.fn())
const mockExchangeCodeForSession = vi.hoisted(() => vi.fn())
const mockGetUser = vi.hoisted(() => vi.fn())
const mockProfileSingle = vi.hoisted(() => vi.fn())
const mockCreateClient = vi.hoisted(() =>
  vi.fn(async () => ({
    auth: {
      signInWithOAuth: mockSignInWithOAuth,
      exchangeCodeForSession: mockExchangeCodeForSession,
      getUser: mockGetUser,
    },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          single: mockProfileSingle,
        })),
      })),
    })),
  }))
)

vi.mock('next/headers', () => ({
  headers: mockHeaders,
}))

vi.mock('next/navigation', () => ({
  redirect: mockRedirect,
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: mockCreateClient,
}))

import { signInWithGoogle } from '@/lib/supabase/actions'
import { GET as authCallbackGet } from '@/app/api/auth/callback/route'

const PR46_IMMUTABLE_HOST = 'atlas-5k45jx7j9-atlas-726e.vercel.app'
const PR46_BRANCH_HOST = 'atlas-git-codex-diag-edit-paper-dialog-atlas-726e.vercel.app'
const STALE_M5_BRANCH_ORIGIN =
  'https://atlas-git-codex-milestone-5-target-grade-planner-atlas-726e.vercel.app'
const PROD_HOST = 'atlas-alpha-vert.vercel.app'
const PROD_ORIGIN = `https://${PROD_HOST}`

function makeHeaders(entries: Record<string, string>): Headers {
  return new Headers(entries)
}

describe('isAllowedAtlasPreviewHostname', () => {
  test('accepts immutable and branch Atlas Preview hostnames only', () => {
    expect(isAllowedAtlasPreviewHostname(PR46_IMMUTABLE_HOST)).toBe(true)
    expect(isAllowedAtlasPreviewHostname(PR46_BRANCH_HOST)).toBe(true)
    expect(isAllowedAtlasPreviewHostname('atlas-24bpvhvk0-atlas-726e.vercel.app')).toBe(true)
  })

  test('rejects unrelated Vercel projects, teams, subdomains, and external domains', () => {
    expect(isAllowedAtlasPreviewHostname('other-project-abc123.vercel.app')).toBe(false)
    expect(isAllowedAtlasPreviewHostname('other-project-atlas-726e.vercel.app')).toBe(false)
    expect(isAllowedAtlasPreviewHostname('atlas-5k45jx7j9-otherteam.vercel.app')).toBe(false)
    expect(isAllowedAtlasPreviewHostname('atlas-5k45jx7j9-atlas-726e.vercel.app.evil.com')).toBe(
      false
    )
    expect(isAllowedAtlasPreviewHostname('sub.atlas-5k45jx7j9-atlas-726e.vercel.app')).toBe(false)
    expect(isAllowedAtlasPreviewHostname('atlas-git--atlas-726e.vercel.app')).toBe(false)
    expect(isAllowedAtlasPreviewHostname(PROD_HOST)).toBe(false)
    expect(isAllowedAtlasPreviewHostname('evil.com')).toBe(false)
  })
})

describe('resolveOAuthOrigin', () => {
  const previewEnv: OAuthOriginEnv = {
    VERCEL_ENV: 'preview',
    VERCEL_URL: PR46_IMMUTABLE_HOST,
    VERCEL_BRANCH_URL: PR46_BRANCH_HOST,
    NEXT_PUBLIC_APP_URL: STALE_M5_BRANCH_ORIGIN,
  }

  test('resolves an allowed immutable Preview origin and ignores stale NEXT_PUBLIC_APP_URL', () => {
    const result = resolveOAuthOrigin({
      headers: makeHeaders({
        origin: `https://${PR46_IMMUTABLE_HOST}`,
        host: PR46_IMMUTABLE_HOST,
        'x-forwarded-proto': 'https',
      }),
      env: previewEnv,
    })

    expect(result).toEqual({
      ok: true,
      origin: `https://${PR46_IMMUTABLE_HOST}`,
    })
  })

  test('resolves an allowed Atlas branch Preview origin and ignores stale NEXT_PUBLIC_APP_URL', () => {
    const result = resolveOAuthOrigin({
      headers: makeHeaders({
        origin: `https://${PR46_BRANCH_HOST}`,
        'x-forwarded-host': PR46_BRANCH_HOST,
        host: PR46_IMMUTABLE_HOST,
        'x-forwarded-proto': 'https',
      }),
      env: previewEnv,
    })

    expect(result).toEqual({
      ok: true,
      origin: `https://${PR46_BRANCH_HOST}`,
    })
  })

  test('falls back to active Preview deployment origin (not stale NEXT_PUBLIC_APP_URL) when headers are absent', () => {
    expect(resolveOAuthOrigin({ env: previewEnv })).toEqual({
      ok: true,
      origin: `https://${PR46_BRANCH_HOST}`,
    })

    expect(
      resolveOAuthOrigin({
        env: {
          VERCEL_ENV: 'preview',
          VERCEL_URL: PR46_IMMUTABLE_HOST,
          NEXT_PUBLIC_APP_URL: STALE_M5_BRANCH_ORIGIN,
        },
      })
    ).toEqual({
      ok: true,
      origin: `https://${PR46_IMMUTABLE_HOST}`,
    })
  })

  test('rejects an unrelated Atlas Preview branch origin even if it matches stale NEXT_PUBLIC_APP_URL', () => {
    const result = resolveOAuthOrigin({
      headers: makeHeaders({
        origin: STALE_M5_BRANCH_ORIGIN,
        host: 'atlas-git-codex-milestone-5-target-grade-planner-atlas-726e.vercel.app',
        'x-forwarded-proto': 'https',
      }),
      env: previewEnv,
    })

    expect(result).toEqual({
      ok: false,
      reason: 'untrusted_origin',
    })
  })

  test('validates configured Preview fallback ONLY when both VERCEL_URL and VERCEL_BRANCH_URL are absent', () => {
    expect(
      resolveOAuthOrigin({
        env: {
          VERCEL_ENV: 'preview',
          NEXT_PUBLIC_APP_URL: `https://${PR46_BRANCH_HOST}`,
        },
      })
    ).toEqual({
      ok: true,
      origin: `https://${PR46_BRANCH_HOST}`,
    })

    expect(
      resolveOAuthOrigin({
        env: {
          VERCEL_ENV: 'preview',
          NEXT_PUBLIC_APP_URL: 'https://other-project.vercel.app',
        },
      })
    ).toEqual({
      ok: false,
      reason: 'invalid_configured_origin',
    })

    expect(
      resolveOAuthOrigin({
        env: {
          VERCEL_ENV: 'preview',
          NEXT_PUBLIC_APP_URL: '',
        },
      })
    ).toEqual({
      ok: false,
      reason: 'invalid_configured_origin',
    })

    expect(
      resolveOAuthOrigin({
        env: {
          VERCEL_ENV: 'preview',
        },
      })
    ).toEqual({
      ok: false,
      reason: 'missing_origin',
    })
  })

  test('fails closed on invalid, empty, or unrelated supplied VERCEL_URL / VERCEL_BRANCH_URL without falling back to NEXT_PUBLIC_APP_URL', () => {
    const validFallback = `https://${PR46_BRANCH_HOST}`

    // Both invalid / unrelated
    expect(
      resolveOAuthOrigin({
        env: {
          VERCEL_ENV: 'preview',
          VERCEL_URL: 'other-project.vercel.app',
          VERCEL_BRANCH_URL: 'other-branch-other-team.vercel.app',
          NEXT_PUBLIC_APP_URL: validFallback,
        },
      })
    ).toEqual({ ok: false, reason: 'invalid_configured_origin' })

    // Supplied VERCEL_URL malformed (includes scheme / path / port)
    for (const badUrl of [
      '',
      '   ',
      `https://${PR46_IMMUTABLE_HOST}`,
      `${PR46_IMMUTABLE_HOST}/api`,
      `${PR46_IMMUTABLE_HOST}:443`,
      'other-project.vercel.app',
    ]) {
      expect(
        resolveOAuthOrigin({
          env: {
            VERCEL_ENV: 'preview',
            VERCEL_URL: badUrl,
            NEXT_PUBLIC_APP_URL: validFallback,
          },
        })
      ).toEqual({ ok: false, reason: 'invalid_configured_origin' })
    }

    // Supplied VERCEL_BRANCH_URL malformed or unrelated
    for (const badBranch of [
      '',
      '   ',
      `https://${PR46_BRANCH_HOST}`,
      'atlas-alpha-vert.vercel.app',
      'evil-atlas-726e.vercel.app',
    ]) {
      expect(
        resolveOAuthOrigin({
          env: {
            VERCEL_ENV: 'preview',
            VERCEL_BRANCH_URL: badBranch,
            NEXT_PUBLIC_APP_URL: validFallback,
          },
        })
      ).toEqual({ ok: false, reason: 'invalid_configured_origin' })
    }

    // Mixed: valid VERCEL_BRANCH_URL + invalid VERCEL_URL -> fail closed
    expect(
      resolveOAuthOrigin({
        headers: makeHeaders({
          origin: `https://${PR46_BRANCH_HOST}`,
          host: PR46_BRANCH_HOST,
          'x-forwarded-proto': 'https',
        }),
        env: {
          VERCEL_ENV: 'preview',
          VERCEL_BRANCH_URL: PR46_BRANCH_HOST,
          VERCEL_URL: 'https://malformed.vercel.app',
          NEXT_PUBLIC_APP_URL: validFallback,
        },
      })
    ).toEqual({ ok: false, reason: 'invalid_configured_origin' })

    // Mixed: invalid VERCEL_BRANCH_URL + valid VERCEL_URL -> fail closed
    expect(
      resolveOAuthOrigin({
        headers: makeHeaders({
          origin: `https://${PR46_IMMUTABLE_HOST}`,
          host: PR46_IMMUTABLE_HOST,
          'x-forwarded-proto': 'https',
        }),
        env: {
          VERCEL_ENV: 'preview',
          VERCEL_BRANCH_URL: 'other-project-atlas-726e.vercel.app',
          VERCEL_URL: PR46_IMMUTABLE_HOST,
          NEXT_PUBLIC_APP_URL: validFallback,
        },
      })
    ).toEqual({ ok: false, reason: 'invalid_configured_origin' })

    // Mixed: valid VERCEL_BRANCH_URL + empty VERCEL_URL -> fail closed
    expect(
      resolveOAuthOrigin({
        env: {
          VERCEL_ENV: 'preview',
          VERCEL_BRANCH_URL: PR46_BRANCH_HOST,
          VERCEL_URL: '',
          NEXT_PUBLIC_APP_URL: validFallback,
        },
      })
    ).toEqual({ ok: false, reason: 'invalid_configured_origin' })
  })

  test('preserves Production canonical origin and configured fallback behavior', () => {
    const prodEnv: OAuthOriginEnv = {
      VERCEL_ENV: 'production',
      NEXT_PUBLIC_APP_URL: PROD_ORIGIN,
      VERCEL_PROJECT_PRODUCTION_URL: PROD_HOST,
      VERCEL_URL: 'atlas-n4m9zpwxj-atlas-726e.vercel.app',
    }

    expect(
      resolveOAuthOrigin({
        headers: makeHeaders({
          origin: PROD_ORIGIN,
          'x-forwarded-host': PROD_HOST,
          host: 'atlas-n4m9zpwxj-atlas-726e.vercel.app',
          'x-forwarded-proto': 'https',
        }),
        env: prodEnv,
      })
    ).toEqual({
      ok: true,
      origin: PROD_ORIGIN,
    })

    expect(
      resolveOAuthOrigin({
        env: {
          VERCEL_ENV: 'production',
          VERCEL_PROJECT_PRODUCTION_URL: PROD_HOST,
        },
      })
    ).toEqual({
      ok: true,
      origin: PROD_ORIGIN,
    })

    expect(
      resolveOAuthOrigin({
        headers: makeHeaders({
          origin: 'http://localhost:3000',
          host: 'localhost:3000',
        }),
        env: prodEnv,
      })
    ).toEqual({
      ok: false,
      reason: 'unsupported_protocol',
    })
  })

  test('preserves local development loopback origins and configured fallback', () => {
    expect(
      resolveOAuthOrigin({
        headers: makeHeaders({
          origin: 'http://localhost:3000',
          host: 'localhost:3000',
        }),
        env: {
          NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
        },
      })
    ).toEqual({
      ok: true,
      origin: 'http://localhost:3000',
    })

    expect(
      resolveOAuthOrigin({
        headers: makeHeaders({
          origin: 'http://127.0.0.1:3001',
          host: '127.0.0.1:3001',
        }),
        env: {},
      })
    ).toEqual({
      ok: true,
      origin: 'http://127.0.0.1:3001',
    })

    expect(
      resolveOAuthOrigin({
        env: {
          NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
        },
      })
    ).toEqual({
      ok: true,
      origin: 'http://localhost:3000',
    })

    expect(resolveOAuthOrigin({ env: {} })).toEqual({
      ok: false,
      reason: 'missing_origin',
    })
  })

  test('rejects malformed, conflicting, unsupported, and untrusted inputs explicitly', () => {
    // Malformed origin
    expect(
      resolveOAuthOrigin({
        headers: makeHeaders({ origin: 'not-a-url' }),
        env: previewEnv,
      })
    ).toEqual({ ok: false, reason: 'malformed_origin' })

    // Malformed x-forwarded-host (comma-separated / injected)
    expect(
      resolveOAuthOrigin({
        headers: makeHeaders({
          'x-forwarded-host': `${PR46_IMMUTABLE_HOST}, evil.com`,
        }),
        env: previewEnv,
      })
    ).toEqual({ ok: false, reason: 'malformed_host' })

    // Unsupported protocol
    expect(
      resolveOAuthOrigin({
        headers: makeHeaders({
          'x-forwarded-host': PR46_IMMUTABLE_HOST,
          'x-forwarded-proto': 'http',
        }),
        env: previewEnv,
      })
    ).toEqual({ ok: false, reason: 'unsupported_protocol' })

    // Conflicting Origin vs x-forwarded-host
    expect(
      resolveOAuthOrigin({
        headers: makeHeaders({
          origin: `https://${PR46_IMMUTABLE_HOST}`,
          'x-forwarded-host': PR46_BRANCH_HOST,
        }),
        env: previewEnv,
      })
    ).toEqual({ ok: false, reason: 'conflicting_origin_headers' })

    // Conflicting x-forwarded-host vs untrusted host
    expect(
      resolveOAuthOrigin({
        headers: makeHeaders({
          'x-forwarded-host': PR46_BRANCH_HOST,
          host: 'evil.com',
          'x-forwarded-proto': 'https',
        }),
        env: previewEnv,
      })
    ).toEqual({ ok: false, reason: 'conflicting_host_headers' })

    // Unrelated Vercel project
    expect(
      resolveOAuthOrigin({
        headers: makeHeaders({
          origin: 'https://other-project.vercel.app',
          host: 'other-project.vercel.app',
        }),
        env: previewEnv,
      })
    ).toEqual({ ok: false, reason: 'untrusted_origin' })

    // External origin in local dev
    expect(
      resolveOAuthOrigin({
        headers: makeHeaders({
          origin: 'https://evil.example.com',
          host: 'evil.example.com',
        }),
        env: { NEXT_PUBLIC_APP_URL: 'http://localhost:3000' },
      })
    ).toEqual({ ok: false, reason: 'untrusted_origin' })

    // Malformed configured fallback (path included)
    expect(
      resolveOAuthOrigin({
        env: {
          VERCEL_ENV: 'production',
          NEXT_PUBLIC_APP_URL: 'https://atlas-alpha-vert.vercel.app/login',
        },
      })
    ).toEqual({ ok: false, reason: 'invalid_configured_origin' })

    // Malformed configured fallback (credentials)
    expect(
      resolveOAuthOrigin({
        env: {
          NEXT_PUBLIC_APP_URL: 'https://user:pass@atlas-alpha-vert.vercel.app',
        },
      })
    ).toEqual({ ok: false, reason: 'invalid_configured_origin' })
  })
})

describe('sanitizeAuthRedirectPath', () => {
  test('preserves safe relative destinations with query strings and hashes', () => {
    expect(sanitizeAuthRedirectPath('/dashboard')).toBe('/dashboard')
    expect(sanitizeAuthRedirectPath('/logs')).toBe('/logs')
    expect(sanitizeAuthRedirectPath('/subjects/07aa2f25?view=planner#marks')).toBe(
      '/subjects/07aa2f25?view=planner#marks'
    )
  })

  test('rejects external, protocol-relative, backslash, and malformed destinations', () => {
    const unsafeValues = [
      null,
      undefined,
      '',
      '   ',
      'dashboard',
      'https://evil.com',
      'http://evil.com/dashboard',
      'https://atlas-alpha-vert.vercel.app/dashboard',
      '//evil.com',
      '//evil.com/dashboard',
      '/\\evil.com',
      'javascript:alert(1)',
      '/logs\r\nSet-Cookie: bad=1',
      ' /logs',
    ]

    for (const value of unsafeValues) {
      expect(sanitizeAuthRedirectPath(value)).toBe('/dashboard')
    }
  })
})

describe('signInWithGoogle server action', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.clearAllMocks()
    process.env = { ...originalEnv }
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  test('passes the active Preview immutable origin callback to signInWithOAuth despite stale NEXT_PUBLIC_APP_URL', async () => {
    process.env.VERCEL_ENV = 'preview'
    process.env.VERCEL_URL = PR46_IMMUTABLE_HOST
    process.env.VERCEL_BRANCH_URL = PR46_BRANCH_HOST
    process.env.NEXT_PUBLIC_APP_URL = STALE_M5_BRANCH_ORIGIN

    mockHeaders.mockResolvedValue(
      makeHeaders({
        origin: `https://${PR46_IMMUTABLE_HOST}`,
        host: PR46_IMMUTABLE_HOST,
        'x-forwarded-proto': 'https',
      })
    )
    mockSignInWithOAuth.mockResolvedValue({
      data: { url: 'https://eiyrzzcmljhrucazgxpm.supabase.co/auth/v1/authorize?provider=google' },
      error: null,
    })

    await expect(signInWithGoogle()).rejects.toThrow(
      'NEXT_REDIRECT:https://eiyrzzcmljhrucazgxpm.supabase.co/auth/v1/authorize?provider=google'
    )

    expect(mockSignInWithOAuth).toHaveBeenCalledTimes(1)
    expect(mockSignInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: {
        redirectTo: `https://${PR46_IMMUTABLE_HOST}/api/auth/callback`,
        queryParams: {
          access_type: 'offline',
          prompt: 'consent',
        },
      },
    })
  })

  test('passes the active Preview branch alias callback to signInWithOAuth', async () => {
    process.env.VERCEL_ENV = 'preview'
    process.env.VERCEL_URL = PR46_IMMUTABLE_HOST
    process.env.VERCEL_BRANCH_URL = PR46_BRANCH_HOST
    process.env.NEXT_PUBLIC_APP_URL = STALE_M5_BRANCH_ORIGIN

    mockHeaders.mockResolvedValue(
      makeHeaders({
        origin: `https://${PR46_BRANCH_HOST}`,
        'x-forwarded-host': PR46_BRANCH_HOST,
        host: PR46_IMMUTABLE_HOST,
        'x-forwarded-proto': 'https',
      })
    )
    mockSignInWithOAuth.mockResolvedValue({
      data: { url: 'https://eiyrzzcmljhrucazgxpm.supabase.co/auth/v1/authorize?provider=google' },
      error: null,
    })

    await expect(signInWithGoogle()).rejects.toThrow('NEXT_REDIRECT:')
    expect(mockSignInWithOAuth).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          redirectTo: `https://${PR46_BRANCH_HOST}/api/auth/callback`,
        }),
      })
    )
  })

  test('fails closed and does not call signInWithOAuth when supplied Vercel Preview env is invalid', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    process.env.VERCEL_ENV = 'preview'
    process.env.VERCEL_BRANCH_URL = PR46_BRANCH_HOST
    process.env.VERCEL_URL = 'other-project.vercel.app'
    process.env.NEXT_PUBLIC_APP_URL = `https://${PR46_BRANCH_HOST}`

    mockHeaders.mockResolvedValue(
      makeHeaders({
        origin: `https://${PR46_BRANCH_HOST}`,
        host: PR46_BRANCH_HOST,
        'x-forwarded-proto': 'https',
      })
    )

    await expect(signInWithGoogle()).rejects.toThrow('NEXT_REDIRECT:/login?error=oauth_failed')
    expect(mockSignInWithOAuth).not.toHaveBeenCalled()
    errorSpy.mockRestore()
  })

  test('fails closed and does not call signInWithOAuth when origin is untrusted', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    process.env.VERCEL_ENV = 'preview'
    process.env.VERCEL_URL = PR46_IMMUTABLE_HOST
    process.env.VERCEL_BRANCH_URL = PR46_BRANCH_HOST

    mockHeaders.mockResolvedValue(
      makeHeaders({
        origin: 'https://evil-project.vercel.app',
        host: 'evil-project.vercel.app',
      })
    )

    await expect(signInWithGoogle()).rejects.toThrow('NEXT_REDIRECT:/login?error=oauth_failed')
    expect(mockSignInWithOAuth).not.toHaveBeenCalled()
    errorSpy.mockRestore()
  })

  test('redirects to /login?error=oauth_failed when Supabase signInWithOAuth returns an error', async () => {
    process.env.VERCEL_ENV = 'production'
    process.env.NEXT_PUBLIC_APP_URL = PROD_ORIGIN
    mockHeaders.mockResolvedValue(
      makeHeaders({
        origin: PROD_ORIGIN,
        host: PROD_HOST,
        'x-forwarded-proto': 'https',
      })
    )
    mockSignInWithOAuth.mockResolvedValue({
      data: { url: null },
      error: { message: 'provider error' },
    })

    await expect(signInWithGoogle()).rejects.toThrow('NEXT_REDIRECT:/login?error=oauth_failed')
    expect(mockSignInWithOAuth).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          redirectTo: `${PROD_ORIGIN}/api/auth/callback`,
        }),
      })
    )
  })
})

describe('GET /api/auth/callback', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('redirects to /login?error=no_code when code is missing', async () => {
    const response = await authCallbackGet(
      new Request(`https://${PR46_BRANCH_HOST}/api/auth/callback`)
    )
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe(`https://${PR46_BRANCH_HOST}/login?error=no_code`)
    expect(mockExchangeCodeForSession).not.toHaveBeenCalled()
  })

  test('redirects to /login?error=auth_failed when session exchange fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockExchangeCodeForSession.mockResolvedValue({ error: { message: 'invalid code' } })

    const response = await authCallbackGet(
      new Request(`https://${PR46_BRANCH_HOST}/api/auth/callback?code=bad-code`)
    )
    expect(response.headers.get('location')).toBe(
      `https://${PR46_BRANCH_HOST}/login?error=auth_failed`
    )
    errorSpy.mockRestore()
  })

  test('redirects to /login?error=no_user when getUser returns null', async () => {
    mockExchangeCodeForSession.mockResolvedValue({ error: null })
    mockGetUser.mockResolvedValue({ data: { user: null } })

    const response = await authCallbackGet(
      new Request(`https://${PR46_BRANCH_HOST}/api/auth/callback?code=valid-code`)
    )
    expect(response.headers.get('location')).toBe(
      `https://${PR46_BRANCH_HOST}/login?error=no_user`
    )
  })

  test('redirects incomplete onboarding to /onboarding even when next is provided', async () => {
    mockExchangeCodeForSession.mockResolvedValue({ error: null })
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } })
    mockProfileSingle.mockResolvedValue({ data: { onboarding_completed: false } })

    const response = await authCallbackGet(
      new Request(`https://${PR46_BRANCH_HOST}/api/auth/callback?code=valid-code&next=%2Flogs`)
    )
    expect(response.headers.get('location')).toBe(`https://${PR46_BRANCH_HOST}/onboarding`)
  })

  test('preserves safe relative next destination on the callback origin after onboarding', async () => {
    mockExchangeCodeForSession.mockResolvedValue({ error: null })
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } })
    mockProfileSingle.mockResolvedValue({ data: { onboarding_completed: true } })

    const response = await authCallbackGet(
      new Request(
        `https://${PR46_IMMUTABLE_HOST}/api/auth/callback?code=valid-code&next=%2Flogs%3Fsubject%3D9709`
      )
    )
    expect(response.headers.get('location')).toBe(
      `https://${PR46_IMMUTABLE_HOST}/logs?subject=9709`
    )
  })

  test('blocks external and protocol-relative next destinations and falls back to /dashboard', async () => {
    mockExchangeCodeForSession.mockResolvedValue({ error: null })
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } })
    mockProfileSingle.mockResolvedValue({ data: { onboarding_completed: true } })

    for (const unsafeNext of [
      '//evil.com/phish',
      'https://evil.com/phish',
      '/\\evil.com',
      'javascript:alert(1)',
    ]) {
      const url = new URL(`https://${PR46_BRANCH_HOST}/api/auth/callback`)
      url.searchParams.set('code', 'valid-code')
      url.searchParams.set('next', unsafeNext)

      const response = await authCallbackGet(new Request(url.toString()))
      expect(response.headers.get('location')).toBe(`https://${PR46_BRANCH_HOST}/dashboard`)
    }
  })
})
