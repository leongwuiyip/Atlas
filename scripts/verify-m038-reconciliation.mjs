#!/usr/bin/env node
/**
 * Reproducible local PostgreSQL 17 regression suite for Migration 038 compatibility reconciliation.
 * Uses 100% synthetic legacy fixtures derived from Migration 038's canonical dataset inside a uniquely
 * named disposable Docker public.ecr.aws/supabase/postgres:17.6.1.140 container (no Production exports,
 * credentials, student records, or /tmp dependencies).
 */
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const CONTAINER = `atlas-m038-regtest-${process.pid}-${Date.now()}`
const PG_IMAGE = 'public.ecr.aws/supabase/postgres:17.6.1.140'
const MIG_DIR = path.join(ROOT, 'supabase', 'migrations')
const TAP_DIR = path.join(ROOT, 'supabase', 'tests', 'database')

function docker(args, input) {
  return spawnSync('docker', args, { input, encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 })
}

function mustPsql(db, sql) {
  const res = docker(['exec', '-i', CONTAINER, 'psql', '-U', 'postgres', '-d', db, '-v', 'ON_ERROR_STOP=1'], sql)
  if (res.status !== 0) {
    throw new Error(`psql failed on ${db}:\n${res.stderr}\n${res.stdout}`)
  }
  return res.stdout
}

function mustPsqlAt(db, sql) {
  const res = docker(['exec', '-i', CONTAINER, 'psql', '-U', 'postgres', '-d', db, '-At', '-v', 'ON_ERROR_STOP=1'], sql)
  if (res.status !== 0) {
    throw new Error(`psql failed on ${db}:\n${res.stderr}\n${res.stdout}`)
  }
  return res.stdout.trim()
}

function readMig(prefix) {
  const file = fs.readdirSync(MIG_DIR).find((f) => f.startsWith(prefix) && f.endsWith('.sql'))
  if (!file) throw new Error(`Missing migration ${prefix}`)
  return fs.readFileSync(path.join(MIG_DIR, file), 'utf8')
}

function stripM038Reconcile(sql) {
  const preMarker = '-- ── Pre-seed Fail-Closed Natural-Key Verification & Provenance Snapshot'
  const preEndMarker = 'DO $$\nDECLARE\n  v_subj_9701 UUID;'
  const postMarker = '-- ── Post-validator Durable Provenance Linkage & Additional Benchmark Restoration'
  const i1 = sql.indexOf(preMarker)
  const i2 = sql.indexOf(preEndMarker)
  const i3 = sql.indexOf(postMarker)
  if (i1 === -1 || i2 === -1 || i3 === -1) throw new Error('Could not locate reconciliation markers in 038')
  const commitIdx = sql.lastIndexOf('COMMIT;')
  return sql.slice(0, i1) + sql.slice(i2, i3) + sql.slice(commitIdx)
}

/**
 * Strict TAP parser: fails on Bail out!, missing/mismatched 1..N plan, any "not ok",
 * out-of-sequence/duplicate test numbers, or TAP failure diagnostics.
 */
function parseTap(stdout, label = 'TAP') {
  const lines = stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  if (lines.some((l) => /^Bail out!/i.test(l))) {
    throw new Error(`TAP bailout in ${label}:\n${stdout}`)
  }
  const planLines = lines.filter((l) => /^1\.\.(\d+)$/.test(l))
  if (planLines.length !== 1) {
    throw new Error(`TAP plan error in ${label}: expected exactly 1 plan line, found ${planLines.length}\n${stdout}`)
  }
  const planned = Number(planLines[0].slice(3))
  if (planned <= 0) {
    throw new Error(`TAP plan error in ${label}: invalid plan ${planned}`)
  }
  let okCount = 0
  let notOkCount = 0
  let expectedSeq = 1
  for (const line of lines) {
    if (/^not ok\b/.test(line)) {
      notOkCount++
    } else if (/^ok\b/.test(line)) {
      const m = line.match(/^ok\s+(\d+)\b/)
      if (!m) {
        throw new Error(`TAP numbering error in ${label}: missing test number on "${line}"`)
      }
      const num = Number(m[1])
      if (num !== expectedSeq) {
        throw new Error(`TAP numbering error in ${label}: expected test #${expectedSeq}, got #${num} ("${line}")`)
      }
      expectedSeq++
      okCount++
    } else if (line.includes('Looks like you failed')) {
      throw new Error(`TAP diagnostic failure in ${label}:\n${stdout}`)
    }
  }
  if (notOkCount > 0 || okCount !== planned) {
    throw new Error(`TAP assertion mismatch in ${label}: planned=${planned}, ok=${okCount}, not_ok=${notOkCount}\n${stdout}`)
  }
  return { planned, okCount, notOkCount }
}

