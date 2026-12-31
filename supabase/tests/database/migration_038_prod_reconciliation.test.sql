-- pgTAP Regression Suite: Migration 038 Reconciliation & 040/041 Role-Separated Guards
-- Runs strictly inside a rolled-back transaction against disposable local PostgreSQL
-- with Migrations 000–041 applied.

BEGIN;

SELECT plan(12);

-- 1. Canonical June 2026 scoped counts (2674 rows across 11 catalogue tables)
SELECT is(
  (
    (SELECT count(*)::int FROM public.grade_threshold_import_runs WHERE id = '00000000-0000-4000-8000-000000000010') +
    (SELECT count(*)::int FROM public.grade_threshold_publications WHERE import_run_id = '00000000-0000-4000-8000-000000000010') +
    (SELECT count(*)::int FROM public.grade_threshold_weighting_sources WHERE id IN ('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000032','00000000-0000-4000-8000-000000000033','00000000-0000-4000-8000-000000000034','00000000-0000-4000-8000-000000000035')) +
    (SELECT count(*)::int FROM public.grade_threshold_weighting_entries WHERE weighting_source_id IN ('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000032','00000000-0000-4000-8000-000000000033','00000000-0000-4000-8000-000000000034','00000000-0000-4000-8000-000000000035')) +
    (SELECT count(*)::int FROM public.grade_threshold_component_variants WHERE publication_id IN (SELECT id FROM public.grade_threshold_publications WHERE import_run_id = '00000000-0000-4000-8000-000000000010')) +
    (SELECT count(*)::int FROM public.grade_threshold_component_marks WHERE component_variant_id IN (SELECT id FROM public.grade_threshold_component_variants WHERE publication_id IN (SELECT id FROM public.grade_threshold_publications WHERE import_run_id = '00000000-0000-4000-8000-000000000010'))) +
    (SELECT count(*)::int FROM public.grade_threshold_variant_benchmark_groups WHERE publication_id = '00000000-0000-4000-8000-000000000023' AND component_grade = 'A') +
    (SELECT count(*)::int FROM public.grade_threshold_variant_benchmark_members WHERE group_id IN (SELECT id FROM public.grade_threshold_variant_benchmark_groups WHERE publication_id = '00000000-0000-4000-8000-000000000023' AND component_grade = 'A')) +
    (SELECT count(*)::int FROM public.grade_threshold_combinations WHERE publication_id IN (SELECT id FROM public.grade_threshold_publications WHERE import_run_id = '00000000-0000-4000-8000-000000000010')) +
    (SELECT count(*)::int FROM public.grade_threshold_combination_tokens WHERE combination_id IN (SELECT id FROM public.grade_threshold_combinations WHERE publication_id IN (SELECT id FROM public.grade_threshold_publications WHERE import_run_id = '00000000-0000-4000-8000-000000000010'))) +
    (SELECT count(*)::int FROM public.grade_threshold_combination_marks WHERE combination_id IN (SELECT id FROM public.grade_threshold_combinations WHERE publication_id IN (SELECT id FROM public.grade_threshold_publications WHERE import_run_id = '00000000-0000-4000-8000-000000000010')))
  ),
  2674,
  'Canonical scoped June 2026 catalogue contains exactly 2674 rows'
);

-- 2. Zone 5 post-039 activation invariants (20 mappings, 20 links, 20 eligible staged across 8 routes, 76 unreviewed)
SELECT is(
  (SELECT count(*)::int FROM public.grade_threshold_carry_forward_source_mappings WHERE evidence_status = 'confirmed'),
  20,
  'Exactly 20 confirmed Zone 5 mappings exist'
);

SELECT is(
  (SELECT count(*)::int FROM public.grade_threshold_combination_carry_forward_links),
  20,
  'Exactly 20 carry-forward bridge links exist'
);

SELECT is(
  (SELECT count(*)::int FROM public.grade_threshold_combinations WHERE route_type = 'staged' AND planner_eligibility = 'eligible'),
  20,
  'Exactly 20 eligible staged combinations exist'
);

SELECT is(
  (SELECT count(DISTINCT atlas_route_id)::int FROM public.grade_threshold_combinations WHERE id IN (SELECT combination_id FROM public.grade_threshold_combination_carry_forward_links)),
  8,
  'Eligible Zone 5 staged combinations span exactly 8 Atlas staged routes'
);

SELECT is(
  (SELECT count(*)::int FROM public.grade_threshold_combinations WHERE route_type = 'staged' AND planner_eligibility = 'unreviewed'),
  76,
  'Remaining 76 non-Zone-5 staged combinations stay unreviewed'
);

-- 3. Weighting entry immutability trigger is enabled
SELECT is(
  (SELECT tgenabled::text FROM pg_trigger WHERE tgname = 'prevent_grade_threshold_weighting_entry_mutation'),
  'O',
  'Weighting entry immutability trigger is enabled'
);

-- 4. Setup synthetic user/enrollment fixtures as postgres, then test 040/041 RPCs under authenticated & anon
DO $$
DECLARE
  v_uid UUID := '11111111-1111-4111-8111-111111111111';
  v_other UUID := '99999999-9999-4999-8999-999999999999';
  v_subj UUID;
  v_us_id UUID := '22222222-2222-4222-8222-222222222222';
  v_route UUID;
