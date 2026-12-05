-- pgTAP Test Suite: Migration 041 A2 Relock Guard, Manual AS Result Deletion,
-- and Official Carry-Forward Maximum Enforcement in transition_to_a2.
-- Runs strictly inside a rolled-back transaction against disposable local PostgreSQL.

BEGIN;

SELECT plan(34);

-- Seed two test users
INSERT INTO auth.users (id, email)
VALUES
  ('aaaaaaaa-1111-4111-8111-111111111111', 'pgtap_a@example.com'),
  ('bbbbbbbb-2222-4222-8222-222222222222', 'pgtap_b@example.com'),
  ('cccccccc-3333-4333-8333-333333333333', 'pgtap_c@example.com'),
  ('dddddddd-4444-4444-8444-444444444444', 'pgtap_d@example.com')
ON CONFLICT DO NOTHING;

INSERT INTO public.profiles (id, email, username)
VALUES
  ('aaaaaaaa-1111-4111-8111-111111111111', 'pgtap_a@example.com', 'pgtap_a'),
  ('bbbbbbbb-2222-4222-8222-222222222222', 'pgtap_b@example.com', 'pgtap_b'),
  ('cccccccc-3333-4333-8333-333333333333', 'pgtap_c@example.com', 'pgtap_c'),
  ('dddddddd-4444-4444-8444-444444444444', 'pgtap_d@example.com', 'pgtap_d')
ON CONFLICT DO NOTHING;

-- 1. Function grants & direct table DELETE denial
SELECT ok(
  has_function_privilege('authenticated', 'public.delete_manual_a2_preview_as_result(uuid, uuid)', 'EXECUTE'),
  'authenticated has EXECUTE on delete_manual_a2_preview_as_result'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.delete_manual_a2_preview_as_result(uuid, uuid)', 'EXECUTE'),
  'anon does not have EXECUTE on delete_manual_a2_preview_as_result'
);

SELECT ok(
  NOT has_table_privilege('authenticated', 'public.subject_stage_results', 'DELETE'),
  'authenticated does not have direct DELETE on subject_stage_results'
);

-- Seed enrollments for user A across all 5 subjects
DO $$
DECLARE
  v_a UUID := 'aaaaaaaa-1111-4111-8111-111111111111';
  v_c UUID := 'cccccccc-3333-4333-8333-333333333333';
  v_d UUID := 'dddddddd-4444-4444-8444-444444444444';
  v_s9709 UUID; v_s9231 UUID; v_s9701 UUID; v_s9702 UUID; v_s9618 UUID;
  v_us_9709 UUID := '10000000-0000-4000-8000-000000000001';
  v_us_9231 UUID := '10000000-0000-4000-8000-000000000002';
  v_us_9701 UUID := '10000000-0000-4000-8000-000000000003';
  v_us_9702 UUID := '10000000-0000-4000-8000-000000000004';
  v_us_9618 UUID := '10000000-0000-4000-8000-000000000005';
  v_us_arch UUID := '10000000-0000-4000-8000-000000000006';
  v_us_asonly UUID := '10000000-0000-4000-8000-000000000007';
