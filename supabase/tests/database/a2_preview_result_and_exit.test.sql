-- pgTAP Test Suite: Migration 040 Manual A2 Preview AS Result & Exit
-- Runs strictly inside a rolled-back transaction against disposable local PostgreSQL
-- with Migrations 000–040 applied.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(57);

-- ---------------------------------------------------------------------------
-- 1. Privilege matrix & direct table write denial
-- ---------------------------------------------------------------------------
SELECT ok(
  has_function_privilege(
    'authenticated',
    'public.save_manual_a2_preview_as_result(uuid, integer, integer, public.paper_session_enum, integer, boolean, uuid)',
    'EXECUTE'
  ),
  'authenticated can execute save_manual_a2_preview_as_result'
);

SELECT ok(
  NOT has_function_privilege(
    'anon',
    'public.save_manual_a2_preview_as_result(uuid, integer, integer, public.paper_session_enum, integer, boolean, uuid)',
    'EXECUTE'
  ),
  'anon cannot execute save_manual_a2_preview_as_result'
);

SELECT ok(
  NOT has_function_privilege(
    'public',
    'public.save_manual_a2_preview_as_result(uuid, integer, integer, public.paper_session_enum, integer, boolean, uuid)',
    'EXECUTE'
  ),
  'PUBLIC cannot execute save_manual_a2_preview_as_result'
);

SELECT ok(
  has_function_privilege(
    'authenticated',
    'public.exit_manual_a2_preview(uuid)',
    'EXECUTE'
  ),
  'authenticated can execute exit_manual_a2_preview'
);

SELECT ok(
  NOT has_function_privilege(
    'anon',
    'public.exit_manual_a2_preview(uuid)',
    'EXECUTE'
  ),
  'anon cannot execute exit_manual_a2_preview'
);

SELECT ok(
  NOT has_function_privilege(
    'public',
    'public.exit_manual_a2_preview(uuid)',
    'EXECUTE'
  ),
  'PUBLIC cannot execute exit_manual_a2_preview'
);