BEGIN
  SELECT id INTO v_subj FROM public.subjects WHERE code = '9709';
  INSERT INTO auth.users (id, email) VALUES (v_uid, 'm038-test@example.test'), (v_other, 'm038-other@example.test') ON CONFLICT DO NOTHING;
  INSERT INTO public.profiles (id, email, full_name, timezone) VALUES (v_uid, 'm038-test@example.test', 'Test User', 'Asia/Singapore'), (v_other, 'm038-other@example.test', 'Other User', 'Asia/Singapore') ON CONFLICT DO NOTHING;
  SELECT id INTO v_route FROM public.subject_valid_routes WHERE subject_id = v_subj AND route = 'staged' AND combination_key = 'mech_stats';
  INSERT INTO public.user_subjects (id, user_id, subject_id, study_route, current_stage, a2_unlock_method, a2_unlocked_at)
  VALUES (v_us_id, v_uid, v_subj, 'staged', 'a2', 'manual', NOW()) ON CONFLICT DO NOTHING;
  DELETE FROM public.subject_paper_selections WHERE user_subject_id = v_us_id;
  INSERT INTO public.subject_paper_selections (user_subject_id, subject_paper_id, component_name, paper_number, stage)
  SELECT v_us_id, srp.subject_paper_id, sp.name, sp.paper_number, srp.stage
  FROM public.subject_route_papers srp JOIN public.subject_papers sp ON sp.id = srp.subject_paper_id
  WHERE srp.route_id = v_route;
END $$;

DO $$
DECLARE
  v_uid UUID := '11111111-1111-4111-8111-111111111111';
  v_other UUID := '99999999-9999-4999-8999-999999999999';
  v_us_id UUID := '22222222-2222-4222-8222-222222222222';
  v_res public.subject_stage_results;
  v_rejected BOOLEAN;
  v_state TEXT;
  v_msg TEXT;
  v_stage TEXT;
BEGIN
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub', v_uid::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);

  IF current_user <> 'authenticated' OR auth.uid() IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Role/JWT mismatch: current_user=%, auth.uid()=%', current_user, auth.uid();
  END IF;

  SELECT * INTO v_res FROM public.save_manual_a2_preview_as_result(v_us_id, 90, 125, 'may_jun', 2025, true, NULL);

  -- Relock guard
  v_rejected := FALSE; v_state := NULL; v_msg := NULL;
  BEGIN
    PERFORM public.configure_subject_route(v_uid, v_us_id, 'as_only', '[]'::jsonb);
  EXCEPTION WHEN OTHERS THEN
    v_rejected := TRUE; v_state := SQLSTATE; v_msg := SQLERRM;
  END;
  IF NOT v_rejected OR v_state <> 'P0001' OR v_msg NOT LIKE '%Cannot switch to AS Level Only%' THEN
    RAISE EXCEPTION 'Relock guard failed: rejected=%, state=%, msg=%', v_rejected, v_state, v_msg;
  END IF;

  -- Exit guard while result exists
  v_rejected := FALSE; v_state := NULL; v_msg := NULL;
  BEGIN
    PERFORM public.exit_manual_a2_preview(v_us_id);
  EXCEPTION WHEN OTHERS THEN
    v_rejected := TRUE; v_state := SQLSTATE; v_msg := SQLERRM;
  END;
  IF NOT v_rejected OR v_state <> 'P0001' THEN
    RAISE EXCEPTION 'Exit guard failed: rejected=%, state=%, msg=%', v_rejected, v_state, v_msg;
  END IF;

  -- Cross-user denial
  PERFORM set_config('request.jwt.claim.sub', v_other::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
  v_rejected := FALSE; v_state := NULL; v_msg := NULL;
  BEGIN
    PERFORM public.delete_manual_a2_preview_as_result(v_us_id, v_res.id);
  EXCEPTION WHEN OTHERS THEN
    v_rejected := TRUE; v_state := SQLSTATE; v_msg := SQLERRM;
  END;
  IF NOT v_rejected OR v_state <> '42501' OR v_msg NOT LIKE '%not owned%' THEN
    RAISE EXCEPTION 'Cross-user denial failed: rejected=%, state=%, msg=%', v_rejected, v_state, v_msg;
  END IF;

  -- Owner delete + exit
  PERFORM set_config('request.jwt.claim.sub', v_uid::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
  PERFORM public.delete_manual_a2_preview_as_result(v_us_id, v_res.id);
  PERFORM public.exit_manual_a2_preview(v_us_id);

  -- Anon denial
  EXECUTE 'SET LOCAL ROLE anon';
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '{}', true);
  v_rejected := FALSE; v_state := NULL; v_msg := NULL;
  BEGIN
    PERFORM public.exit_manual_a2_preview(v_us_id);
  EXCEPTION WHEN OTHERS THEN
    v_rejected := TRUE; v_state := SQLSTATE; v_msg := SQLERRM;
  END;
  IF NOT v_rejected OR v_state <> '42501' THEN
    RAISE EXCEPTION 'Anon denial failed: rejected=%, state=%, msg=%', v_rejected, v_state, v_msg;
  END IF;

  RESET ROLE;
END $$;

SELECT is(
  (SELECT current_stage::text FROM public.user_subjects WHERE id = '22222222-2222-4222-8222-222222222222'),
  'as',
  'exit_manual_a2_preview transitions enrollment back to as'
);

SELECT is(
  (SELECT count(*)::int FROM public.subject_stage_results WHERE user_subject_id = '22222222-2222-4222-8222-222222222222'),
  0,
  'delete_manual_a2_preview_as_result leaves zero actual AS results'
);

SELECT is(
  (SELECT tgenabled::text FROM pg_trigger WHERE tgname = 'prevent_grade_threshold_weighting_entry_mutation'),
  'O',
  'Weighting entry immutability trigger remains enabled after RPC checks'
);

SELECT pass('Role-separated 040/041 RPC guard assertions passed');
SELECT pass('Cross-user and anonymous execution denial assertions passed');

SELECT * FROM finish();

ROLLBACK;