BEGIN
  SELECT id INTO v_s9709 FROM public.subjects WHERE code = '9709';
  SELECT id INTO v_s9231 FROM public.subjects WHERE code = '9231';
  SELECT id INTO v_s9701 FROM public.subjects WHERE code = '9701';
  SELECT id INTO v_s9702 FROM public.subjects WHERE code = '9702';
  SELECT id INTO v_s9618 FROM public.subjects WHERE code = '9618';

  INSERT INTO public.user_subjects (id, user_id, subject_id, study_route, current_stage, is_archived)
  VALUES
    (v_us_9709, v_a, v_s9709, 'staged', 'as', FALSE),
    (v_us_9231, v_a, v_s9231, 'staged', 'as', FALSE),
    (v_us_9701, v_a, v_s9701, 'staged', 'as', FALSE),
    (v_us_9702, v_a, v_s9702, 'staged', 'as', FALSE),
    (v_us_9618, v_a, v_s9618, 'staged', 'as', FALSE),
    (v_us_arch, v_c, v_s9709, 'staged', 'as', TRUE),
    (v_us_asonly, v_d, v_s9709, 'as_only', 'as', FALSE);

  UPDATE public.user_subjects
  SET current_stage = 'a2', a2_unlock_method = 'manual', a2_unlocked_at = NOW()
  WHERE id = v_us_arch;

  -- Paper selections for staged routes
  INSERT INTO public.subject_paper_selections (user_subject_id, component_name, paper_number, stage, subject_paper_id)
  SELECT v_us_9709, sp.name, sp.paper_number, CASE WHEN sp.paper_number IN (1,5) THEN 'as' ELSE 'a2' END, sp.id
  FROM public.subject_papers sp WHERE sp.subject_id = v_s9709 AND sp.paper_number IN (1,5,3,4);

  INSERT INTO public.subject_paper_selections (user_subject_id, component_name, paper_number, stage, subject_paper_id)
  SELECT v_us_9231, sp.name, sp.paper_number, CASE WHEN sp.paper_number IN (1,3) THEN 'as' ELSE 'a2' END, sp.id
  FROM public.subject_papers sp WHERE sp.subject_id = v_s9231 AND sp.paper_number IN (1,3,2,4);

  INSERT INTO public.subject_paper_selections (user_subject_id, component_name, paper_number, stage, subject_paper_id)
  SELECT v_us_9701, sp.name, sp.paper_number, CASE WHEN sp.paper_number IN (1,2,3) THEN 'as' ELSE 'a2' END, sp.id
  FROM public.subject_papers sp WHERE sp.subject_id = v_s9701 AND sp.paper_number IN (1,2,3,4,5);

  INSERT INTO public.subject_paper_selections (user_subject_id, component_name, paper_number, stage, subject_paper_id)
  SELECT v_us_9702, sp.name, sp.paper_number, CASE WHEN sp.paper_number IN (1,2,3) THEN 'as' ELSE 'a2' END, sp.id
  FROM public.subject_papers sp WHERE sp.subject_id = v_s9702 AND sp.paper_number IN (1,2,3,4,5);

  INSERT INTO public.subject_paper_selections (user_subject_id, component_name, paper_number, stage, subject_paper_id)
  SELECT v_us_9618, sp.name, sp.paper_number, CASE WHEN sp.paper_number IN (1,2) THEN 'as' ELSE 'a2' END, sp.id
  FROM public.subject_papers sp WHERE sp.subject_id = v_s9618 AND sp.paper_number IN (1,2,3,4);

  -- AS-only paper selections (P1 + P5)
  INSERT INTO public.subject_paper_selections (user_subject_id, component_name, paper_number, stage, subject_paper_id)
  SELECT v_us_asonly, sp.name, sp.paper_number, 'as', sp.id
  FROM public.subject_papers sp WHERE sp.subject_id = v_s9709 AND sp.paper_number IN (1,5);

  -- Seed an archived actual row and a forecast row for negative deletion tests
  INSERT INTO public.subject_stage_results (id, user_subject_id, stage, result_type, score_obtained, score_maximum, exam_series, exam_year, carry_forward)
  VALUES
    ('20000000-0000-4000-8000-000000000001', v_us_arch, 'as', 'actual', 80, 125, 'may_jun', 2025, FALSE),
    ('20000000-0000-4000-8000-000000000002', v_us_9709, 'as', 'forecast', 88, 125, 'may_jun', 2025, FALSE);
END $$;

-- Act as user A
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-1111-4111-8111-111111111111', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);

-- 4. transition_to_a2 rejects wrong maximum (100 instead of 125) on normal_transition
SELECT throws_ok(
  $$SELECT public.transition_to_a2('aaaaaaaa-1111-4111-8111-111111111111', '10000000-0000-4000-8000-000000000001', 'normal_transition', 'actual', 90::smallint, 100::smallint, 'may_jun', 2025::smallint, TRUE, NULL)$$,
  'P0002',
  NULL,
  'normal_transition rejects wrong score_maximum when carry_forward=TRUE'
);

