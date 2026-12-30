#!/usr/bin/env node
/**
 * Derives the complete verified 5-subject MVP syllabus catalogue for the
 * recruiter demo directly from the authoritative SQL migrations:
 * - supabase/migrations/20260704000011_seed_subjects.sql
 * - supabase/migrations/20260826000024_mvp_syllabus_content.sql
 *
 * Outputs: lib/demo/catalogue.generated.ts
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const MIG_011 = path.join(ROOT, 'supabase/migrations/20260704000011_seed_subjects.sql')
const MIG_024 = path.join(ROOT, 'supabase/migrations/20260826000024_mvp_syllabus_content.sql')
const OUT_FILE = path.join(ROOT, 'lib/demo/catalogue.generated.ts')

const sql011 = fs.readFileSync(MIG_011, 'utf8')
const sql024 = fs.readFileSync(MIG_024, 'utf8')

const MVP_CODES = ['9709', '9231', '9702', '9701', '9618']
const VAR_TO_CODE = {
  v_m_id: '9709',
  v_fm_id: '9231',
  v_p_id: '9702',
  v_c_id: '9701',
  v_cs_id: '9618',
}

function unescapeSql(s) {
  return s.replace(/''/g, "'")
}

// 1. Parse subjects from 011
const subjects = []
const subjRe = /\(extensions\.uuid_generate_v5\(extensions\.uuid_ns_oid\(\),\s*'(s-\d+)'\),\s*'([^']+)',\s*'(\d+)',\s*'([^']+)',\s*'([^']+)',\s*TRUE\)/g
for (const m of sql011.matchAll(subjRe)) {
  const [, key, name, code, color_hex, icon] = m
  if (MVP_CODES.includes(code)) {
    subjects.push({
      id: `demo-subj-${code}`,
      sqlKey: key,
      name: unescapeSql(name),
      code,
      color_hex,
      icon,
    })
  }
}

// 2. Parse initial chapters from 011
const chaptersBySubject = { '9709': [], '9231': [], '9702': [], '9701': [], '9618': [] }
const initBlockRe = /--\s*───\s*(MATHEMATICS 9709|PHYSICS 9702|CHEMISTRY 9701) CHAPTERS[\s\S]*?END \$\$;/g
for (const block of sql011.matchAll(initBlockRe)) {
  const code = block[1].includes('9709') ? '9709' : block[1].includes('9702') ? '9702' : '9701'
  const rowRe = /\(v_id,\s*'((?:[^']|'')*)',\s*(\d+),\s*'([^']+)'\)/g
  for (const r of block[0].matchAll(rowRe)) {
    chaptersBySubject[code].push({
      title: unescapeSql(r[1]),
      oldNumber: Number(r[2]),
      number: Number(r[2]),
      component: r[3],
      stage: 'as',
      is_active: true,
    })
  }
}

// 3. Apply 024 renumbering & stage/title corrections to 9709, 9702, 9701
const findCh = (code, component, oldNum) =>
  chaptersBySubject[code].find((c) => c.component === component && c.oldNumber === oldNum)

// 9709 Pure 1
Object.assign(findCh('9709', 'Pure 1', 6), { number: 99, is_active: false, title: 'Vectors (Deprecated Pure 1)' })
Object.assign(findCh('9709', 'Pure 1', 7), { number: 6 })
Object.assign(findCh('9709', 'Pure 1', 8), { number: 7 })
Object.assign(findCh('9709', 'Pure 1', 9), { number: 8 })
// Pure 2
Object.assign(findCh('9709', 'Pure 2', 6), { title: 'Numerical Solution of Equations', stage: 'route_dependent' })
for (let n = 1; n <= 5; n++) findCh('9709', 'Pure 2', n).stage = 'route_dependent'
// Pure 3
Object.assign(findCh('9709', 'Pure 3', 6), { title: 'Numerical Solution of Equations', stage: 'a2' })
for (let n = 1; n <= 9; n++) if (n !== 6) findCh('9709', 'Pure 3', n).stage = 'a2'
// Mechanics & Stats 1 & Stats 2
for (const c of chaptersBySubject['9709']) {
  if (c.component === 'Mechanics' || c.component === 'Statistics 1') c.stage = 'route_dependent'
  if (c.component === 'Statistics 2') c.stage = 'a2'
}

// 9702 Physics
Object.assign(findCh('9702', 'AS Core', 7), { number: 7, title: 'Waves', stage: 'as' })
Object.assign(findCh('9702', 'AS Core', 8), { number: 9, title: 'Electricity', stage: 'as' })
Object.assign(findCh('9702', 'AS Core', 9), { number: 10, title: 'D.C. Circuits', stage: 'as' })
Object.assign(findCh('9702', 'AS Core', 10), { number: 11, title: 'Particle Physics', stage: 'as' })
Object.assign(findCh('9702', 'A2 Core', 1), { number: 12, stage: 'a2' })
Object.assign(findCh('9702', 'A2 Core', 2), { number: 13, stage: 'a2' })
Object.assign(findCh('9702', 'A2 Core', 3), { number: 14, title: 'Temperature', stage: 'a2' })
Object.assign(findCh('9702', 'A2 Core', 4), { number: 16, stage: 'a2' })
Object.assign(findCh('9702', 'A2 Core', 5), { number: 17, stage: 'a2' })
Object.assign(findCh('9702', 'A2 Core', 6), { number: 18, stage: 'a2' })
Object.assign(findCh('9702', 'A2 Core', 7), { number: 19, stage: 'a2' })
Object.assign(findCh('9702', 'A2 Core', 8), { number: 20, title: 'Magnetic Fields', stage: 'a2' })
Object.assign(findCh('9702', 'A2 Core', 9), { number: 99, title: 'Electromagnetic Induction (Deprecated)', is_active: false, stage: 'a2' })
Object.assign(findCh('9702', 'A2 Core', 10), { number: 21, stage: 'a2' })
Object.assign(findCh('9702', 'A2 Core', 11), { number: 22, stage: 'a2' })
Object.assign(findCh('9702', 'A2 Core', 12), { number: 23, title: 'Nuclear Physics', stage: 'a2' })
Object.assign(findCh('9702', 'A2 Applied', 1), { number: 24, title: 'Medical Physics', stage: 'a2' })
Object.assign(findCh('9702', 'A2 Applied', 2), { number: 25, stage: 'a2' })

// 9701 Chemistry
Object.assign(findCh('9701', 'AS Inorganic', 1), { number: 9, title: 'The Periodic Table: Chemical Periodicity', stage: 'as' })
Object.assign(findCh('9701', 'AS Inorganic', 2), { number: 10, stage: 'as' })
Object.assign(findCh('9701', 'AS Inorganic', 3), { number: 11, stage: 'as' })
Object.assign(findCh('9701', 'AS Inorganic', 4), { number: 12, stage: 'as' })
Object.assign(findCh('9701', 'AS Organic', 1), { number: 13, title: 'An Introduction to AS Level Organic Chemistry', stage: 'as' })
Object.assign(findCh('9701', 'AS Organic', 2), { number: 14, stage: 'as' })
Object.assign(findCh('9701', 'AS Organic', 3), { number: 15, stage: 'as' })
Object.assign(findCh('9701', 'AS Organic', 4), { number: 16, stage: 'as' })
Object.assign(findCh('9701', 'AS Organic', 5), { number: 17, stage: 'as' })
Object.assign(findCh('9701', 'A2 Physical', 1), { number: 23, title: 'Chemical Energetics', stage: 'a2' })
Object.assign(findCh('9701', 'A2 Physical', 2), { number: 24, title: 'Electrochemistry', stage: 'a2' })
Object.assign(findCh('9701', 'A2 Physical', 3), { number: 25, title: 'Equilibria', stage: 'a2' })
Object.assign(findCh('9701', 'A2 Inorganic', 1), { number: 28, title: 'Chemistry of Transition Elements', stage: 'a2' })
Object.assign(findCh('9701', 'A2 Organic', 1), { number: 33, stage: 'a2' })
Object.assign(findCh('9701', 'A2 Organic', 2), { number: 34, stage: 'a2' })
Object.assign(findCh('9701', 'A2 Organic', 3), { number: 35, stage: 'a2' })

// 4. Parse newly seeded chapters from 024 (Section 8)
const sec8Match = sql024.match(/--\s*───\s*8\.\s*Seed New Official Chapters[\s\S]*?END \$\$;/m)
if (!sec8Match) throw new Error('Could not find Section 8 in migration 024')
const newChRe = /\(extensions\.uuid_generate_v5\(extensions\.uuid_ns_oid\(\),\s*'([^']+)'\),\s*(v_[a-z]+_id),\s*'((?:[^']|'')*)',\s*(\d+),\s*'([^']+)',\s*'([^']+)',\s*TRUE,\s*TRUE\)/g
for (const m of sec8Match[0].matchAll(newChRe)) {
  const [, key, varName, title, numStr, component, stage] = m
  const code = VAR_TO_CODE[varName]
  chaptersBySubject[code].push({
    sqlKey: key,
    title: unescapeSql(title),
    number: Number(numStr),
    component,
    stage,
    is_active: true,
  })
}

// Keep only active chapters, sorted cleanly by component/number (matching subject-chapters.ts)
const activeChaptersBySubject = {}
for (const code of MVP_CODES) {
  const list = chaptersBySubject[code]
    .filter((c) => c.is_active)
    .sort((a, b) => a.number - b.number || a.component.localeCompare(b.component))
  activeChaptersBySubject[code] = list
}

// Assert authoritative chapter counts from docs/roadmap.md:59
const expectedCounts = { '9709': 38, '9231': 24, '9702': 25, '9701': 37, '9618': 20 }
for (const [code, exp] of Object.entries(expectedCounts)) {
  if (activeChaptersBySubject[code].length !== exp) {
    throw new Error(`Expected ${exp} active chapters for ${code}, got ${activeChaptersBySubject[code].length}`)
  }
}

// Assign deterministic demo chapter IDs:
// Format: demo-ch-{code}-{compSlug}-{number} (stable, readable, collision-free across components)
const compSlug = (comp) =>
  comp.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

const finalChapters = {}
for (const code of MVP_CODES) {
  finalChapters[code] = activeChaptersBySubject[code].map((c) => ({
    id: `demo-ch-${code}-${compSlug(c.component)}-${c.number}`,
    subject_id: `demo-subj-${code}`,
    title: c.title,
    number: c.number,
    component: c.component,
    stage: c.stage,
  }))
}

// 5. Parse subject_papers from 024
const subjectPapers = {}
for (const code of MVP_CODES) subjectPapers[code] = []
const spRe = /\(extensions\.uuid_generate_v5\(extensions\.uuid_ns_oid\(\),\s*'sp-(\d+)-(\d+)'\),\s*(v_[a-z]+_id),\s*(\d+),\s*'((?:[^']|'')*)',\s*'([^']+)',\s*'([^']+)',\s*'([^']+)'\)/g
for (const m of sql024.matchAll(spRe)) {
  const [, code, pNumKey, , pNum, name, code_suffix, stage_behavior, default_stage] = m
  subjectPapers[code].push({
    id: `demo-sp-${code}-p${pNumKey}`,
    subject_id: `demo-subj-${code}`,
    paper_number: Number(pNum),
    name: unescapeSql(name),
    code_suffix,
    stage_behavior,
    default_stage,
  })
}

// 6. Parse subject_valid_routes + subject_route_papers from 024
const routeBlockRe = /v_r_id\s*:=\s*extensions\.uuid_generate_v5\(extensions\.uuid_ns_oid\(\),\s*'([^']+)'\);\s*INSERT INTO public\.subject_valid_routes[\s\S]*?\(v_r_id,\s*(v_[a-z]+_id),\s*'([^']+)',\s*'([^']+)',\s*'((?:[^']|'')*)',\s*'((?:[^']|'')*)'\)[\s\S]*?INSERT INTO public\.subject_route_papers[\s\S]*?ON CONFLICT \(route_id, subject_paper_id\) DO NOTHING;/g
const validRoutes = {}
for (const code of MVP_CODES) validRoutes[code] = []
for (const m of sql024.matchAll(routeBlockRe)) {
  const [fullBlock, routeKey, varName, route, combination_key, label, description] = m
  const code = VAR_TO_CODE[varName]
  const papers = []
  const rpRe = /\(v_r_id,\s*extensions\.uuid_generate_v5\(extensions\.uuid_ns_oid\(\),\s*'sp-(\d+)-(\d+)'\),\s*'([^']+)'\)/g
  for (const rp of fullBlock.matchAll(rpRe)) {
    papers.push({
      subject_paper_id: `demo-sp-${rp[1]}-p${rp[2]}`,
      stage: rp[3],
    })
  }
  validRoutes[code].push({
    id: routeKey,
    route,
    combination_key,
    label: unescapeSql(label),
    description: unescapeSql(description),
    papers,
  })
}

// 7. Compute chapter_papers mappings per exact Section 9 rules in 024
const chapterPapers = {}
for (const code of MVP_CODES) {
  const pairs = []
  for (const ch of finalChapters[code]) {
    if (code === '9709') {
      const map = { 'Pure 1': 1, 'Pure 2': 2, 'Pure 3': 3, Mechanics: 4, 'Statistics 1': 5, 'Statistics 2': 6 }
      if (map[ch.component]) pairs.push([ch.id, `demo-sp-9709-p${map[ch.component]}`])
    } else if (code === '9231') {
      const map = { 'Further Pure 1': 1, 'Further Pure 2': 2, 'Further Mechanics': 3, 'Further Probability & Statistics': 4 }
      if (map[ch.component]) pairs.push([ch.id, `demo-sp-9231-p${map[ch.component]}`])
    } else if (code === '9702') {
      if (ch.stage === 'as') {
        pairs.push([ch.id, 'demo-sp-9702-p1'])
        pairs.push([ch.id, 'demo-sp-9702-p2'])
      } else if (ch.stage === 'a2') {
        pairs.push([ch.id, 'demo-sp-9702-p4'])
      }
    } else if (code === '9701') {
      if (ch.stage === 'as') {
        pairs.push([ch.id, 'demo-sp-9701-p1'])
        pairs.push([ch.id, 'demo-sp-9701-p2'])
      } else if (ch.stage === 'a2') {
        pairs.push([ch.id, 'demo-sp-9701-p4'])
      }
    } else if (code === '9618') {
      if (ch.component === 'Theory Fundamentals') pairs.push([ch.id, 'demo-sp-9618-p1'])
      if (ch.component === 'Fundamental Problem-solving & Programming') pairs.push([ch.id, 'demo-sp-9618-p2'])
      if (ch.number >= 13 && ch.number <= 20) pairs.push([ch.id, 'demo-sp-9618-p3'])
      if (ch.number === 19 || ch.number === 20) pairs.push([ch.id, 'demo-sp-9618-p4'])
    }
  }
  chapterPapers[code] = pairs
}

const out = `/**
 * AUTO-GENERATED by scripts/generate-demo-catalogue.mjs
 * Source: supabase/migrations/20260704000011_seed_subjects.sql & 20260826000024_mvp_syllabus_content.sql
 * Do not edit manually; re-run \`node scripts/generate-demo-catalogue.mjs\`.
 */