SELECT ok(
  NOT has_table_privilege('authenticated', 'public.subject_stage_results', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.subject_stage_results', 'UPDATE')
  AND NOT has_table_privilege('authenticated', 'public.subject_stage_results', 'DELETE'),
  'authenticated has no direct INSERT/UPDATE/DELETE on subject_stage_results'
);

SELECT ok(
  NOT has_column_privilege('authenticated', 'public.user_subjects', 'current_stage', 'UPDATE')
  AND NOT has_column_privilege('authenticated', 'public.user_subjects', 'a2_unlock_method', 'UPDATE')
  AND NOT has_column_privilege('authenticated', 'public.user_subjects', 'a2_unlocked_at', 'UPDATE'),
  'authenticated has no direct UPDATE on user_subjects stage/unlock columns'
);

-- ---------------------------------------------------------------------------
-- 2. Fixtures: two users, enrollments across routes/subjects
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE _test_ctx (
  user_a UUID,
  user_b UUID,
  subj_9709 UUID,
  us_manual_a2 UUID,
  us_other_user UUID,
  us_staged_as UUID,
  us_normal_a2 UUID,
  us_full_level UUID,
  us_as_only UUID,
  us_archived UUID,
  as_chapter_id UUID,
  a2_chapter_id UUID,
  as_paper_id UUID,
  a2_paper_id UUID,
  as_uc_id UUID,
  a2_uc_id UUID,
  pp_id UUID,
  ps_id UUID,
  psi_id UUID,
  pending_a2_ch_mission_id UUID,
  pending_a2_pp_mission_id UUID,
  completed_a2_mission_id UUID,
  pending_as_mission_id UUID,
  result_id_1 UUID,
  result_id_2 UUID
) ON COMMIT DROP;

DO $$
DECLARE
  v_user_a UUID := '11111111-1111-4111-8111-111111111111';
  v_user_b UUID := '22222222-2222-4222-8222-222222222222';
  v_subj_9709 UUID;
  v_subj_9231 UUID;
  v_subj_9702 UUID;
  v_subj_9701 UUID;
  v_subj_9618 UUID;
  v_us_manual_a2 UUID := gen_random_uuid();
  v_us_other_user UUID := gen_random_uuid();
  v_us_staged_as UUID := gen_random_uuid();
  v_us_normal_a2 UUID := gen_random_uuid();
  v_us_full_level UUID := gen_random_uuid();
  v_us_as_only UUID := gen_random_uuid();
  v_us_archived UUID := gen_random_uuid();
  v_as_ch UUID;
  v_a2_ch UUID;
  v_as_pp UUID;
  v_a2_pp UUID;
  v_as_uc UUID := gen_random_uuid();
  v_a2_uc UUID := gen_random_uuid();
  v_pp_id UUID := gen_random_uuid();
  v_ps_id UUID := gen_random_uuid();
  v_psi_id UUID := gen_random_uuid();
  v_m_a2_ch UUID := gen_random_uuid();
  v_m_a2_pp UUID := gen_random_uuid();
  v_m_a2_done UUID := gen_random_uuid();
  v_m_as UUID := gen_random_uuid();
  v_sel JSONB;
BEGIN
  INSERT INTO auth.users (id, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, aud, role)
  VALUES
    (v_user_a, 'preview-a@example.com', 'x', '{}', '{}', NOW(), NOW(), 'authenticated', 'authenticated'),
    (v_user_b, 'preview-b@example.com', 'x', '{}', '{}', NOW(), NOW(), 'authenticated', 'authenticated')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profiles (id, email, full_name, total_xp, current_level)
  VALUES
    (v_user_a, 'preview-a@example.com', 'Student A', 250, 2),
    (v_user_b, 'preview-b@example.com', 'Student B', 100, 1)
  ON CONFLICT (id) DO NOTHING;

  SELECT id INTO v_subj_9709 FROM public.subjects WHERE code = '9709' LIMIT 1;
  SELECT id INTO v_subj_9231 FROM public.subjects WHERE code = '9231' LIMIT 1;
  SELECT id INTO v_subj_9702 FROM public.subjects WHERE code = '9702' LIMIT 1;
  SELECT id INTO v_subj_9701 FROM public.subjects WHERE code = '9701' LIMIT 1;
  SELECT id INTO v_subj_9618 FROM public.subjects WHERE code = '9618' LIMIT 1;

  SELECT id INTO v_as_pp FROM public.subject_papers WHERE subject_id = v_subj_9709 AND paper_number = 1 LIMIT 1;
  SELECT id INTO v_a2_pp FROM public.subject_papers WHERE subject_id = v_subj_9709 AND paper_number = 3 LIMIT 1;

  SELECT c.id INTO v_as_ch
  FROM public.chapters c
  JOIN public.chapter_papers cp ON cp.chapter_id = c.id
  WHERE c.subject_id = v_subj_9709 AND c.is_active = TRUE AND cp.subject_paper_id = v_as_pp
  LIMIT 1;

  SELECT c.id INTO v_a2_ch
  FROM public.chapters c
  JOIN public.chapter_papers cp ON cp.chapter_id = c.id
  WHERE c.subject_id = v_subj_9709 AND c.is_active = TRUE AND cp.subject_paper_id = v_a2_pp
  LIMIT 1;

  -- Primary manual A2 preview enrollment (9709 staged mech_stats)
  INSERT INTO public.user_subjects (
    id, user_id, subject_id, study_route, current_stage,
    a2_unlocked_at, a2_unlock_method, target_grade, exam_date, priority, is_archived
  ) VALUES (
    v_us_manual_a2, v_user_a, v_subj_9709, 'staged', 'a2',
    NOW() - INTERVAL '3 days', 'manual', 'A*', '2026-06-10', 1, FALSE
  );

  INSERT INTO public.subject_paper_selections (user_subject_id, component_name, paper_number, stage, subject_paper_id)
  SELECT v_us_manual_a2, sp.name, sp.paper_number, srp.stage, sp.id
  FROM public.subject_valid_routes svr
  JOIN public.subject_route_papers srp ON srp.route_id = svr.id
  JOIN public.subject_papers sp ON sp.id = srp.subject_paper_id
  WHERE svr.subject_id = v_subj_9709 AND svr.route = 'staged' AND svr.combination_key = 'mech_stats';

  -- Other user's manual A2 preview enrollment
  INSERT INTO public.user_subjects (
    id, user_id, subject_id, study_route, current_stage,
    a2_unlocked_at, a2_unlock_method, is_archived
  ) VALUES (
    v_us_other_user, v_user_b, v_subj_9709, 'staged', 'a2',
    NOW(), 'manual', FALSE
  );

  -- Staged AS enrollment (not in A2)
  INSERT INTO public.user_subjects (
    id, user_id, subject_id, study_route, current_stage, is_archived
  ) VALUES (
    v_us_staged_as, v_user_a, v_subj_9231, 'staged', 'as', FALSE
  );

  -- Normal transition A2 enrollment
  INSERT INTO public.user_subjects (
    id, user_id, subject_id, study_route, current_stage,
    a2_unlocked_at, a2_unlock_method, is_archived
  ) VALUES (
    v_us_normal_a2, v_user_a, v_subj_9702, 'staged', 'a2',
    NOW(), 'normal_transition', FALSE
  );

  -- Full level enrollment
  INSERT INTO public.user_subjects (
    id, user_id, subject_id, study_route, current_stage, is_archived
  ) VALUES (
    v_us_full_level, v_user_a, v_subj_9701, 'full_level', 'full', FALSE
  );

  -- AS-only enrollment
  INSERT INTO public.user_subjects (
    id, user_id, subject_id, study_route, current_stage, is_archived
  ) VALUES (
    v_us_as_only, v_user_a, v_subj_9618, 'as_only', 'as', FALSE
  );

  -- Archived manual A2 preview enrollment (owned by user_b)
  INSERT INTO public.user_subjects (
    id, user_id, subject_id, study_route, current_stage,
    a2_unlocked_at, a2_unlock_method, is_archived
  ) VALUES (
    v_us_archived, v_user_b, v_subj_9231, 'staged', 'a2',
    NOW(), 'manual', TRUE
  );

  -- User chapters (AS + A2 progress)
  INSERT INTO public.user_chapters (id, user_id, chapter_id, notes_status, confidence_level)
  VALUES
    (v_as_uc, v_user_a, v_as_ch, 'complete', 4),
    (v_a2_uc, v_user_a, v_a2_ch, 'in_progress', 3);

  -- Past paper & question attempt
  INSERT INTO public.past_papers (id, user_id, subject_id, subject_paper_id, paper_number, paper_code, year, session, stage, score_raw, score_max, attempted_at, notes)
  VALUES (v_pp_id, v_user_a, v_subj_9709, v_a2_pp, 3, '32', 2025, 'may_jun', 'a2', 61, 75, CURRENT_DATE, 'A2 paper note');

  INSERT INTO public.paper_question_attempts (paper_id, chapter_id, question_number, marks_available, marks_obtained)
  VALUES (v_pp_id, v_a2_ch, 'Q4', 10, 8);

  -- Practice session, item, and chapter mapping
  INSERT INTO public.practice_sessions (id, user_id, subject_id, stage, session_date, total_score_raw, total_score_max, subject_paper_id, paper_number, notes)
  VALUES (v_ps_id, v_user_a, v_subj_9709, 'a2', CURRENT_DATE, 14, 20, v_a2_pp, 3, 'A2 practice note');

  INSERT INTO public.practice_session_items (id, session_id, item_order, marks_obtained, marks_available, provenance_mode, notes)
  VALUES (v_psi_id, v_ps_id, 1, 14, 20, 'inherit', 'Item note');

  INSERT INTO public.practice_session_chapters (item_id, chapter_id)
  VALUES (v_psi_id, v_a2_ch);

  -- XP event
  INSERT INTO public.xp_events (user_id, event_type, xp_amount)
  VALUES (v_user_a, 'mission_complete', 50);

  -- Daily missions: pending A2 chapter, pending A2 paper, completed A2 chapter, pending AS chapter
  INSERT INTO public.daily_missions (id, user_id, title, type, target_entity_type, target_entity_id, subject_paper_id, xp_reward, status, mission_date, completed_at)
  VALUES
    (v_m_a2_ch,   v_user_a, 'A2 Chapter Mission',   'review_chapter', 'chapter', v_a2_uc,    NULL,      30, 'pending',   CURRENT_DATE, NULL),
    (v_m_a2_pp,   v_user_a, 'A2 Paper Mission',     'attempt_paper',  'subject', v_subj_9709, v_a2_pp,   50, 'pending',   CURRENT_DATE, NULL),
    (v_m_a2_done, v_user_a, 'Done A2 Mission',      'review_chapter', 'chapter', v_a2_uc,    NULL,      30, 'completed', CURRENT_DATE - 1, NOW() - INTERVAL '1 day'),
    (v_m_as,      v_user_a, 'AS Chapter Mission',   'review_chapter', 'chapter', v_as_uc,    NULL,      30, 'pending',   CURRENT_DATE, NULL);

  INSERT INTO _test_ctx VALUES (
    v_user_a, v_user_b, v_subj_9709,
    v_us_manual_a2, v_us_other_user, v_us_staged_as, v_us_normal_a2, v_us_full_level, v_us_as_only, v_us_archived,
    v_as_ch, v_a2_ch, v_as_pp, v_a2_pp, v_as_uc, v_a2_uc, v_pp_id, v_ps_id, v_psi_id,
    v_m_a2_ch, v_m_a2_pp, v_m_a2_done, v_m_as, NULL, NULL
  );
END $$;

GRANT ALL ON TABLE _test_ctx TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Unauthenticated & cross-user rejection
-- ---------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '', true);

SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), 90, 125, 'may_jun'::public.paper_session_enum, 2025, true, null) $$,
  '42501',
  NULL,
  'save_manual_a2_preview_as_result rejects unauthenticated caller'
);

SELECT throws_ok(
  $$ SELECT public.exit_manual_a2_preview((SELECT us_manual_a2 FROM _test_ctx)) $$,
  '42501',
  NULL,
  'exit_manual_a2_preview rejects unauthenticated caller'
);

-- Authenticate as user_a
SELECT set_config('request.jwt.claim.sub', (SELECT user_a::text FROM _test_ctx), true);

SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_other_user FROM _test_ctx), 90, 125, 'may_jun'::public.paper_session_enum, 2025, true, null) $$,
  '42501',
  NULL,
  'save_manual_a2_preview_as_result rejects cross-user enrollment'
);

SELECT throws_ok(
  $$ SELECT public.exit_manual_a2_preview((SELECT us_other_user FROM _test_ctx)) $$,
  '42501',
  NULL,
  'exit_manual_a2_preview rejects cross-user enrollment'
);

-- ---------------------------------------------------------------------------
-- 4. Exit manual A2 preview (before any actual AS result exists) & preservation
-- ---------------------------------------------------------------------------
SELECT lives_ok(
  $$ SELECT public.exit_manual_a2_preview((SELECT us_manual_a2 FROM _test_ctx)) $$,
  'exit_manual_a2_preview succeeds when no actual AS result exists'
);

