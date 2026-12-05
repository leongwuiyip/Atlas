'use client'

import React, { useEffect, useRef, useState, useTransition } from 'react'
import type {
  PlannerResult,
  SafetyMarginOption,
} from '@/lib/planner'
import { getTargetGradePlan } from '@/lib/actions/target-planner'
import { getSafeLocalStorage } from '@/lib/storage'
import TargetGradePlannerSummary from './target-grade-planner-summary'
import TargetGradePlannerPaperCard from './target-grade-planner-paper-card'
import TargetGradePlannerEmptyState from './target-grade-planner-empty-states'

interface Props {
  readonly subjectId: string
  readonly subjectColor: string
  readonly accountScope?: string
  readonly initialResult: PlannerResult
}

function getVariantStorageKey(subjectId: string, accountScope?: string): string {
  return `atlas_planner_variants_v1:${accountScope ?? 'default'}:${subjectId}`
}

function getCfStorageKey(subjectId: string, accountScope?: string): string {
  return `atlas_planner_cf_v1:${accountScope ?? 'default'}:${subjectId}`
}

function readPersistedCfToken(storageKey: string): string | null {
  const storage = getSafeLocalStorage()
  if (!storage) return null
  try {
    const raw = storage.getItem(storageKey)
    if (!raw) return null
    const trimmed = raw.trim()
    return trimmed.length > 0 ? trimmed : null
  } catch {
    return null
  }
}

function writePersistedCfToken(storageKey: string, token: string | null): void {
  const storage = getSafeLocalStorage()
  if (!storage) return
  try {
    if (!token || token.trim().length === 0) {
      storage.removeItem(storageKey)
    } else {
      storage.setItem(storageKey, token.trim())
    }
  } catch {
    // Ignore storage write failures
  }
}

function readPersistedVariants(storageKey: string): Record<string, string> {
  const storage = getSafeLocalStorage()
  if (!storage) return {}

  try {
    const raw = storage.getItem(storageKey)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed) ||
      (parsed as { version?: unknown }).version !== 1
    ) {
      storage.removeItem(storageKey)
      return {}
    }

    const rawVariants = (parsed as { variants?: unknown }).variants
    if (!rawVariants || typeof rawVariants !== 'object' || Array.isArray(rawVariants)) {
      storage.removeItem(storageKey)
      return {}
    }

    const clean: Record<string, string> = {}
    for (const [paperId, variant] of Object.entries(rawVariants)) {
      if (
        typeof paperId === 'string' &&
        paperId.trim().length > 0 &&
        typeof variant === 'string' &&
        variant.trim().length > 0
      ) {
        clean[paperId] = variant
      }
    }
    return clean
  } catch {
    try {
      storage.removeItem(storageKey)
    } catch {
      // Ignore storage cleanup failures
    }
    return {}
  }
}

function writePersistedVariants(storageKey: string, variants: Record<string, string>): void {
  const storage = getSafeLocalStorage()
  if (!storage) return

  const clean: Record<string, string> = {}
  for (const [paperId, variant] of Object.entries(variants)) {
    if (paperId.trim().length > 0 && typeof variant === 'string' && variant.trim().length > 0) {
      clean[paperId] = variant
    }
  }

  try {
    if (Object.keys(clean).length === 0) {
      storage.removeItem(storageKey)
    } else {
      storage.setItem(storageKey, JSON.stringify({ version: 1, variants: clean }))
    }
  } catch {
    // Ignore storage write failures (e.g. private mode or quota exceeded)
  }
}

function clearPersistedVariants(storageKey: string): void {
  const storage = getSafeLocalStorage()
  if (!storage) return
  try {
    storage.removeItem(storageKey)
  } catch {
    // Ignore storage removal failures
  }
}