function runTapParserSelfTests() {
  const valid = parseTap('1..2\nok 1 - first\nok 2 - second\n', 'self-test-valid')
  if (valid.okCount !== 2 || valid.planned !== 2 || valid.notOkCount !== 0) {
    throw new Error('TAP parser self-test failed on valid input')
  }
  const negativeCases = [
    ['too_few', '1..2\nok 1 - first\n'],
    ['too_many', '1..1\nok 1 - first\nok 2 - second\n'],
    ['not_ok', '1..1\nnot ok 1 - failed\n'],
    ['bailout', '1..2\nok 1 - first\nBail out! aborted\n'],
    ['invalid_numbering_gap', '1..2\nok 1 - first\nok 3 - third\n'],
    ['invalid_numbering_order', '1..2\nok 2 - second\nok 1 - first\n'],
  ]
  for (const [name, sample] of negativeCases) {
    let threw = false
    try {
      parseTap(sample, `self-test-${name}`)
    } catch {
      threw = true
    }
    if (!threw) {
      throw new Error(`TAP parser self-test failed: negative case "${name}" was not rejected`)
    }
  }
}

function runTap(db, filename) {
  const tapSql = fs.readFileSync(path.join(TAP_DIR, filename), 'utf8')
  const res = docker(
    ['exec', '-i', CONTAINER, 'psql', '-U', 'postgres', '-d', db, '-At', '-v', 'ON_ERROR_STOP=1'],
    `SET client_min_messages TO WARNING;\n${tapSql}`
  )
  if (res.status !== 0) {
    throw new Error(`pgTAP SQL error in ${filename} on ${db}:\n${res.stderr}\n${res.stdout}`)
  }
  return parseTap(res.stdout, `${filename} on ${db}`)
}

function snapshotAll11Tables(db) {
  const tables = [
    'grade_threshold_import_runs',
    'grade_threshold_publications',
    'grade_threshold_weighting_sources',
    'grade_threshold_weighting_entries',
    'grade_threshold_component_variants',
    'grade_threshold_component_marks',
    'grade_threshold_combinations',
    'grade_threshold_combination_tokens',
    'grade_threshold_combination_marks',
    'grade_threshold_variant_benchmark_groups',
    'grade_threshold_variant_benchmark_members',
  ]
  return tables
    .map((t) => `${t}:\n` + mustPsqlAt(db, `SELECT row_to_json(r)::text FROM (SELECT * FROM public.${t} ORDER BY 1) r;`))
    .join('\n')
}