SELECT is(
  (SELECT current_stage::text || '|' || study_route::text || '|' || COALESCE(a2_unlock_method::text, 'NULL') || '|' || COALESCE(a2_unlocked_at::text, 'NULL') || '|' || COALESCE(target_grade::text, 'NULL') || '|' || COALESCE(exam_date::text, 'NULL') || '|' || priority::text
   FROM public.user_subjects WHERE id = (SELECT us_manual_a2 FROM _test_ctx)),
  'as|staged|NULL|NULL|A*|2026-06-10|1',
  'exit_manual_a2_preview updates only stage/unlock fields and preserves route, target_grade, exam_date, priority'
);

SELECT is(
  (SELECT status::text || ':' || COALESCE(skip_reason, '') FROM public.daily_missions WHERE id = (SELECT pending_a2_ch_mission_id FROM _test_ctx)),
  'skipped:chapter_inaccessible',
  'exit_manual_a2_preview skips newly inaccessible pending A2 chapter mission'
);

SELECT is(
  (SELECT status::text || ':' || COALESCE(skip_reason, '') FROM public.daily_missions WHERE id = (SELECT pending_a2_pp_mission_id FROM _test_ctx)),
  'skipped:paper_inaccessible',
  'exit_manual_a2_preview skips newly inaccessible pending A2 paper mission'
);

SELECT is(
  (SELECT status::text FROM public.daily_missions WHERE id = (SELECT completed_a2_mission_id FROM _test_ctx)),
  'completed',
  'exit_manual_a2_preview leaves completed A2 mission unchanged'
);

SELECT is(
  (SELECT status::text FROM public.daily_missions WHERE id = (SELECT pending_as_mission_id FROM _test_ctx)),
  'pending',
  'exit_manual_a2_preview leaves accessible pending AS mission unchanged'
);

-- Preserved A2 data
SELECT is(
  (SELECT notes_status::text || ':' || confidence_level::text FROM public.user_chapters WHERE id = (SELECT a2_uc_id FROM _test_ctx)),
  'in_progress:3',
  'exit_manual_a2_preview preserves A2 user_chapters progress'
);

SELECT is(
  (SELECT count(*)::int FROM public.subject_paper_selections WHERE user_subject_id = (SELECT us_manual_a2 FROM _test_ctx)),
  4,
  'exit_manual_a2_preview preserves all subject_paper_selections'
);

SELECT is(
  (SELECT count(*)::int FROM public.past_papers WHERE id = (SELECT pp_id FROM _test_ctx)) +
  (SELECT count(*)::int FROM public.paper_question_attempts WHERE paper_id = (SELECT pp_id FROM _test_ctx)) +
  (SELECT count(*)::int FROM public.practice_sessions WHERE id = (SELECT ps_id FROM _test_ctx)) +
  (SELECT count(*)::int FROM public.practice_session_items WHERE id = (SELECT psi_id FROM _test_ctx)) +
  (SELECT count(*)::int FROM public.practice_session_chapters WHERE item_id = (SELECT psi_id FROM _test_ctx)),
  5,
  'exit_manual_a2_preview preserves A2 past_papers, question attempts, and practice session data'
);

