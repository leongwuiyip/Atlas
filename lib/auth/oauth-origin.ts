/**
 * Trusted OAuth origin resolution and post-login redirect sanitization.
 *
 * Security model:
 * - Request headers (`origin`, `x-forwarded-host`, `host`, `x-forwarded-proto`)
 *   are treated as untrusted inputs and are NEVER blindly reflected.
 * - On Vercel Preview (`VERCEL_ENV === 'preview'`), only the current deployment's
 *   trusted Atlas Preview origins (`VERCEL_URL`, `VERCEL_BRANCH_URL`) matching
 *   this Atlas project's narrowly scoped `atlas-*-atlas-726e.vercel.app` pattern
 *   are accepted. A stale shared `NEXT_PUBLIC_APP_URL` cannot override them.
 *   Absent (`undefined`) deployment-origin variables are distinguished from
 *   present-but-invalid values (including empty strings, malformed hosts, or
 *   unrelated hosts): if either `VERCEL_BRANCH_URL` or `VERCEL_URL` is present
 *   and invalid (including mixed valid + invalid pairs), resolution fails closed
 *   with `invalid_configured_origin` rather than silently falling back. The
 *   validated `NEXT_PUBLIC_APP_URL` fallback is permitted ONLY when both
 *   `VERCEL_BRANCH_URL` and `VERCEL_URL` are strictly `undefined`.
 * - On Vercel Production (`VERCEL_ENV === 'production'`), only validated
 *   configured Production origins (`NEXT_PUBLIC_APP_URL`,
 *   `VERCEL_PROJECT_PRODUCTION_URL`) are accepted over HTTPS.
 * - In local development (non-Vercel), loopback origins (`localhost`,
 *   `127.0.0.1`, `[::1]`) and a validated `NEXT_PUBLIC_APP_URL` are supported.
 * - Missing, malformed, conflicting, or untrusted inputs fail closed.
 */

export type OAuthOriginErrorReason =
  | 'missing_origin'
  | 'malformed_origin'
  | 'malformed_host'
  | 'unsupported_protocol'
  | 'conflicting_origin_headers'
  | 'conflicting_host_headers'
  | 'invalid_configured_origin'
  | 'untrusted_origin'

export type ResolveOAuthOriginResult =
  | { ok: true; origin: string }
  | { ok: false; reason: OAuthOriginErrorReason }

export interface HeaderReader {
  get(name: string): string | null
}

export interface OAuthOriginEnv {
  VERCEL_ENV?: string
  VERCEL_URL?: string
  VERCEL_BRANCH_URL?: string
  VERCEL_PROJECT_PRODUCTION_URL?: string
  NEXT_PUBLIC_APP_URL?: string
  NODE_ENV?: string
}

/**
 * Narrowly scoped hostname pattern for this Atlas project's Vercel Preview
 * deployments (project `atlas`, team `atlas-726e`):
 * - Immutable deployment URL: `atlas-<hash>-atlas-726e.vercel.app`
 * - Branch alias URL: `atlas-git-<branch-slug>-atlas-726e.vercel.app`
 */
const ATLAS_PREVIEW_HOST_PATTERN =
  /^atlas-(?:[a-z0-9]+|git-[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)-atlas-726e\.vercel\.app$/

const VALID_HOSTNAME_WITH_OPTIONAL_PORT_PATTERN =
  /^(?:\[[0-9a-fA-F:]+\]|[a-zA-Z0-9.-]+)(?::\d{1,5})?$/

function isLoopbackHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase()
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '[::1]' || lower === '::1'
}

export function isAllowedAtlasPreviewHostname(hostname: string): boolean {
  return ATLAS_PREVIEW_HOST_PATTERN.test(hostname.toLowerCase())
}

function parseStrictOriginUrl(raw: string): URL | null {
  const trimmed = raw.trim()
  if (!trimmed || trimmed !== raw || /\s/.test(trimmed)) {
    return null
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null
  }
  if (parsed.username || parsed.password) {
    return null
  }
  if (parsed.pathname !== '/' || parsed.search || parsed.hash) {
    return null
  }
  // Reject trailing slash discrepancy only if caller passed extra path segments;
  // `new URL('https://example.com')` always normalizes pathname to '/'.
  if (trimmed.endsWith('/')) {
    return null
  }
  return parsed
}

function parseStrictHostHeader(raw: string): { host: string; hostname: string; port: string } | null {
  const trimmed = raw.trim()
  if (!trimmed || trimmed !== raw || /[\s,/\\@?#]/.test(trimmed)) {
    return null
  }
  if (!VALID_HOSTNAME_WITH_OPTIONAL_PORT_PATTERN.test(trimmed)) {
    return null
  }
  try {
    const parsed = new URL(`https://${trimmed}`)
    if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
      return null
    }
    return {
      host: parsed.host.toLowerCase(),
      hostname: parsed.hostname.toLowerCase(),
      port: parsed.port,
    }
  } catch {
    return null
  }
}