import type { ChapterStage, PaperStage, StudyRoute } from '@/types/database'

export interface GeneratedDemoSubjectMeta {
  id: string
  name: string
  code: '9709' | '9231' | '9702' | '9701' | '9618'
  color_hex: string
  icon: string
}

export interface GeneratedDemoPaper {
  id: string
  subject_id: string
  paper_number: number
  name: string
  code_suffix: string
  stage_behavior: 'fixed_as' | 'fixed_a2' | 'route_dependent'
  default_stage: PaperStage
}

export interface GeneratedDemoRoute {
  id: string
  route: StudyRoute
  combination_key: string
  label: string
  description: string
  papers: { subject_paper_id: string; stage: PaperStage }[]
}

export interface GeneratedDemoChapter {
  id: string
  subject_id: string
  title: string
  number: number
  component: string
  stage: ChapterStage
}

export const GENERATED_DEMO_SUBJECTS: GeneratedDemoSubjectMeta[] = ${JSON.stringify(subjects.map(({ id, name, code, color_hex, icon }) => ({ id, name, code, color_hex, icon })), null, 2)}

export const GENERATED_DEMO_PAPERS: Record<string, GeneratedDemoPaper[]> = ${JSON.stringify(subjectPapers, null, 2)}

export const GENERATED_DEMO_ROUTES: Record<string, GeneratedDemoRoute[]> = ${JSON.stringify(validRoutes, null, 2)}

export const GENERATED_DEMO_CHAPTERS: Record<string, GeneratedDemoChapter[]> = ${JSON.stringify(finalChapters, null, 2)}

export const GENERATED_DEMO_CHAPTER_PAPERS: Record<string, [string, string][]> = ${JSON.stringify(chapterPapers, null, 2)}
`

if (process.argv.includes('--check')) {
  const existing = fs.existsSync(OUT_FILE) ? fs.readFileSync(OUT_FILE, 'utf8') : ''
  if (existing !== out) {
    console.error('Stale demo catalogue detected:', OUT_FILE)
    process.exit(1)
  }
  console.log('Demo catalogue up to date:', OUT_FILE)
} else {
  fs.writeFileSync(OUT_FILE, out, 'utf8')
  console.log('Generated', OUT_FILE, {
    subjects: subjects.length,
    chapters: Object.fromEntries(Object.entries(finalChapters).map(([k, v]) => [k, v.length])),
    papers: Object.fromEntries(Object.entries(subjectPapers).map(([k, v]) => [k, v.length])),
    routes: Object.fromEntries(Object.entries(validRoutes).map(([k, v]) => [k, v.length])),
  })
}