-- Repeated exit rejected
SELECT throws_ok(
  $$ SELECT public.exit_manual_a2_preview((SELECT us_manual_a2 FROM _test_ctx)) $$,
  'P0001',
  NULL,
  'repeated exit_manual_a2_preview is rejected once back in AS'
);

-- Re-enabling manual preview through transition_to_a2 reveals preserved A2 progress
SELECT lives_ok(
  $$ SELECT public.transition_to_a2((SELECT user_a FROM _test_ctx), (SELECT us_manual_a2 FROM _test_ctx), 'manual'::public.a2_unlock_method_enum) $$,
  're-enabling manual A2 preview via transition_to_a2 succeeds'
);

SELECT is(
  (SELECT notes_status::text || ':' || confidence_level::text FROM public.user_chapters WHERE id = (SELECT a2_uc_id FROM _test_ctx)),
  'in_progress:3',
  'preserved A2 user_chapters progress remains intact after re-enabling manual preview'
);

-- ---------------------------------------------------------------------------
-- 5. Wrong route / stage / unlock method / archived enrollment rejections
-- ---------------------------------------------------------------------------
SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_staged_as FROM _test_ctx), 90, 125, 'may_jun'::public.paper_session_enum, 2025, true, null) $$,
  'P0001', NULL, 'save rejects staged AS enrollment'
);

SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_normal_a2 FROM _test_ctx), 90, 125, 'may_jun'::public.paper_session_enum, 2025, true, null) $$,
  'P0001', NULL, 'save rejects normal_transition A2 enrollment'
);

SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_full_level FROM _test_ctx), 90, 125, 'may_jun'::public.paper_session_enum, 2025, true, null) $$,
  'P0001', NULL, 'save rejects full_level enrollment'
);

SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_as_only FROM _test_ctx), 90, 125, 'may_jun'::public.paper_session_enum, 2025, true, null) $$,
  'P0001', NULL, 'save rejects as_only enrollment'
);

SELECT set_config('request.jwt.claim.sub', (SELECT user_b::text FROM _test_ctx), true);

SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_archived FROM _test_ctx), 90, 125, 'may_jun'::public.paper_session_enum, 2025, true, null) $$,
  'P0001', NULL, 'save rejects archived enrollment'
);

SELECT throws_ok(
  $$ SELECT public.exit_manual_a2_preview((SELECT us_archived FROM _test_ctx)) $$,
  'P0001', NULL, 'exit rejects archived enrollment'
);

SELECT set_config('request.jwt.claim.sub', (SELECT user_a::text FROM _test_ctx), true);

-- ---------------------------------------------------------------------------
-- 6. Validation errors on save_manual_a2_preview_as_result
-- ---------------------------------------------------------------------------
SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), -1, 125, 'may_jun'::public.paper_session_enum, 2025, true, null) $$,
  'P0002', NULL, 'rejects negative score_obtained'
);

SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), 0, 0, 'may_jun'::public.paper_session_enum, 2025, true, null) $$,
  'P0002', NULL, 'rejects zero score_maximum'
);

SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), 126, 125, 'may_jun'::public.paper_session_enum, 2025, true, null) $$,
  'P0002', NULL, 'rejects score_obtained > score_maximum'
);

SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), 90, 40000, 'may_jun'::public.paper_session_enum, 2025, true, null) $$,
  'P0002', NULL, 'rejects score_maximum exceeding SMALLINT bound'
);

SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), 90, 125, NULL, 2025, true, null) $$,
  'P0002', NULL, 'rejects partial details (NULL exam_series)'
);

SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), 90, 125, 'may_jun'::public.paper_session_enum, 1989, true, null) $$,
  'P0002', NULL, 'rejects exam_year < 1990'
);

SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), 90, 125, 'may_jun'::public.paper_session_enum, 2025, NULL, null) $$,
  'P0002', NULL, 'rejects NULL carry_forward'
);

-- ---------------------------------------------------------------------------
-- 7. Recording, repeated submission, distinct sitting, and editing by p_result_id
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_res public.subject_stage_results%ROWTYPE;
BEGIN
  SELECT * INTO v_res FROM public.save_manual_a2_preview_as_result(
    (SELECT us_manual_a2 FROM _test_ctx),
    95, 125, 'may_jun'::public.paper_session_enum, 2025, TRUE, NULL
  );
  UPDATE _test_ctx SET result_id_1 = v_res.id;