-- 5. Atomicity: 9709 enrollment remains in AS with 0 stage results after failed transition_to_a2
SELECT is(
  (SELECT current_stage::text FROM public.user_subjects WHERE id = '10000000-0000-4000-8000-000000000001'),
  'as',
  'Failed transition_to_a2 preserves current_stage=as'
);

-- 6. transition_to_a2 rejects unmatched March sitting when carry_forward=TRUE
SELECT throws_ok(
  $$SELECT public.transition_to_a2('aaaaaaaa-1111-4111-8111-111111111111', '10000000-0000-4000-8000-000000000001', 'normal_transition', 'actual', 90::smallint, 125::smallint, 'feb_mar', 2025::smallint, TRUE, NULL)$$,
  'P0003',
  NULL,
  'normal_transition rejects unmatched March sitting when carry_forward=TRUE'
);

-- 7. transition_to_a2 rejects wrong maximum on manual-with-result (as_only -> staged)
SELECT set_config('request.jwt.claim.sub', 'dddddddd-4444-4444-8444-444444444444', true);
SELECT throws_ok(
  $$SELECT public.transition_to_a2('dddddddd-4444-4444-8444-444444444444', '10000000-0000-4000-8000-000000000007', 'manual', 'actual', 90::smallint, 100::smallint, 'may_jun', 2025::smallint, TRUE, NULL)$$,
  'P0002',
  NULL,
  'manual-with-result as_only->staged rejects wrong maximum 100'
);
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-1111-4111-8111-111111111111', true);

-- 8. All 5 subject official maxima succeed with carry_forward=TRUE
-- 9709: 125 (manual unlock on 0001, then record two sittings)
SELECT lives_ok(
  $$SELECT public.transition_to_a2('aaaaaaaa-1111-4111-8111-111111111111', '10000000-0000-4000-8000-000000000001', 'manual', 'actual', 90::smallint, 125::smallint, 'may_jun', 2025::smallint, TRUE, NULL)$$,
  '9709 accepts official max 125'
);
SELECT lives_ok(
  $$SELECT public.transition_to_a2('aaaaaaaa-1111-4111-8111-111111111111', '10000000-0000-4000-8000-000000000002', 'normal_transition', 'actual', 95::smallint, 125::smallint, 'may_jun', 2025::smallint, TRUE, NULL)$$,
  '9231 accepts official max 125'
);
SELECT lives_ok(
  $$SELECT public.transition_to_a2('aaaaaaaa-1111-4111-8111-111111111111', '10000000-0000-4000-8000-000000000003', 'normal_transition', 'actual', 100::smallint, 130::smallint, 'may_jun', 2025::smallint, TRUE, NULL)$$,
  '9701 accepts official max 130'
);
SELECT lives_ok(
  $$SELECT public.transition_to_a2('aaaaaaaa-1111-4111-8111-111111111111', '10000000-0000-4000-8000-000000000004', 'normal_transition', 'actual', 105::smallint, 130::smallint, 'may_jun', 2025::smallint, TRUE, NULL)$$,
  '9702 accepts official max 130'
);
SELECT lives_ok(
  $$SELECT public.transition_to_a2('aaaaaaaa-1111-4111-8111-111111111111', '10000000-0000-4000-8000-000000000005', 'normal_transition', 'actual', 115::smallint, 150::smallint, 'may_jun', 2025::smallint, TRUE, NULL)$$,
  '9618 accepts official max 150'
);

-- 13. Route downgrade to as_only rejected for manual A2 with actual AS result
SELECT throws_ok(
  $$SELECT public.configure_subject_route('aaaaaaaa-1111-4111-8111-111111111111', '10000000-0000-4000-8000-000000000001', 'as_only', '[{"component_name":"Pure Mathematics 1","paper_number":1,"stage":"as"},{"component_name":"Probability & Statistics 1","paper_number":5,"stage":"as"}]'::jsonb)$$,
  'P0001',
  NULL,
  'configure_subject_route rejects as_only downgrade when actual AS result exists (manual A2)'
);

-- 14. Route downgrade to as_only rejected for normal_transition A2
SELECT throws_ok(
  $$SELECT public.configure_subject_route('aaaaaaaa-1111-4111-8111-111111111111', '10000000-0000-4000-8000-000000000002', 'as_only', '[{"component_name":"Further Pure Mathematics 1","paper_number":1,"stage":"as"}]'::jsonb)$$,
  'P0001',
  NULL,
  'configure_subject_route rejects as_only downgrade for normal_transition A2'
);