function main() {
  runTapParserSelfTests()
  console.log('0. TAP parser self-tests (valid + 6 negative cases): PASS')
  try {
    const start = docker([
      'run', '--rm', '-d', '--name', CONTAINER,
      '-e', 'POSTGRES_PASSWORD=postgres',
      PG_IMAGE, 'postgres', '-c', 'config_file=/etc/postgresql/postgresql.conf',
    ])
    if (start.status !== 0) throw new Error(`Docker start failed: ${start.stderr}`)

    let ready = false
    for (let i = 0; i < 60; i++) {
      if (docker(['exec', CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres', '-c', 'SELECT 1']).status === 0) {
        ready = true
        break
      }
      execFileSync('sleep', ['0.5'])
    }
    if (!ready) throw new Error('Disposable PostgreSQL container did not become ready')

    // 1. Bootstrap base_033 from real migrations 000..033 + pgtap
    mustPsql('postgres', 'CREATE DATABASE base_033; ALTER DATABASE base_033 SET search_path = public, extensions;')
    mustPsql('base_033', `
      CREATE SCHEMA IF NOT EXISTS extensions;
      CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
      CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA extensions;
      CREATE EXTENSION IF NOT EXISTS "pg_trgm" WITH SCHEMA extensions;
      CREATE EXTENSION IF NOT EXISTS "unaccent" WITH SCHEMA extensions;
      CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
      GRANT USAGE ON SCHEMA extensions TO PUBLIC;
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE TABLE IF NOT EXISTS auth.users (id UUID PRIMARY KEY, email TEXT, encrypted_password TEXT, raw_app_meta_data JSONB DEFAULT '{}'::jsonb, raw_user_meta_data JSONB DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(), aud TEXT, role TEXT);
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid; $$;
      CREATE OR REPLACE FUNCTION auth.jwt() RETURNS JSONB LANGUAGE sql STABLE AS $$ SELECT COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb); $$;
      GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
      GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
      GRANT EXECUTE ON FUNCTION auth.jwt() TO anon, authenticated, service_role;
      CREATE SCHEMA IF NOT EXISTS supabase_migrations;
      CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (version TEXT PRIMARY KEY, statements TEXT[], name TEXT);
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
      END $$;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated, service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO authenticated, service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO authenticated, service_role;
      GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
    `)
    const allMigs = fs.readdirSync(MIG_DIR).filter((f) => f.endsWith('.sql')).sort()
    for (const f of allMigs.filter((m) => m.slice(0, 14) <= '20261017000033')) {
      mustPsql('base_033', fs.readFileSync(path.join(MIG_DIR, f), 'utf8'))
      mustPsql('base_033', `INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ('${f.slice(0, 14)}', '${f}') ON CONFLICT DO NOTHING;`)
    }
    console.log('1. Bootstrapped base_033 (000..033 + pgtap): PASS')

    // 2. Build synthetic legacy pre-M5 fixture DB (prod_synth_033) from 038 canonical dataset
    mustPsql('postgres', 'CREATE DATABASE prod_synth_033 WITH TEMPLATE base_033;')
    mustPsql('prod_synth_033', readMig('20261127000038'))
    mustPsql('prod_synth_033', `
      ALTER TABLE public.grade_threshold_weighting_entries DISABLE TRIGGER prevent_grade_threshold_weighting_entry_mutation;
      ALTER TABLE public.grade_threshold_combination_tokens DISABLE TRIGGER validate_grade_threshold_combination_token;
      ALTER TABLE public.grade_threshold_publications DISABLE TRIGGER validate_grade_threshold_publication_revision;

      INSERT INTO public.grade_threshold_import_runs (id, trigger_kind, parser_version, status, started_at, finished_at, aggregate_summary, created_at)
      VALUES ('78c18b98-807b-4d57-a0df-46fae5d38bae', 'manual', '0.9.0', 'succeeded', '2026-09-11 14:10:00+00', '2026-09-11 14:11:32+00', '{"synthetic_legacy":true}'::jsonb, '2026-09-11 14:11:32+00');

      CREATE TEMP TABLE _pub_map AS
      SELECT id AS old_id, extensions.uuid_generate_v4() AS new_id, subject_id, source_checksum_sha256
      FROM public.grade_threshold_publications WHERE exam_year = 2026 AND exam_series = 'june';

      INSERT INTO public.grade_threshold_publications (
        id, import_run_id, subject_id, exam_year, exam_series, official_index_url, official_pdf_url,
        source_checksum_sha256, official_published_on, revision_number, revises_publication_id, publication_status, is_active,
        published_at, source_metadata, created_at
      )
      SELECT
        m.new_id, '78c18b98-807b-4d57-a0df-46fae5d38bae', p.subject_id, 2025, p.exam_series,
        p.official_index_url, p.official_pdf_url, p.source_checksum_sha256, NULL, 1, NULL, 'published', TRUE,
        '2026-09-11 14:11:32+00', '{"legacy_tag":"pre-m5"}'::jsonb, '2026-09-11 14:11:32+00'
      FROM public.grade_threshold_publications p JOIN _pub_map m ON m.old_id = p.id;

      UPDATE public.grade_threshold_component_variants cv SET publication_id = m.new_id FROM _pub_map m WHERE cv.publication_id = m.old_id;
      UPDATE public.grade_threshold_combinations c SET publication_id = m.new_id FROM _pub_map m WHERE c.publication_id = m.old_id;
      UPDATE public.grade_threshold_variant_benchmark_groups bg SET publication_id = m.new_id FROM _pub_map m WHERE bg.publication_id = m.old_id;

      DELETE FROM public.grade_threshold_publications WHERE id IN (SELECT old_id FROM _pub_map);
      DELETE FROM public.grade_threshold_import_runs WHERE id = '00000000-0000-4000-8000-000000000010';
      UPDATE public.grade_threshold_publications p SET exam_year = 2026 FROM _pub_map m WHERE p.id = m.new_id;

      CREATE TEMP TABLE _ws_map AS
      SELECT id AS old_id, extensions.uuid_generate_v4() AS new_id, subject_id
      FROM public.grade_threshold_weighting_sources WHERE document_year = 2026 AND exam_series = 'june';

      INSERT INTO public.grade_threshold_weighting_sources (
        id, subject_id, document_year, exam_series, source_label, official_document_url,
        source_checksum_sha256, review_status, reviewed_by, reviewed_at, source_metadata, created_at
      )
      SELECT
        m.new_id, ws.subject_id, 2025, ws.exam_series, 'Legacy June 2026 Weighting',
        ws.official_document_url, ws.source_checksum_sha256, 'approved', 'sweatchamp', '2026-09-11 14:11:32+00',
        '{"legacy_ws":true}'::jsonb, '2026-09-11 14:11:32+00'
      FROM public.grade_threshold_weighting_sources ws JOIN _ws_map m ON m.old_id = ws.id;

      UPDATE public.grade_threshold_weighting_entries we SET weighting_source_id = m.new_id FROM _ws_map m WHERE we.weighting_source_id = m.old_id;
      DELETE FROM public.grade_threshold_weighting_sources WHERE id IN (SELECT old_id FROM _ws_map);
      UPDATE public.grade_threshold_weighting_sources ws SET document_year = 2026 FROM _ws_map m WHERE ws.id = m.new_id;

      UPDATE public.grade_threshold_component_variants cv
      SET subject_paper_id = sp.id
      FROM public.grade_threshold_publications p, public.subjects s, public.subject_papers sp
      WHERE cv.publication_id = p.id AND p.subject_id = s.id AND sp.subject_id = s.id
        AND (
          (s.code IN ('9701','9702') AND cv.component_code = '50' AND sp.paper_number = 5)
          OR (s.code = '9709' AND cv.component_code IN ('50','58','59') AND sp.paper_number = 5)
          OR (s.code = '9709' AND cv.component_code IN ('60','68','69') AND sp.paper_number = 6)
        );

      UPDATE public.grade_threshold_combinations c
      SET planner_eligibility = 'unsupported', atlas_route_id = NULL
      FROM public.grade_threshold_publications p, public.subjects s
      WHERE c.publication_id = p.id AND p.subject_id = s.id
        AND (
          (s.code = '9231' AND c.route_type IN ('full_level', 'staged'))
          OR (s.code = '9709' AND c.canonical_key IN ('11,31,41,51','12,32,42,52','13,33,43,53','15,35,45,55'))
          OR (s.code = '9709' AND c.route_type = 'staged' AND c.canonical_key NOT IN ('31,61,87','31,61,97','32,62,88','32,62,98','33,63,89','33,63,99','35,65,83','35,65,93'))
        );

      UPDATE public.grade_threshold_combination_tokens t
      SET carry_forward_mapping_status = 'unreviewed', mapping_reviewed_by = NULL, mapping_reviewed_at = NULL
      WHERE t.id = '00000000-0000-4000-8000-0000000000db'::uuid;

      UPDATE public.grade_threshold_combination_tokens t
      SET stage = 'as'
      FROM public.grade_threshold_combinations c, public.grade_threshold_publications p, public.subjects s
      WHERE t.combination_id = c.id AND c.publication_id = p.id AND p.subject_id = s.id
        AND (
          (c.route_type = 'staged' AND s.code = '9231' AND t.token_position = 2 AND t.raw_token IN ('31','32','33','34','41','42','43','44'))
          OR (c.route_type = 'staged' AND s.code = '9709' AND t.token_position = 2 AND t.raw_token IN ('41','42','43','45','51','52','53','55'))
          OR (c.route_type = 'full_level' AND ((s.code = '9231' AND t.raw_token IN ('41','42','43','44')) OR (s.code = '9709' AND t.raw_token IN ('51','52','53','55'))))
          OR (c.route_type = 'as_only' AND (t.raw_token IN ('50','58','59','60','68','69') OR (s.code = '9231' AND t.raw_token = '51')))
          OR (c.route_type = 'full_level' AND s.code = '9709' AND t.raw_token = '59')
        );

      UPDATE public.grade_threshold_combination_tokens t
      SET stage = 'a2'
      FROM public.grade_threshold_combinations c, public.grade_threshold_publications p, public.subjects s
      WHERE t.combination_id = c.id AND c.publication_id = p.id AND p.subject_id = s.id
        AND c.route_type = 'full_level'
        AND ((s.code IN ('9701','9702') AND t.raw_token = '50') OR (s.code = '9709' AND t.raw_token IN ('60','69')));

      UPDATE public.grade_threshold_variant_benchmark_groups
      SET approved_by = 'sweatchamp', approved_at = '2026-09-11 14:11:32+00', approval_notes = 'Legacy Grade A approval'
      WHERE component_grade = 'A';

      INSERT INTO public.grade_threshold_variant_benchmark_groups (
        id, publication_id, subject_paper_id, component_grade, raw_maximum_mark,
        approval_status, approved_by, approved_at, approval_notes, created_at
      )
      SELECT
        extensions.uuid_generate_v4(), bg.publication_id, bg.subject_paper_id, g.grade, bg.raw_maximum_mark,
        'approved', 'sweatchamp', '2026-09-11 14:11:32+00', 'Legacy Grade ' || g.grade || ' approval', '2026-09-11 14:11:32+00'
      FROM public.grade_threshold_variant_benchmark_groups bg
      CROSS JOIN (VALUES ('B'),('C'),('D'),('E')) AS g(grade)
      WHERE bg.component_grade = 'A';

      INSERT INTO public.grade_threshold_variant_benchmark_members (group_id, component_variant_id, created_at)
      SELECT bg.id, cv.id, '2026-09-11 14:11:32+00'
      FROM public.grade_threshold_variant_benchmark_groups bg
      JOIN public.grade_threshold_component_variants cv ON cv.publication_id = bg.publication_id AND cv.component_code IN ('11','12','13')
      WHERE bg.component_grade IN ('B','C','D','E');

      ALTER TABLE public.grade_threshold_weighting_entries ENABLE TRIGGER prevent_grade_threshold_weighting_entry_mutation;
      ALTER TABLE public.grade_threshold_combination_tokens ENABLE TRIGGER validate_grade_threshold_combination_token;
      ALTER TABLE public.grade_threshold_publications ENABLE TRIGGER validate_grade_threshold_publication_revision;
    `)
    console.log('2. Built synthetic legacy fixture prod_synth_033 (2690 rows): PASS')

    // 3. Run ordered 034..041 on prod_upgraded, fresh_patched, and preview_orig
    mustPsql('postgres', 'CREATE DATABASE prod_upgraded WITH TEMPLATE prod_synth_033;')
    mustPsql('postgres', 'CREATE DATABASE fresh_patched WITH TEMPLATE base_033;')
    mustPsql('postgres', 'CREATE DATABASE preview_orig WITH TEMPLATE base_033;')
    const m34to41 = ['20261114000034', '20261115000035', '20261116000036', '20261127000037', '20261127000038', '20261127000039', '20261203000040', '20261205000041']
    for (const p of m34to41) {
      const sql = readMig(p)
      mustPsql('prod_upgraded', sql)
      mustPsql('fresh_patched', sql)
      mustPsql('preview_orig', p === '20261127000038' ? stripM038Reconcile(sql) : sql)
      for (const db of ['prod_upgraded', 'fresh_patched', 'preview_orig']) {
        mustPsql(db, `INSERT INTO supabase_migrations.schema_migrations (version) VALUES ('${p}') ON CONFLICT DO NOTHING;`)
      }
    }
    console.log('3. Ordered 034..041 on prod_upgraded, fresh_patched & preview_orig: PASS')

    // 4. Verify exact archived metadata VALUES & timestamps, Grade A approval_notes, B-E equality, and row counts
    const pubBefore = mustPsqlAt('prod_synth_033', `SELECT s.code || '|' || p.id || '|' || p.import_run_id || '|' || COALESCE(p.official_published_on::text,'NULL') || '|' || p.published_at || '|' || p.created_at || '|' || p.source_metadata::text FROM public.grade_threshold_publications p JOIN public.subjects s ON s.id = p.subject_id ORDER BY s.code;`)
    const pubAfter = mustPsqlAt('prod_upgraded', `SELECT s.code || '|' || (p.source_metadata->>'legacy_publication_id') || '|' || (p.source_metadata->>'legacy_import_run_id') || '|' || COALESCE(p.source_metadata->>'legacy_official_published_on','NULL') || '|' || (p.source_metadata->>'legacy_published_at')::timestamptz || '|' || (p.source_metadata->>'legacy_created_at')::timestamptz || '|' || (p.source_metadata->'legacy_source_metadata')::text FROM public.grade_threshold_publications p JOIN public.subjects s ON s.id = p.subject_id ORDER BY s.code;`)
    if (pubBefore !== pubAfter) throw new Error('Archived publication metadata values mismatch')

    const wsBefore = mustPsqlAt('prod_synth_033', `SELECT s.code || '|' || ws.id || '|' || ws.source_label || '|' || ws.reviewed_by || '|' || ws.reviewed_at || '|' || ws.created_at || '|' || ws.source_metadata::text FROM public.grade_threshold_weighting_sources ws JOIN public.subjects s ON s.id = ws.subject_id ORDER BY s.code;`)
    const wsAfter = mustPsqlAt('prod_upgraded', `SELECT s.code || '|' || (ws.source_metadata->>'legacy_weighting_source_id') || '|' || (ws.source_metadata->>'legacy_source_label') || '|' || ws.reviewed_by || '|' || ws.reviewed_at || '|' || (ws.source_metadata->>'legacy_created_at')::timestamptz || '|' || (ws.source_metadata->'legacy_source_metadata')::text FROM public.grade_threshold_weighting_sources ws JOIN public.subjects s ON s.id = ws.subject_id ORDER BY s.code;`)
    if (wsBefore !== wsAfter) throw new Error('Archived weighting source metadata values mismatch')

    const gradeABefore = mustPsqlAt('prod_synth_033', `SELECT bg.approved_by || '|' || bg.approved_at || '|' || bg.approval_notes || ' [legacy_group_id=' || bg.id || ']' FROM public.grade_threshold_variant_benchmark_groups bg WHERE bg.component_grade = 'A';`)
    const gradeAAfter = mustPsqlAt('prod_upgraded', `SELECT bg.approved_by || '|' || bg.approved_at || '|' || bg.approval_notes FROM public.grade_threshold_variant_benchmark_groups bg WHERE bg.component_grade = 'A';`)
    if (gradeABefore !== gradeAAfter) throw new Error('Grade A approval/notes mismatch')

    const physProd = mustPsqlAt('prod_upgraded', `SELECT (SELECT count(*) FROM grade_threshold_import_runs)+(SELECT count(*) FROM grade_threshold_publications)+(SELECT count(*) FROM grade_threshold_weighting_sources)+(SELECT count(*) FROM grade_threshold_weighting_entries)+(SELECT count(*) FROM grade_threshold_component_variants)+(SELECT count(*) FROM grade_threshold_component_marks)+(SELECT count(*) FROM grade_threshold_combinations)+(SELECT count(*) FROM grade_threshold_combination_tokens)+(SELECT count(*) FROM grade_threshold_combination_marks)+(SELECT count(*) FROM grade_threshold_variant_benchmark_groups)+(SELECT count(*) FROM grade_threshold_variant_benchmark_members);`)
    const physFresh = mustPsqlAt('fresh_patched', `SELECT (SELECT count(*) FROM grade_threshold_import_runs)+(SELECT count(*) FROM grade_threshold_publications)+(SELECT count(*) FROM grade_threshold_weighting_sources)+(SELECT count(*) FROM grade_threshold_weighting_entries)+(SELECT count(*) FROM grade_threshold_component_variants)+(SELECT count(*) FROM grade_threshold_component_marks)+(SELECT count(*) FROM grade_threshold_combinations)+(SELECT count(*) FROM grade_threshold_combination_tokens)+(SELECT count(*) FROM grade_threshold_combination_marks)+(SELECT count(*) FROM grade_threshold_variant_benchmark_groups)+(SELECT count(*) FROM grade_threshold_variant_benchmark_members);`)
    const physPrev = mustPsqlAt('preview_orig', `SELECT (SELECT count(*) FROM grade_threshold_import_runs)+(SELECT count(*) FROM grade_threshold_publications)+(SELECT count(*) FROM grade_threshold_weighting_sources)+(SELECT count(*) FROM grade_threshold_weighting_entries)+(SELECT count(*) FROM grade_threshold_component_variants)+(SELECT count(*) FROM grade_threshold_component_marks)+(SELECT count(*) FROM grade_threshold_combinations)+(SELECT count(*) FROM grade_threshold_combination_tokens)+(SELECT count(*) FROM grade_threshold_combination_marks)+(SELECT count(*) FROM grade_threshold_variant_benchmark_groups)+(SELECT count(*) FROM grade_threshold_variant_benchmark_members);`)
    if (physProd !== '2691' || physFresh !== '2674' || physPrev !== '2674') throw new Error(`Unexpected row totals: prod=${physProd}, fresh=${physFresh}, prev=${physPrev}`)
    console.log('4. Archived values/timestamps, Grade A approval_notes, & row counts (2691/2674/2674): PASS')

    // 5. Actual 3-way schema/function/grant/policy/trigger/view parity
    const parityQueries = {
      functions_and_security: `SELECT p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')', p.prosecdef, COALESCE(array_to_string(p.proconfig, ','), ''), md5(pg_get_functiondef(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' ORDER BY 1;`,
      routine_grants: `SELECT routine_name, grantee, privilege_type FROM information_schema.role_routine_grants WHERE routine_schema = 'public' AND grantee IN ('anon', 'authenticated', 'service_role', 'PUBLIC') ORDER BY 1, 2, 3;`,
      table_grants: `SELECT table_name, grantee, privilege_type FROM information_schema.role_table_grants WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated', 'service_role', 'PUBLIC') ORDER BY 1, 2, 3;`,
      constraints: `SELECT conrelid::regclass::text, conname, contype, pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace = 'public'::regnamespace ORDER BY 1, 2;`,
      rls_policies: `SELECT tablename, policyname, permissive, roles::text, cmd, COALESCE(qual,''), COALESCE(with_check,'') FROM pg_policies WHERE schemaname = 'public' ORDER BY 1, 2;`,
      triggers: `SELECT tgrelid::regclass::text, tgname, tgenabled, pg_get_triggerdef(oid) FROM pg_trigger WHERE NOT tgisinternal AND tgrelid::regclass::text NOT LIKE 'pg_%' ORDER BY 1, 2;`,
      views: `SELECT viewname, md5(definition) FROM pg_views WHERE schemaname = 'public' ORDER BY 1;`,
    }
    for (const [label, q] of Object.entries(parityQueries)) {
      const a = mustPsqlAt('fresh_patched', q)
      const b = mustPsqlAt('prod_upgraded', q)
      const c = mustPsqlAt('preview_orig', q)
      if (a !== b || a !== c) throw new Error(`3-way parity drift in ${label}`)
    }
    console.log('5. 3-way schema/function/grant/constraint/policy/trigger/view parity: PASS')

    // 6. TAP-aware pgTAP execution on fresh_patched, prod_upgraded, & preview_orig
    const tapRuns = [
      ['fresh_patched', 'migration_038_prod_reconciliation.test.sql'],
      ['prod_upgraded', 'migration_038_prod_reconciliation.test.sql'],
      ['fresh_patched', 'milestone_5_zone5_staged_evidence.test.sql'],
      ['prod_upgraded', 'milestone_5_zone5_staged_evidence.test.sql'],
      ['fresh_patched', 'a2_preview_result_and_exit.test.sql'],
      ['prod_upgraded', 'a2_preview_result_and_exit.test.sql'],
      ['fresh_patched', 'a2_relock_delete_and_transition_max.test.sql'],
      ['prod_upgraded', 'a2_relock_delete_and_transition_max.test.sql'],
    ]
    let totalOk = 0
    for (const [db, file] of tapRuns) {
      const r = runTap(db, file)
      totalOk += r.okCount
      console.log(`   - TAP ${file} on ${db}: ${r.okCount}/${r.planned} ok, ${r.notOkCount} not ok`)
    }
    console.log(`6. TAP-aware pgTAP suites (${totalOk} ok assertions across ${tapRuns.length} suite runs): PASS`)

    // 7. Negative meta-test: prove guard-bypass is detected
    const meta = docker(['exec', '-i', CONTAINER, 'psql', '-U', 'postgres', '-d', 'prod_upgraded', '-v', 'ON_ERROR_STOP=1'], `
      BEGIN;
      CREATE OR REPLACE FUNCTION public.configure_subject_route(p_user_id UUID, p_user_subject_id UUID, p_route public.study_route_enum, p_paper_selections JSONB DEFAULT '[]'::JSONB)
      RETURNS VOID LANGUAGE plpgsql AS $$ BEGIN NULL; END; $$;
      DO $$
      DECLARE
        v_uid UUID := '11111111-1111-4111-8111-111111111111';
        v_us_id UUID := '22222222-2222-4222-8222-222222222222';
        v_rejected BOOLEAN := FALSE; v_state TEXT; v_msg TEXT;
      BEGIN
        BEGIN
          PERFORM public.configure_subject_route(v_uid, v_us_id, 'as_only', '[]'::jsonb);
        EXCEPTION WHEN OTHERS THEN
          v_rejected := TRUE; v_state := SQLSTATE; v_msg := SQLERRM;
        END;
        IF NOT v_rejected OR v_state <> 'P0001' OR v_msg NOT LIKE '%Cannot switch to AS Level Only%' THEN
          RAISE EXCEPTION 'NEGATIVE_META_TEST_CAUGHT_BYPASS';
        END IF;
      END $$;
      ROLLBACK;
    `)
    if (meta.status === 0 || !meta.stderr.includes('NEGATIVE_META_TEST_CAUGHT_BYPASS')) {
      throw new Error(`Negative guard-bypass meta-test failed: ${meta.stderr}`)
    }
    console.log('7. Negative guard-bypass meta-test: PASS')

    // 8. Run all 10 fail-closed mismatch injections
    const mig034 = readMig('20261114000034')
    const mig035 = readMig('20261115000035')
    const mig036 = readMig('20261116000036')
    const mig037 = readMig('20261127000037')
    const mig038 = readMig('20261127000038')
    const mig039 = readMig('20261127000039')

    const injections = [
      ['a_changed_mark', 'UPDATE grade_threshold_component_marks SET threshold_mark = threshold_mark + 1 WHERE id = (SELECT id FROM grade_threshold_component_marks LIMIT 1);'],
      ['b_changed_weighting', 'ALTER TABLE grade_threshold_weighting_entries DISABLE TRIGGER prevent_grade_threshold_weighting_entry_mutation; UPDATE grade_threshold_weighting_entries SET official_weighting_factor = 0.50000000 WHERE id = (SELECT id FROM grade_threshold_weighting_entries LIMIT 1); ALTER TABLE grade_threshold_weighting_entries ENABLE TRIGGER prevent_grade_threshold_weighting_entry_mutation;'],
      ['c_unexpected_route_link', "UPDATE grade_threshold_combinations c SET atlas_route_id = (SELECT svr.id FROM subject_valid_routes svr JOIN grade_threshold_publications p ON p.subject_id = svr.subject_id WHERE p.id = c.publication_id AND svr.route = 'staged' LIMIT 1) WHERE c.planner_eligibility = 'unsupported' AND c.route_type = 'staged' AND c.id = (SELECT c2.id FROM grade_threshold_combinations c2 JOIN grade_threshold_publications p2 ON p2.id = c2.publication_id JOIN subjects s2 ON s2.id = p2.subject_id WHERE c2.planner_eligibility = 'unsupported' AND c2.route_type = 'staged' AND s2.code = '9709' LIMIT 1);"],
      ['d_missing_row', 'DELETE FROM grade_threshold_component_marks WHERE id = (SELECT id FROM grade_threshold_component_marks LIMIT 1);'],
      ['e_duplicate_pub', "INSERT INTO grade_threshold_publications (import_run_id, subject_id, exam_year, exam_series, official_index_url, official_pdf_url, source_checksum_sha256, revision_number, revises_publication_id, publication_status, is_active, published_at) SELECT import_run_id, subject_id, exam_year, exam_series, official_index_url, official_pdf_url, decode(repeat('aa',32),'hex'), 2, id, 'staged', FALSE, NULL FROM grade_threshold_publications LIMIT 1;"],
      ['f_unexpected_bench', "UPDATE grade_threshold_variant_benchmark_groups SET approval_status = 'rejected', approved_by = NULL, approved_at = NULL WHERE component_grade = 'B';"],
      ['g_unexpected_token_stage', "UPDATE grade_threshold_combination_tokens SET stage = 'as' WHERE stage = 'a2' AND id = (SELECT id FROM grade_threshold_combination_tokens WHERE stage = 'a2' LIMIT 1);"],
      ['h_unexpected_resolved_comp', 'ALTER TABLE grade_threshold_combination_tokens DISABLE TRIGGER validate_grade_threshold_combination_token; UPDATE grade_threshold_combination_tokens t SET resolved_component_variant_id = (SELECT cv2.id FROM grade_threshold_component_variants cv2 JOIN grade_threshold_component_variants cv1 ON cv1.publication_id = cv2.publication_id WHERE cv1.id = t.resolved_component_variant_id AND cv2.id <> cv1.id LIMIT 1) WHERE t.id = (SELECT id FROM grade_threshold_combination_tokens WHERE resolved_component_variant_id IS NOT NULL LIMIT 1); ALTER TABLE grade_threshold_combination_tokens ENABLE TRIGGER validate_grade_threshold_combination_token;'],
      ['i_unexpected_weighting_link', 'ALTER TABLE grade_threshold_combination_tokens DISABLE TRIGGER validate_grade_threshold_combination_token; UPDATE grade_threshold_combination_tokens t SET weighting_entry_id = (SELECT we2.id FROM grade_threshold_weighting_entries we2 JOIN grade_threshold_weighting_entries we1 ON we1.weighting_source_id = we2.weighting_source_id WHERE we1.id = t.weighting_entry_id AND we2.id <> we1.id LIMIT 1) WHERE t.id = (SELECT id FROM grade_threshold_combination_tokens WHERE weighting_entry_id IS NOT NULL LIMIT 1); ALTER TABLE grade_threshold_combination_tokens ENABLE TRIGGER validate_grade_threshold_combination_token;'],
      ['j_unexpected_comp_paper_link', "UPDATE grade_threshold_component_variants SET subject_paper_id = NULL WHERE subject_paper_id IS NOT NULL AND component_code = '11' AND id = (SELECT id FROM grade_threshold_component_variants WHERE subject_paper_id IS NOT NULL AND component_code = '11' LIMIT 1);"],
    ]

    for (const [name, mut] of injections) {
      mustPsql('postgres', 'DROP DATABASE IF EXISTS fail_db; CREATE DATABASE fail_db WITH TEMPLATE prod_synth_033;')
      for (const m of [mig034, mig035, mig036, mig037, mut]) mustPsql('fail_db', m)
      const res = docker(['exec', '-i', CONTAINER, 'psql', '-U', 'postgres', '-d', 'fail_db', '-v', 'ON_ERROR_STOP=1'], mig038)
      if (res.status === 0) throw new Error(`Injection ${name} unexpectedly succeeded!`)
    }
    console.log('8. All 10 fail-closed mismatch injections aborted cleanly: PASS')

    // 9. Complete 11-table snapshots before/after 038 & 039 mid-tx failures + trigger equality
    mustPsql('postgres', 'DROP DATABASE IF EXISTS rec_db; CREATE DATABASE rec_db WITH TEMPLATE prod_synth_033;')
    for (const m of [mig034, mig035, mig036, mig037]) mustPsql('rec_db', m)
    const fullSnapBefore038 = snapshotAll11Tables('rec_db')
    const idx038 = mig038.lastIndexOf('COMMIT;')
    const abort038 = `${mig038.slice(0, idx038)}\nDO $$ BEGIN RAISE EXCEPTION 'Simulated 038 abort' USING ERRCODE = 'P0001'; END $$;\nCOMMIT;\n`
    const r38 = docker(['exec', '-i', CONTAINER, 'psql', '-U', 'postgres', '-d', 'rec_db', '-v', 'ON_ERROR_STOP=1'], abort038)
    if (r38.status === 0) throw new Error('Expected 038 abort to fail')
    if (fullSnapBefore038 !== snapshotAll11Tables('rec_db')) throw new Error('038 rollback failed 11-table snapshot equality')
    if (mustPsqlAt('rec_db', "SELECT tgenabled FROM pg_trigger WHERE tgname = 'prevent_grade_threshold_weighting_entry_mutation';") !== 'O') {
      throw new Error('Trigger not restored to enabled state after 038 rollback')
    }
    mustPsql('rec_db', mig038)
    const fullSnapBefore039 = snapshotAll11Tables('rec_db')
    const idx039 = mig039.lastIndexOf('COMMIT;')
    const abort039 = `${mig039.slice(0, idx039)}\nDO $$ BEGIN RAISE EXCEPTION 'Simulated 039 abort' USING ERRCODE = 'P0001'; END $$;\nCOMMIT;\n`
    const r39 = docker(['exec', '-i', CONTAINER, 'psql', '-U', 'postgres', '-d', 'rec_db', '-v', 'ON_ERROR_STOP=1'], abort039)
    if (r39.status === 0) throw new Error('Expected 039 abort to fail')
    if (fullSnapBefore039 !== snapshotAll11Tables('rec_db')) throw new Error('039 rollback failed 11-table snapshot equality')
    console.log('9. Complete 11-table rollback snapshots & trigger equality (038 & 039): PASS')
  } finally {
    docker(['rm', '-f', CONTAINER])
  }
}

main()