END $$;

SELECT is(
  (SELECT current_stage::text || '|' || a2_unlock_method::text FROM public.user_subjects WHERE id = (SELECT us_manual_a2 FROM _test_ctx)),
  'a2|manual',
  'recording AS result in manual A2 preview keeps enrollment in A2 and retains a2_unlock_method = manual'
);

-- Same sitting repeated submission updates without duplicate
DO $$
DECLARE
  v_res public.subject_stage_results%ROWTYPE;
BEGIN
  SELECT * INTO v_res FROM public.save_manual_a2_preview_as_result(
    (SELECT us_manual_a2 FROM _test_ctx),
    99, 125, 'may_jun'::public.paper_session_enum, 2025, TRUE, NULL
  );
  IF v_res.id != (SELECT result_id_1 FROM _test_ctx) THEN
    RAISE EXCEPTION 'Expected same row id on repeated sitting upsert';
  END IF;
END $$;

SELECT is(
  (SELECT score_obtained::int FROM public.subject_stage_results WHERE id = (SELECT result_id_1 FROM _test_ctx)),
  99,
  'same-sitting repeated submission updates existing row without creating duplicate'
);

-- Different series/year creates distinct sitting
DO $$
DECLARE
  v_res public.subject_stage_results%ROWTYPE;
BEGIN
  SELECT * INTO v_res FROM public.save_manual_a2_preview_as_result(
    (SELECT us_manual_a2 FROM _test_ctx),
    105, 125, 'oct_nov'::public.paper_session_enum, 2025, FALSE, NULL
  );
  UPDATE _test_ctx SET result_id_2 = v_res.id;
END $$;

SELECT is(
  (SELECT count(*)::int FROM public.subject_stage_results WHERE user_subject_id = (SELECT us_manual_a2 FROM _test_ctx) AND stage = 'as' AND result_type = 'actual'),
  2,
  'different series/year creates a distinct actual AS sitting'
);

-- Editing by p_result_id updates that row atomically
SELECT lives_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), 108, 125, 'oct_nov'::public.paper_session_enum, 2025, TRUE, (SELECT result_id_2 FROM _test_ctx)) $$,
  'editing by p_result_id updates owned actual AS result'
);

SELECT is(
  (SELECT score_obtained::int || ':' || carry_forward::text FROM public.subject_stage_results WHERE id = (SELECT result_id_2 FROM _test_ctx)),
  '108:true',
  'edited row reflects updated score and carry_forward'
);

-- Uniqueness collision when editing by p_result_id fails atomically without partial changes
SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), 111, 125, 'may_jun'::public.paper_session_enum, 2025, FALSE, (SELECT result_id_2 FROM _test_ctx)) $$,
  '23505',
  NULL,
  'editing by p_result_id onto an existing sitting raises unique_violation'
);

SELECT is(
  (SELECT score_obtained::int FROM public.subject_stage_results WHERE id = (SELECT result_id_2 FROM _test_ctx)),
  108,
  'failed uniqueness collision leaves target row unchanged'
);

-- Result ID belonging to another enrollment is rejected
DO $$
DECLARE
  v_foreign_res_id UUID := gen_random_uuid();
BEGIN
  RESET ROLE;
  INSERT INTO public.subject_stage_results (id, user_subject_id, stage, result_type, score_obtained, score_maximum, exam_series, exam_year, carry_forward)
  VALUES (v_foreign_res_id, (SELECT us_other_user FROM _test_ctx), 'as', 'actual', 80, 100, 'may_jun', 2025, TRUE);
  PERFORM set_config('app.foreign_res_id', v_foreign_res_id::text, true);
END $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', (SELECT user_a::text FROM _test_ctx), true);

SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), 90, 125, 'may_jun'::public.paper_session_enum, 2025, TRUE, current_setting('app.foreign_res_id')::uuid) $$,
  '42501',
  NULL,
  'rejects p_result_id belonging to another enrollment/user'
);

-- Exit rejected after actual AS result exists
SELECT throws_ok(
  $$ SELECT public.exit_manual_a2_preview((SELECT us_manual_a2 FROM _test_ctx)) $$,
  'P0001',
  NULL,
  'exit_manual_a2_preview is rejected once an actual AS result exists'
);

-- ---------------------------------------------------------------------------
-- 7b. Explicit carry-forward validation & atomic edit preservation tests
-- ---------------------------------------------------------------------------
-- Wrong carried series ('feb_mar' not published for 9709 mech_stats)
SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), 90, 125, 'feb_mar'::public.paper_session_enum, 2025, TRUE, NULL) $$,
  'P0003',
  NULL,
  'carry_forward = true rejects unpublished exam series (feb_mar)'
);