function pruneVariantsForResult(
  variants: Record<string, string>,
  res: PlannerResult
): Record<string, string> {
  if (
    res.status !== 'available' &&
    res.status !== 'missing-weighting' &&
    res.status !== 'impossible-target'
  ) {
    return variants
  }

  const allowedByPaper = new Map<string, Set<string>>()
  for (const paperPlan of res.paperPlans) {
    allowedByPaper.set(
      paperPlan.subjectPaperId,
      new Set(paperPlan.availableVariants.map((option) => option.variantCode))
    )
  }

  const pruned: Record<string, string> = {}
  for (const [paperId, variant] of Object.entries(variants)) {
    const allowed = allowedByPaper.get(paperId)
    if (!allowed) continue
    if (variant === 'unknown' || allowed.has(variant)) {
      pruned[paperId] = variant
    }
  }
  return pruned
}

function variantsEqual(a: Record<string, string>, b: Record<string, string>): boolean {
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  if (keysA.length !== keysB.length) return false
  return keysA.every((key) => a[key] === b[key])
}

function needsRecomputeForVariants(
  variants: Record<string, string>,
  res: PlannerResult
): boolean {
  if (Object.keys(variants).length === 0) return false
  if (
    res.status === 'available' ||
    res.status === 'missing-weighting' ||
    res.status === 'impossible-target'
  ) {
    return res.paperPlans.some((paperPlan) => {
      const chosen = variants[paperPlan.subjectPaperId]
      return Boolean(chosen) && chosen !== (paperPlan.targetVariantChoice ?? 'unknown')
    })
  }
  if (res.status === 'threshold-unavailable') {
    return Object.values(variants).some((v) => Boolean(v) && v !== 'unknown')
  }
  return false
}

function extractCfTokenFromResult(res: PlannerResult): string | null {
  if (
    res.status === 'available' ||
    res.status === 'missing-weighting' ||
    res.status === 'impossible-target'
  ) {
    return res.summary.selectedCarryForwardOption?.rawCarryForwardToken ?? null
  }
  if (res.status === 'carry-forward-selection-required') {
    return res.selectedCarryForwardToken
  }
  return null
}

function isCfTokenCompatibleWithResult(res: PlannerResult, token: string | null): boolean {
  if (!token) return false
  if (
    res.status === 'available' ||
    res.status === 'missing-weighting' ||
    res.status === 'impossible-target'
  ) {
    return (
      res.summary.availableCarryForwardOptions?.some(
        (opt) => opt.rawCarryForwardToken === token
      ) ?? false
    )
  }
  if (res.status === 'carry-forward-selection-required') {
    return res.options.some((opt) => opt.rawCarryForwardToken === token)
  }
  return false
}

function hasSummary(
  res: PlannerResult
): res is Extract<PlannerResult, { summary: unknown }> {
  return (
    res.status === 'available' ||
    res.status === 'missing-weighting' ||
    res.status === 'impossible-target'
  )
}

function isResponseCompatibleWithGeneration(
  updated: PlannerResult,
  generationInitial: PlannerResult
): boolean {
  if (!hasSummary(updated) || !hasSummary(generationInitial)) {
    return true
  }

  return (
    updated.summary.subjectId === generationInitial.summary.subjectId &&
    updated.summary.studyRoute === generationInitial.summary.studyRoute &&
    updated.summary.currentStage === generationInitial.summary.currentStage &&
    updated.summary.targetGrade === generationInitial.summary.targetGrade
  )
}