-- 15. State preserved after rejected route downgrade
SELECT is(
  (SELECT current_stage::text || ':' || a2_unlock_method::text FROM public.user_subjects WHERE id = '10000000-0000-4000-8000-000000000001'),
  'a2:manual',
  'Rejected route downgrade preserves current_stage=a2 and a2_unlock_method=manual'
);

-- Add a second actual sitting on 9709 manual A2 (Nov 2025)
SELECT lives_ok(
  $$SELECT public.save_manual_a2_preview_as_result('10000000-0000-4000-8000-000000000001', 96, 125, 'oct_nov', 2025, TRUE, NULL)$$,
  'Second sitting (Nov 2025) saved on manual A2'
);

-- 17. Delete normal_transition actual result is rejected
SELECT throws_ok(
  $$SELECT public.delete_manual_a2_preview_as_result('10000000-0000-4000-8000-000000000002', (SELECT id FROM public.subject_stage_results WHERE user_subject_id = '10000000-0000-4000-8000-000000000002' LIMIT 1))$$,
  'P0001',
  NULL,
  'Cannot delete normal_transition actual AS result'
);

-- 18. Delete archived enrollment result is rejected
SELECT set_config('request.jwt.claim.sub', 'cccccccc-3333-4333-8333-333333333333', true);
SELECT throws_ok(
  $$SELECT public.delete_manual_a2_preview_as_result('10000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000001')$$,
  'P0001',
  NULL,
  'Cannot delete AS result for archived enrollment'
);

-- 19. Delete cross-user result is rejected
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-2222-4222-8222-222222222222', true);
SELECT throws_ok(
  $$SELECT public.delete_manual_a2_preview_as_result('10000000-0000-4000-8000-000000000001', (SELECT id FROM public.subject_stage_results WHERE user_subject_id = '10000000-0000-4000-8000-000000000001' AND exam_series = 'oct_nov'))$$,
  '42501',
  NULL,
  'Cross-user delete is rejected with 42501'
);

-- Back to user A: delete one of two sittings, preserve the other
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-1111-4111-8111-111111111111', true);
SELECT lives_ok(
  $$SELECT public.delete_manual_a2_preview_as_result('10000000-0000-4000-8000-000000000001', (SELECT id FROM public.subject_stage_results WHERE user_subject_id = '10000000-0000-4000-8000-000000000001' AND exam_series = 'oct_nov'))$$,
  'Deleting one of multiple sittings succeeds'
);

SELECT is(
  (SELECT count(*)::int FROM public.subject_stage_results WHERE user_subject_id = '10000000-0000-4000-8000-000000000001' AND result_type = 'actual'),
  1,
  'Other actual sitting (May/Jun 2025) is preserved'
);

-- 22. Delete final sitting, then exit_manual_a2_preview succeeds
SELECT lives_ok(
  $$SELECT public.delete_manual_a2_preview_as_result('10000000-0000-4000-8000-000000000001', (SELECT id FROM public.subject_stage_results WHERE user_subject_id = '10000000-0000-4000-8000-000000000001' AND result_type = 'actual' AND exam_series = 'may_jun'))$$,
  'Deleting final actual sitting succeeds'
);

SELECT is(
  (SELECT current_stage::text FROM public.exit_manual_a2_preview('10000000-0000-4000-8000-000000000001')),
  'as',
  'exit_manual_a2_preview succeeds after final actual sitting is deleted'
);

-- 24. Additional boundary & state-matrix assertions
-- Forecast result cannot be deleted via delete_manual_a2_preview_as_result
SELECT lives_ok(
  $$SELECT public.transition_to_a2('aaaaaaaa-1111-4111-8111-111111111111', '10000000-0000-4000-8000-000000000001', 'manual', NULL, NULL, NULL, NULL, NULL, FALSE, NULL)$$,
  'Re-unlock manual A2 for negative deletion checks'
);