-- Wrong carried year (2024 not published for 9709 mech_stats)
SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), 90, 125, 'may_jun'::public.paper_session_enum, 2024, TRUE, NULL) $$,
  'P0003',
  NULL,
  'carry_forward = true rejects unpublished exam year (2024)'
);

-- Wrong maximum mark (100 != 125 for 9709 mech_stats may_jun 2025)
SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), 90, 100, 'may_jun'::public.paper_session_enum, 2025, TRUE, NULL) $$,
  'P0002',
  NULL,
  'carry_forward = true rejects mismatched score_maximum (100 vs 125)'
);

-- Wrong maximum mark belonging to another subject/route (e.g. 130 from 9701/9702 on 9709)
SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), 90, 130, 'may_jun'::public.paper_session_enum, 2025, TRUE, NULL) $$,
  'P0002',
  NULL,
  'carry_forward = true rejects maximum mark belonging to another route/subject (130 vs 125)'
);

-- carry_forward = false remains valid even without published carry-forward evidence
SELECT lives_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), 80, 100, 'feb_mar'::public.paper_session_enum, 2024, FALSE, NULL) $$,
  'carry_forward = false remains valid without published carry-forward evidence'
);

-- Editing an existing result into an invalid carry-forward combination fails atomically
SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), 77, 100, 'may_jun'::public.paper_session_enum, 2025, TRUE, (SELECT result_id_1 FROM _test_ctx)) $$,
  'P0002',
  NULL,
  'editing existing result into invalid carry-forward maximum is rejected'
);

SELECT is(
  (SELECT score_obtained::int || '/' || score_maximum::int || ':' || carry_forward::text
   FROM public.subject_stage_results WHERE id = (SELECT result_id_1 FROM _test_ctx)),
  '99/125:true',
  'failed carry-forward edit atomically preserves previous row values'
);

-- Unresolved staged route (empty paper selections) rejects carry_forward = true, allows carry_forward = false
SAVEPOINT sp_unresolved_route;
RESET ROLE;
DELETE FROM public.subject_paper_selections WHERE user_subject_id = (SELECT us_manual_a2 FROM _test_ctx);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', (SELECT user_a::text FROM _test_ctx), true);

SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), 95, 125, 'may_jun'::public.paper_session_enum, 2025, TRUE, NULL) $$,
  'P0003',
  NULL,
  'carry_forward = true rejects enrollment without resolved staged paper selections'
);

SELECT lives_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), 95, 125, 'may_jun'::public.paper_session_enum, 2025, FALSE, NULL) $$,
  'carry_forward = false succeeds even when staged route paper selections are unresolved'
);
ROLLBACK TO SAVEPOINT sp_unresolved_route;

-- Deactivating published evidence causes carry_forward = true to fail closed
SAVEPOINT sp_no_published_mapping;
RESET ROLE;
UPDATE public.grade_threshold_carry_forward_evidence_documents
SET is_active = FALSE
WHERE id = '00000036-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', (SELECT user_a::text FROM _test_ctx), true);

SELECT throws_ok(
  $$ SELECT public.save_manual_a2_preview_as_result((SELECT us_manual_a2 FROM _test_ctx), 95, 125, 'may_jun'::public.paper_session_enum, 2025, TRUE, NULL) $$,
  'P0003',
  NULL,
  'carry_forward = true rejects when no published carry-forward mapping exists for the route'
);
ROLLBACK TO SAVEPOINT sp_no_published_mapping;

-- ---------------------------------------------------------------------------
-- 8. All 5 subjects & all 8 staged routes with real paper selections & evidence
-- ---------------------------------------------------------------------------
SELECT is(
  (
    WITH route_tests AS (
      SELECT
        svr.id AS route_id,
        svr.subject_id,
        svr.combination_key
      FROM public.subject_valid_routes svr
      WHERE svr.route = 'staged'
    )
    SELECT count(*)::int FROM route_tests
  ),
  8,
  'all 8 staged routes across the 5 MVP subjects exist in subject_valid_routes'
);

DO $$
DECLARE
  r RECORD;
  v_us_id UUID;
  v_res public.subject_stage_results%ROWTYPE;
  v_exited public.user_subjects%ROWTYPE;
  v_cf_series public.paper_session_enum;
  v_cf_year INTEGER;
  v_cf_max INTEGER;
  v_rejected BOOLEAN;