export default function TargetGradePlanner({
  subjectId,
  subjectColor,
  accountScope,
  initialResult,
}: Props) {
  const storageKey = getVariantStorageKey(subjectId, accountScope)
  const cfStorageKey = getCfStorageKey(subjectId, accountScope)
  const [result, setResult] = useState<PlannerResult>(initialResult)
  const [prevInitialResult, setPrevInitialResult] = useState<PlannerResult>(initialResult)
  const [prevSubjectId, setPrevSubjectId] = useState<string>(subjectId)
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({})
  const [selectedCarryForwardToken, setSelectedCarryForwardToken] = useState<string | null>(() => {
    const fromInitial = extractCfTokenFromResult(initialResult)
    if (fromInitial) return fromInitial
    if (initialResult.status === 'carry-forward-selection-required') {
      const storedCf = readPersistedCfToken(cfStorageKey)
      return isCfTokenCompatibleWithResult(initialResult, storedCf) ? storedCf : null
    }
    return null
  })
  const [safetyMargin, setSafetyMargin] = useState<SafetyMarginOption>({ type: 'none' })
  const [isPending, startTransition] = useTransition()
  const generationRef = useRef(0)
  const requestIdRef = useRef(0)

  // Synchronize planner state when parent passes a new initialResult or subjectId
  if (prevInitialResult !== initialResult || prevSubjectId !== subjectId) {
    const subjectChanged = prevSubjectId !== subjectId
    setPrevSubjectId(subjectId)
    setPrevInitialResult(initialResult)
    setResult(initialResult)
    setSafetyMargin({ type: 'none' })
    if (subjectChanged) {
      setSelectedVariants({})
      setSelectedCarryForwardToken(extractCfTokenFromResult(initialResult))
    } else {
      setSelectedVariants((current) => pruneVariantsForResult(current, initialResult))
      const fromInitialCf = extractCfTokenFromResult(initialResult)
      if (fromInitialCf) {
        setSelectedCarryForwardToken(fromInitialCf)
      } else if (!isCfTokenCompatibleWithResult(initialResult, selectedCarryForwardToken)) {
        setSelectedCarryForwardToken(null)
      }
    }
  }

  useEffect(() => {
    const gen = ++generationRef.current
    const baseReqId = ++requestIdRef.current
    const expectedInitial = initialResult
    const stored = readPersistedVariants(storageKey)
    const pruned = pruneVariantsForResult(stored, initialResult)

    if (!variantsEqual(stored, pruned)) {
      writePersistedVariants(storageKey, pruned)
    }

    const fromInitialCf = extractCfTokenFromResult(initialResult)
    const storedCf = readPersistedCfToken(cfStorageKey)
    const validStoredCf =
      !fromInitialCf &&
      initialResult.status === 'carry-forward-selection-required' &&
      storedCf &&
      isCfTokenCompatibleWithResult(initialResult, storedCf)
        ? storedCf
        : null

    if (fromInitialCf) {
      if (storedCf !== fromInitialCf) {
        writePersistedCfToken(cfStorageKey, fromInitialCf)
      }
    } else if (storedCf && !validStoredCf) {
      writePersistedCfToken(cfStorageKey, null)
    }

    const cf = fromInitialCf ?? validStoredCf
    const shouldRecomputeForVariants = needsRecomputeForVariants(pruned, initialResult)
    const shouldRecomputeForCf = Boolean(
      validStoredCf &&
        initialResult.status === 'carry-forward-selection-required' &&
        !fromInitialCf
    )
    const shouldRecompute = shouldRecomputeForVariants || shouldRecomputeForCf

    if (!shouldRecompute && Object.keys(pruned).length === 0 && !validStoredCf) {
      return
    }

    const reqId = ++requestIdRef.current
    if (reqId <= baseReqId) return

    startTransition(async () => {
      if (gen !== generationRef.current) return
      setSelectedVariants(pruned)
      if (cf) setSelectedCarryForwardToken(cf)
      if (!shouldRecompute) return

      const updated = await getTargetGradePlan(subjectId, {
        selectedVariants: pruned,
        safetyMargin: { type: 'none' },
        ...(cf ? { selectedCarryForwardToken: cf } : {}),
      })
      if (
        gen === generationRef.current &&
        reqId === requestIdRef.current &&
        isResponseCompatibleWithGeneration(updated, expectedInitial)
      ) {
        const finalPruned = pruneVariantsForResult(pruned, updated)
        if (!variantsEqual(pruned, finalPruned)) {
          writePersistedVariants(storageKey, finalPruned)
          setSelectedVariants(finalPruned)
        }
        setResult(updated)
      }
    })
  }, [storageKey, cfStorageKey, subjectId, initialResult])

  const buildPlanOptions = (
    overrides: {
      variants?: Record<string, string>
      margin?: SafetyMarginOption
      cfToken?: string | null
    } = {}
  ) => {
    const cf = overrides.cfToken !== undefined ? overrides.cfToken : selectedCarryForwardToken
    return {
      selectedVariants: overrides.variants ?? selectedVariants,
      safetyMargin: overrides.margin ?? safetyMargin,
      ...(cf ? { selectedCarryForwardToken: cf } : {}),
    }
  }

  // Handler for carry-forward sitting selection (race-condition protected)
  const handleSelectCarryForwardToken = (token: string) => {
    setSelectedCarryForwardToken(token)
    writePersistedCfToken(cfStorageKey, token)
    const gen = generationRef.current
    const reqId = ++requestIdRef.current
    const expectedInitial = initialResult

    startTransition(async () => {
      const updated = await getTargetGradePlan(
        subjectId,
        buildPlanOptions({ cfToken: token })
      )
      if (
        gen === generationRef.current &&
        reqId === requestIdRef.current &&
        isResponseCompatibleWithGeneration(updated, expectedInitial)
      ) {
        const pruned = pruneVariantsForResult(selectedVariants, updated)
        if (!variantsEqual(selectedVariants, pruned)) {
          setSelectedVariants(pruned)
          writePersistedVariants(storageKey, pruned)
        }
        setResult(updated)
      }
    })
  }

  // Handler for variant selection per paper (race-condition protected)
  const handleSelectVariant = (paperId: string, variant: string) => {
    const nextVariants = { ...selectedVariants, [paperId]: variant }
    setSelectedVariants(nextVariants)
    writePersistedVariants(storageKey, nextVariants)
    const gen = generationRef.current
    const reqId = ++requestIdRef.current
    const expectedInitial = initialResult

    startTransition(async () => {
      const updated = await getTargetGradePlan(
        subjectId,
        buildPlanOptions({ variants: nextVariants })
      )
      if (
        gen === generationRef.current &&
        reqId === requestIdRef.current &&
        isResponseCompatibleWithGeneration(updated, expectedInitial)
      ) {
        const pruned = pruneVariantsForResult(nextVariants, updated)
        if (!variantsEqual(nextVariants, pruned)) {
          setSelectedVariants(pruned)
          writePersistedVariants(storageKey, pruned)
        }
        if (
          selectedCarryForwardToken &&
          !isCfTokenCompatibleWithResult(updated, selectedCarryForwardToken)
        ) {
          setSelectedCarryForwardToken(extractCfTokenFromResult(updated))
        }
        setResult(updated)
      }
    })
  }

  // Handler for safety margin selection (race-condition protected)
  const handleSelectSafetyMargin = (margin: SafetyMarginOption) => {
    setSafetyMargin(margin)
    const gen = generationRef.current
    const reqId = ++requestIdRef.current
    const expectedInitial = initialResult

    startTransition(async () => {
      const updated = await getTargetGradePlan(
        subjectId,
        buildPlanOptions({ margin })
      )
      if (
        gen === generationRef.current &&
        reqId === requestIdRef.current &&
        isResponseCompatibleWithGeneration(updated, expectedInitial)
      ) {
        setResult(updated)
      }
    })
  }

  // Retry handler for query failures
  const handleRetry = () => {
    const gen = generationRef.current
    const reqId = ++requestIdRef.current
    const expectedInitial = initialResult
    startTransition(async () => {
      const updated = await getTargetGradePlan(subjectId, buildPlanOptions())
      if (
        gen === generationRef.current &&
        reqId === requestIdRef.current &&
        isResponseCompatibleWithGeneration(updated, expectedInitial)
      ) {
        setResult(updated)
      }
    })
  }

  const hasActiveVariantOverrides = Object.values(selectedVariants).some(
    (variant) => Boolean(variant) && variant !== 'unknown'
  )

  // Clear incompatible temporary variant selections and safety margin, then recompute
  const handleResetVariants = () => {
    const resetVariants: Record<string, string> = {}
    const resetMargin: SafetyMarginOption = { type: 'none' }
    setSelectedVariants(resetVariants)
    clearPersistedVariants(storageKey)
    setSafetyMargin(resetMargin)
    const gen = generationRef.current
    const reqId = ++requestIdRef.current
    const expectedInitial = initialResult

    startTransition(async () => {
      const updated = await getTargetGradePlan(
        subjectId,
        buildPlanOptions({ variants: resetVariants, margin: resetMargin })
      )
      if (
        gen === generationRef.current &&
        reqId === requestIdRef.current &&
        isResponseCompatibleWithGeneration(updated, expectedInitial)
      ) {
        setResult(updated)
      }
    })
  }

  return (
    <section
      aria-labelledby="target-grade-planner-heading"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        opacity: isPending ? 0.7 : 1,
        transition: 'opacity 150ms ease',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h2
          id="target-grade-planner-heading"
          style={{
            fontSize: '1.25rem',
            fontWeight: 700,
            letterSpacing: '-0.02em',
            color: 'var(--text-primary)',
            margin: 0,
          }}
        >
          Target-Grade Marks Planner
        </h2>
        {isPending && (
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Updating plan...</span>
        )}
      </div>

      {result.status === 'available' ||
      result.status === 'missing-weighting' ||
      result.status === 'impossible-target' ? (
        <>
          {result.status === 'impossible-target' && (
            <div
              role="alert"
              aria-labelledby="planner-impossible-heading"
              style={{
                padding: '14px 16px',
                background: 'rgba(239, 68, 68, 0.08)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                borderRadius: 'var(--radius-md)',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <h3
                id="planner-impossible-heading"
                style={{ fontSize: '0.9375rem', fontWeight: 700, color: 'var(--danger)', margin: 0 }}
              >
                Target Mathematically Unavailable
              </h3>
              <p style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.45 }}>
                {result.message}
              </p>
              <p style={{ fontSize: '0.78rem', color: 'var(--danger)', margin: 0, lineHeight: 1.4 }}>
                Details: {result.reason}
              </p>
            </div>
          )}

          {result.status === 'missing-weighting' && (
            <div
              role="alert"
              style={{
                padding: '12px 14px',
                background: 'rgba(234, 179, 8, 0.08)',
                border: '1px solid rgba(234, 179, 8, 0.25)',
                borderRadius: 'var(--radius-md)',
                fontSize: '0.8125rem',
                color: 'var(--text-secondary)',
                lineHeight: 1.4,
              }}
            >
              <strong>Allocation Notice:</strong> {result.message}
            </div>
          )}

          <TargetGradePlannerSummary
            summary={result.summary}
            isImpossibleTarget={result.status === 'impossible-target'}
            onSelectSafetyMargin={handleSelectSafetyMargin}
            onSelectCarryForwardToken={handleSelectCarryForwardToken}
          />

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
              marginTop: 4,
            }}
          >
            {result.paperPlans.map((paperPlan) => (
              <TargetGradePlannerPaperCard
                key={paperPlan.subjectPaperId}
                paperPlan={paperPlan}
                subjectColor={subjectColor}
                selectedVariant={
                  selectedVariants[paperPlan.subjectPaperId] ??
                  paperPlan.targetVariantChoice ??
                  'unknown'
                }
                onSelectVariant={handleSelectVariant}
              />
            ))}
          </div>
        </>
      ) : (
        <TargetGradePlannerEmptyState
          result={result}
          onRetry={handleRetry}
          hasActiveVariantOverrides={hasActiveVariantOverrides}
          onSelectCarryForwardToken={handleSelectCarryForwardToken}
          onResetVariants={
            result.status === 'threshold-unavailable' && hasActiveVariantOverrides
              ? handleResetVariants
              : undefined
          }
        />
      )}
    </section>
  )
}