function parseVercelHostEnv(rawHost: string | undefined): string | null {
  if (!rawHost) return null
  const trimmed = rawHost.trim()
  if (!trimmed) return null
  // Vercel system env vars are bare hostnames (no scheme/path/port).
  if (trimmed.includes('://') || /[\s,/\\@?#:]/u.test(trimmed)) {
    return null
  }
  const parsed = parseStrictHostHeader(trimmed)
  if (!parsed || parsed.port) {
    return null
  }
  return parsed.hostname
}

function parseConfiguredOrigin(
  rawUrl: string | undefined,
  options: { allowHttpLoopback: boolean; requireAtlasPreview?: boolean }
): { ok: true; origin: string } | { ok: false; missing: boolean } {
  if (rawUrl === undefined || rawUrl.trim() === '') {
    return { ok: false, missing: true }
  }
  const parsed = parseStrictOriginUrl(rawUrl)
  if (!parsed) {
    return { ok: false, missing: false }
  }
  const hostname = parsed.hostname.toLowerCase()
  const loopback = isLoopbackHostname(hostname)

  if (parsed.protocol === 'http:') {
    if (!options.allowHttpLoopback || !loopback) {
      return { ok: false, missing: false }
    }
  } else if (parsed.protocol !== 'https:') {
    return { ok: false, missing: false }
  }

  if (options.requireAtlasPreview) {
    if (parsed.protocol !== 'https:' || parsed.port || !isAllowedAtlasPreviewHostname(hostname)) {
      return { ok: false, missing: false }
    }
  } else if (!options.allowHttpLoopback && loopback) {
    return { ok: false, missing: false }
  }

  return { ok: true, origin: parsed.origin.toLowerCase() }
}

interface ParsedRequestOrigin {
  ok: true
  origin: string | null
  rawHost: string | null
  forwardedHost: string | null
}

function parseRequestHeaders(
  headers: HeaderReader | undefined,
  options: { allowHttp: boolean }
): ParsedRequestOrigin | { ok: false; reason: OAuthOriginErrorReason } {
  if (!headers) {
    return { ok: true, origin: null, rawHost: null, forwardedHost: null }
  }

  const originHeader = headers.get('origin')
  const forwardedHostHeader = headers.get('x-forwarded-host')
  const hostHeader = headers.get('host')
  const forwardedProtoHeader = headers.get('x-forwarded-proto')

  let parsedOrigin: URL | null = null
  if (originHeader !== null && originHeader !== '') {
    parsedOrigin = parseStrictOriginUrl(originHeader)
    if (!parsedOrigin) {
      return { ok: false, reason: 'malformed_origin' }
    }
    if (parsedOrigin.protocol === 'http:' && !options.allowHttp) {
      return { ok: false, reason: 'unsupported_protocol' }
    }
  }

  let parsedForwardedHost: ReturnType<typeof parseStrictHostHeader> = null
  if (forwardedHostHeader !== null && forwardedHostHeader !== '') {
    parsedForwardedHost = parseStrictHostHeader(forwardedHostHeader)
    if (!parsedForwardedHost) {
      return { ok: false, reason: 'malformed_host' }
    }
  }

  let parsedHost: ReturnType<typeof parseStrictHostHeader> = null
  if (hostHeader !== null && hostHeader !== '') {
    parsedHost = parseStrictHostHeader(hostHeader)
    if (!parsedHost) {
      return { ok: false, reason: 'malformed_host' }
    }
  }

  let proto: 'https' | 'http' | null = null
  if (forwardedProtoHeader !== null && forwardedProtoHeader !== '') {
    const normalizedProto = forwardedProtoHeader.trim().toLowerCase()
    if (normalizedProto !== 'https' && normalizedProto !== 'http') {
      return { ok: false, reason: 'unsupported_protocol' }
    }
    if (normalizedProto === 'http' && !options.allowHttp) {
      return { ok: false, reason: 'unsupported_protocol' }
    }
    proto = normalizedProto
  }

  const effectiveHost = parsedForwardedHost ?? parsedHost
  if (parsedOrigin && effectiveHost) {
    if (parsedOrigin.host.toLowerCase() !== effectiveHost.host) {
      return { ok: false, reason: 'conflicting_origin_headers' }
    }
    if (proto && parsedOrigin.protocol !== `${proto}:`) {
      return { ok: false, reason: 'conflicting_origin_headers' }
    }
  }

  if (parsedOrigin) {
    return {
      ok: true,
      origin: parsedOrigin.origin.toLowerCase(),
      rawHost: parsedHost?.host ?? null,
      forwardedHost: parsedForwardedHost?.host ?? null,
    }
  }

  if (effectiveHost) {
    const resolvedProto =
      proto ?? (options.allowHttp && isLoopbackHostname(effectiveHost.hostname) ? 'http' : 'https')
    if (resolvedProto === 'http' && !options.allowHttp) {
      return { ok: false, reason: 'unsupported_protocol' }
    }
    return {
      ok: true,
      origin: `${resolvedProto}://${effectiveHost.host}`,
      rawHost: parsedHost?.host ?? null,
      forwardedHost: parsedForwardedHost?.host ?? null,
    }
  }

  return { ok: true, origin: null, rawHost: null, forwardedHost: null }
}

export function resolveOAuthOrigin(params: {
  headers?: HeaderReader
  env?: OAuthOriginEnv
}): ResolveOAuthOriginResult {
  const env = params.env ?? process.env
  const vercelEnv = env.VERCEL_ENV?.trim().toLowerCase()

  if (vercelEnv === 'preview') {
    return resolvePreviewOrigin(params.headers, env)
  }

  if (vercelEnv === 'production') {
    return resolveProductionOrigin(params.headers, env)
  }

  return resolveLocalOrigin(params.headers, env)
}

type PreviewDeploymentEnvState =
  | { status: 'absent' }
  | { status: 'valid'; origin: string }
  | { status: 'invalid' }

function parsePreviewDeploymentOrigin(rawHost: string | undefined): PreviewDeploymentEnvState {
  if (rawHost === undefined) {
    return { status: 'absent' }
  }
  const host = parseVercelHostEnv(rawHost)
  if (!host || !isAllowedAtlasPreviewHostname(host)) {
    return { status: 'invalid' }
  }
  return { status: 'valid', origin: `https://${host}` }
}

function resolvePreviewOrigin(
  headers: HeaderReader | undefined,
  env: OAuthOriginEnv
): ResolveOAuthOriginResult {
  const branchState = parsePreviewDeploymentOrigin(env.VERCEL_BRANCH_URL)
  const deploymentState = parsePreviewDeploymentOrigin(env.VERCEL_URL)

  // Fail closed if either supplied deployment-origin variable is present and
  // malformed or untrusted (including mixed valid + invalid pairs). Never
  // silently ignore invalid deployment metadata or fall back to a stale branch.
  if (branchState.status === 'invalid' || deploymentState.status === 'invalid') {
    return { ok: false, reason: 'invalid_configured_origin' }
  }

  const trustedOrigins: string[] = []
  if (branchState.status === 'valid') {
    trustedOrigins.push(branchState.origin)
  }
  if (deploymentState.status === 'valid' && !trustedOrigins.includes(deploymentState.origin)) {
    trustedOrigins.push(deploymentState.origin)
  }

  // Permit the validated NEXT_PUBLIC_APP_URL fallback ONLY when both
  // VERCEL_BRANCH_URL and VERCEL_URL are genuinely absent (undefined).
  // A present-but-empty NEXT_PUBLIC_APP_URL is treated as invalid config.
  if (branchState.status === 'absent' && deploymentState.status === 'absent') {
    if (env.NEXT_PUBLIC_APP_URL === undefined) {
      return { ok: false, reason: 'missing_origin' }
    }
    const configured = parseConfiguredOrigin(env.NEXT_PUBLIC_APP_URL, {
      allowHttpLoopback: false,
      requireAtlasPreview: true,
    })
    if (!configured.ok) {
      return { ok: false, reason: 'invalid_configured_origin' }
    }
    trustedOrigins.push(configured.origin)
  }

  const parsedHeaders = parseRequestHeaders(headers, { allowHttp: false })
  if (!parsedHeaders.ok) {
    return parsedHeaders
  }

  // If both x-forwarded-host and host were sent and differ, only allow when the
  // underlying host is also one of this deployment's trusted hosts.
  if (
    parsedHeaders.forwardedHost &&
    parsedHeaders.rawHost &&
    parsedHeaders.forwardedHost !== parsedHeaders.rawHost &&
    !trustedOrigins.includes(`https://${parsedHeaders.rawHost}`)
  ) {
    return { ok: false, reason: 'conflicting_host_headers' }
  }

  if (parsedHeaders.origin) {
    if (!trustedOrigins.includes(parsedHeaders.origin)) {
      return { ok: false, reason: 'untrusted_origin' }
    }
    return { ok: true, origin: parsedHeaders.origin }
  }

  // No request origin/host headers: fall back to the active deployment's
  // primary trusted Preview origin (branch alias preferred over immutable URL).
  return { ok: true, origin: trustedOrigins[0] }
}

function resolveProductionOrigin(
  headers: HeaderReader | undefined,
  env: OAuthOriginEnv
): ResolveOAuthOriginResult {
  const trustedOrigins: string[] = []

  const configured = parseConfiguredOrigin(env.NEXT_PUBLIC_APP_URL, {
    allowHttpLoopback: false,
  })
  if (configured.ok) {
    trustedOrigins.push(configured.origin)
  } else if (!configured.missing) {
    return { ok: false, reason: 'invalid_configured_origin' }
  }

  const prodHost = parseVercelHostEnv(env.VERCEL_PROJECT_PRODUCTION_URL)
  if (prodHost && !isLoopbackHostname(prodHost)) {
    const prodOrigin = `https://${prodHost}`
    if (!trustedOrigins.includes(prodOrigin)) {
      trustedOrigins.push(prodOrigin)
    }
  }

  if (trustedOrigins.length === 0) {
    return { ok: false, reason: 'missing_origin' }
  }

  const parsedHeaders = parseRequestHeaders(headers, { allowHttp: false })
  if (!parsedHeaders.ok) {
    return parsedHeaders
  }

  const deploymentHost = parseVercelHostEnv(env.VERCEL_URL)
  const allowedInternalHosts = new Set(
    trustedOrigins.map((o) => new URL(o).host.toLowerCase())
  )
  if (deploymentHost) {
    allowedInternalHosts.add(deploymentHost)
  }

  if (
    parsedHeaders.forwardedHost &&
    parsedHeaders.rawHost &&
    parsedHeaders.forwardedHost !== parsedHeaders.rawHost &&
    !allowedInternalHosts.has(parsedHeaders.rawHost)
  ) {
    return { ok: false, reason: 'conflicting_host_headers' }
  }

  if (parsedHeaders.origin) {
    if (!trustedOrigins.includes(parsedHeaders.origin)) {
      return { ok: false, reason: 'untrusted_origin' }
    }
    return { ok: true, origin: parsedHeaders.origin }
  }

  return { ok: true, origin: trustedOrigins[0] }
}

function resolveLocalOrigin(
  headers: HeaderReader | undefined,
  env: OAuthOriginEnv
): ResolveOAuthOriginResult {
  const configured = parseConfiguredOrigin(env.NEXT_PUBLIC_APP_URL, {
    allowHttpLoopback: true,
  })
  if (!configured.ok && !configured.missing) {
    return { ok: false, reason: 'invalid_configured_origin' }
  }

  const parsedHeaders = parseRequestHeaders(headers, { allowHttp: true })
  if (!parsedHeaders.ok) {
    return parsedHeaders
  }

  if (
    parsedHeaders.forwardedHost &&
    parsedHeaders.rawHost &&
    parsedHeaders.forwardedHost !== parsedHeaders.rawHost
  ) {
    return { ok: false, reason: 'conflicting_host_headers' }
  }

  if (parsedHeaders.origin) {
    const parsed = new URL(parsedHeaders.origin)
    const loopback = isLoopbackHostname(parsed.hostname)
    const matchesConfigured = configured.ok && parsedHeaders.origin === configured.origin
    if (!loopback && !matchesConfigured) {
      return { ok: false, reason: 'untrusted_origin' }
    }
    if (!loopback && parsed.protocol !== 'https:') {
      return { ok: false, reason: 'unsupported_protocol' }
    }
    return { ok: true, origin: parsedHeaders.origin }
  }

  if (configured.ok) {
    return { ok: true, origin: configured.origin }
  }

  return { ok: false, reason: 'missing_origin' }
}

/**
 * Sanitizes an untrusted post-login `next` redirect parameter.
 * Only allows same-origin relative paths starting with a single `/`.
 * Rejects protocol-relative URLs (`//...`), backslashes (`/\...`),
 * absolute URLs (`https://...`), control characters, and non-path values.
 */
export function sanitizeAuthRedirectPath(
  nextParam: string | null | undefined,
  fallback = '/dashboard'
): string {
  if (!nextParam) {
    return fallback
  }
  if (
    nextParam !== nextParam.trim() ||
    /[\u0000-\u001f\u007f\\]/.test(nextParam) ||
    !nextParam.startsWith('/') ||
    nextParam.startsWith('//')
  ) {
    return fallback
  }

  try {
    const dummyBase = 'https://atlas.invalid'
    const parsed = new URL(nextParam, dummyBase)
    if (parsed.origin !== dummyBase) {
      return fallback
    }
    if (!parsed.pathname.startsWith('/') || parsed.pathname.startsWith('//')) {
      return fallback
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`
  } catch {
    return fallback
  }
}