BEGIN
  RESET ROLE;
  FOR r IN
    SELECT svr.id AS route_id, svr.subject_id, svr.combination_key
    FROM public.subject_valid_routes svr
    WHERE svr.route = 'staged'
  LOOP
    INSERT INTO public.user_subjects (
      id, user_id, subject_id, study_route, current_stage,
      a2_unlocked_at, a2_unlock_method, is_archived
    ) VALUES (
      gen_random_uuid(), '22222222-2222-4222-8222-222222222222', r.subject_id, 'staged', 'a2',
      NOW(), 'manual', FALSE
    )
    ON CONFLICT (user_id, subject_id) DO UPDATE
      SET study_route = 'staged',
          current_stage = 'a2',
          a2_unlocked_at = NOW(),
          a2_unlock_method = 'manual',
          is_archived = FALSE
    RETURNING id INTO v_us_id;

    DELETE FROM public.subject_stage_results WHERE user_subject_id = v_us_id;
    DELETE FROM public.subject_paper_selections WHERE user_subject_id = v_us_id;

    -- Install exact paper selections for this staged route
    INSERT INTO public.subject_paper_selections (user_subject_id, component_name, paper_number, stage, subject_paper_id)
    SELECT v_us_id, sp.name, sp.paper_number, srp.stage, sp.id
    FROM public.subject_route_papers srp
    JOIN public.subject_papers sp ON sp.id = srp.subject_paper_id
    WHERE srp.route_id = r.route_id;

    -- Resolve an actual published carry-forward sitting and official maximum for this exact route
    SELECT
      CASE m.carried_exam_series
        WHEN 'march' THEN 'feb_mar'::public.paper_session_enum
        WHEN 'june' THEN 'may_jun'::public.paper_session_enum
        WHEN 'november' THEN 'oct_nov'::public.paper_session_enum
      END,
      m.carried_exam_year,
      t.maximum_mark
    INTO v_cf_series, v_cf_year, v_cf_max
    FROM public.published_grade_threshold_carry_forward_mappings m
    JOIN public.grade_threshold_combinations c ON c.id = m.combination_id
    JOIN public.grade_threshold_combination_tokens t
           ON t.id = m.token_id
          AND t.combination_id = c.id
          AND t.token_kind = 'carry_forward'
          AND t.stage = 'as'
    WHERE m.atlas_route_id = r.route_id
      AND c.planner_eligibility = 'eligible'
      AND t.maximum_mark IS NOT NULL
      AND t.maximum_mark > 0
    ORDER BY m.carried_exam_year DESC, m.carried_exam_series ASC
    LIMIT 1;

    IF v_cf_series IS NULL OR v_cf_year IS NULL OR v_cf_max IS NULL THEN
      RAISE EXCEPTION 'Missing published carry-forward evidence for staged route %', r.combination_key;
    END IF;

    PERFORM set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
    EXECUTE 'SET LOCAL ROLE authenticated';

    -- Test exit on clean manual preview
    SELECT * INTO v_exited FROM public.exit_manual_a2_preview(v_us_id);
    IF v_exited.current_stage != 'as' OR v_exited.a2_unlock_method IS NOT NULL THEN
      RAISE EXCEPTION 'Exit failed for staged route %', r.combination_key;
    END IF;

    -- Re-unlock manually
    PERFORM public.transition_to_a2('22222222-2222-4222-8222-222222222222', v_us_id, 'manual'::public.a2_unlock_method_enum);

    -- Verify invalid carry-forward max is rejected for this real route
    v_rejected := FALSE;
    BEGIN
      PERFORM public.save_manual_a2_preview_as_result(
        v_us_id, 50, v_cf_max + 1, v_cf_series, v_cf_year, TRUE, NULL
      );
    EXCEPTION WHEN SQLSTATE 'P0002' THEN
      v_rejected := TRUE;
    END;
    IF NOT v_rejected THEN
      RAISE EXCEPTION 'Expected invalid carry-forward max to be rejected for route %', r.combination_key;
    END IF;

    -- Verify valid route-specific carry-forward save succeeds
    SELECT * INTO v_res FROM public.save_manual_a2_preview_as_result(
      v_us_id, LEAST(88, v_cf_max), v_cf_max, v_cf_series, v_cf_year, TRUE, NULL
    );
    IF v_res.score_maximum != v_cf_max OR v_res.carry_forward IS NOT TRUE THEN
      RAISE EXCEPTION 'Valid carry-forward save failed for staged route %', r.combination_key;
    END IF;

    RESET ROLE;
  END LOOP;
END $$;

SELECT pass('exit, invalid carry-forward rejection, and valid carry-forward save succeed across all 5 subjects and all 8 real staged routes');

SELECT * FROM finish();
ROLLBACK;