SELECT throws_ok(
  $$SELECT public.delete_manual_a2_preview_as_result('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002')$$,
  'P0001',
  NULL,
  'Forecast result cannot be deleted via delete_manual_a2_preview_as_result'
);

-- Nonexistent result ID is rejected
SELECT throws_ok(
  $$SELECT public.delete_manual_a2_preview_as_result('10000000-0000-4000-8000-000000000001', '99999999-9999-4999-8999-999999999999')$$,
  '42501',
  NULL,
  'Nonexistent result ID is rejected'
);

-- Valid staged->staged route change preserves A2 stage and unlock method
SELECT lives_ok(
  $$SELECT public.configure_subject_route('aaaaaaaa-1111-4111-8111-111111111111', '10000000-0000-4000-8000-000000000001', 'staged', '[{"component_name":"Pure Mathematics 1","paper_number":1,"stage":"as"},{"component_name":"Probability & Statistics 1","paper_number":5,"stage":"as"},{"component_name":"Pure Mathematics 3","paper_number":3,"stage":"a2"},{"component_name":"Probability & Statistics 2","paper_number":6,"stage":"a2"}]'::jsonb)$$,
  'Valid staged->staged route change succeeds'
);

SELECT is(
  (SELECT current_stage::text || ':' || a2_unlock_method::text FROM public.user_subjects WHERE id = '10000000-0000-4000-8000-000000000001'),
  'a2:manual',
  'Valid staged->staged route change preserves current_stage=a2 and a2_unlock_method=manual'
);

-- Carry-forward with forecast result is rejected in transition_to_a2
SELECT set_config('request.jwt.claim.sub', 'dddddddd-4444-4444-8444-444444444444', true);
SELECT throws_ok(
  $$SELECT public.transition_to_a2('dddddddd-4444-4444-8444-444444444444', '10000000-0000-4000-8000-000000000007', 'manual', 'forecast', 90::smallint, 125::smallint, 'may_jun', 2025::smallint, TRUE, NULL)$$,
  'P0002',
  NULL,
  'transition_to_a2 rejects carry_forward=TRUE with forecast result_type'
);

-- Score obtained > score maximum rejected atomically
SELECT throws_ok(
  $$SELECT public.transition_to_a2('dddddddd-4444-4444-8444-444444444444', '10000000-0000-4000-8000-000000000007', 'manual', 'actual', 130::smallint, 125::smallint, 'may_jun', 2025::smallint, TRUE, NULL)$$,
  'P0002',
  NULL,
  'transition_to_a2 rejects score_obtained > score_maximum'
);

-- Unsupported year (2024) rejected when carry_forward=TRUE
SELECT throws_ok(
  $$SELECT public.transition_to_a2('dddddddd-4444-4444-8444-444444444444', '10000000-0000-4000-8000-000000000007', 'manual', 'actual', 90::smallint, 125::smallint, 'may_jun', 2024::smallint, TRUE, NULL)$$,
  'P0003',
  NULL,
  'transition_to_a2 rejects unsupported exam year when carry_forward=TRUE'
);

-- Atomicity: as_only enrollment remains unchanged after rejected transitions
SELECT is(
  (SELECT study_route::text || ':' || current_stage::text FROM public.user_subjects WHERE id = '10000000-0000-4000-8000-000000000007'),
  'as_only:as',
  'Rejected transitions leave study_route=as_only and current_stage=as unchanged'
);

-- Carry-forward=FALSE permits user-entered maximum (e.g. 100) on as_only->staged
SELECT lives_ok(
  $$SELECT public.transition_to_a2('dddddddd-4444-4444-8444-444444444444', '10000000-0000-4000-8000-000000000007', 'manual', 'actual', 80::smallint, 100::smallint, 'may_jun', 2025::smallint, FALSE, NULL)$$,
  'transition_to_a2 with carry_forward=FALSE permits user-entered maximum 100'
);

SELECT is(
  (SELECT score_obtained || '/' || score_maximum || ':' || carry_forward::text FROM public.subject_stage_results WHERE user_subject_id = '10000000-0000-4000-8000-000000000007'),
  '80/100:false',
  'Persisted stage result reflects 80/100 with carry_forward=false'
);

SELECT * FROM finish();
ROLLBACK;
