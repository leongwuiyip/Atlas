-- =============================================================================
-- MIGRATION 040: Manual A2 Preview AS Result Recording & Safe Preview Exit
--
-- PURPOSE:
-- Adds two owner-scoped SECURITY DEFINER RPCs for enrollments in manual A2
-- preview (study_route = 'staged', current_stage = 'a2',
-- a2_unlock_method = 'manual', is_archived = FALSE):
--
-- 1. public.save_manual_a2_preview_as_result(...)
--    Allows recording or editing an actual AS result (stage = 'as',
--    result_type = 'actual') without performing another A2 transition and
--    without relabelling a2_unlock_method.
--    Repeated-submission policy:
--      - When p_result_id IS NULL: upserts by (user_subject_id, 'as', 'actual',
--        exam_series, exam_year). Same sitting updates the matching row;
--        different series or year creates a distinct sitting.
--      - When p_result_id IS NOT NULL: updates that owned actual AS row
--        atomically; a uniqueness collision fails atomically via ssr_unique.
--
-- 2. public.exit_manual_a2_preview(p_user_subject_id)
--    Allows exiting manual A2 preview back to AS stage only when no actual AS
--    result exists for the enrollment. Preserves study_route = 'staged' and
--    all A2/AS work, selections, chapters, papers, practice sessions, notes,
--    XP, and history. Non-destructively skips newly inaccessible pending A2
--    missions via cancel_inaccessible_missions while leaving completed and
--    historical missions unchanged.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.save_manual_a2_preview_as_result(
  p_user_subject_id UUID,
  p_score_obtained  INTEGER,
  p_score_maximum   INTEGER,
  p_exam_series     public.paper_session_enum,
  p_exam_year       INTEGER,
  p_carry_forward   BOOLEAN DEFAULT FALSE,
  p_result_id       UUID    DEFAULT NULL
)
RETURNS public.subject_stage_results
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id          UUID;
  v_us               public.user_subjects%ROWTYPE;
  v_existing         public.subject_stage_results%ROWTYPE;
  v_result           public.subject_stage_results%ROWTYPE;
  v_route_id         UUID;
  v_route_count      INTEGER;
  v_target_series    TEXT;
  v_expected_max     SMALLINT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_user_subject_id IS NULL THEN
    RAISE EXCEPTION 'Enrollment ID is required' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_us
  FROM   public.user_subjects
  WHERE  id = p_user_subject_id
    AND  user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Enrollment not found or not owned' USING ERRCODE = '42501';
  END IF;

  IF v_us.is_archived THEN
    RAISE EXCEPTION 'Cannot record AS result for an archived enrollment' USING ERRCODE = 'P0001';
  END IF;

  IF v_us.study_route != 'staged'
     OR v_us.current_stage::TEXT != 'a2'
     OR v_us.a2_unlock_method IS DISTINCT FROM 'manual'::public.a2_unlock_method_enum THEN
    RAISE EXCEPTION 'Manual A2 preview AS result requires an active staged A2 enrollment unlocked manually'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_score_obtained IS NULL
     OR p_score_maximum IS NULL
     OR p_exam_series IS NULL
     OR p_exam_year IS NULL THEN
    RAISE EXCEPTION 'All result fields (score_obtained, score_maximum, exam_series, exam_year) must be provided together'
      USING ERRCODE = 'P0002';
  END IF;

  IF p_carry_forward IS NULL THEN
    RAISE EXCEPTION 'carry_forward must not be null' USING ERRCODE = 'P0002';
  END IF;

  IF p_score_obtained < 0 OR p_score_obtained > 32767 THEN
    RAISE EXCEPTION 'score_obtained (%) is out of valid range', p_score_obtained
      USING ERRCODE = 'P0002';
  END IF;

  IF p_score_maximum <= 0 OR p_score_maximum > 32767 THEN
    RAISE EXCEPTION 'score_maximum (%) must be between 1 and 32767', p_score_maximum
      USING ERRCODE = 'P0002';
  END IF;

  IF p_score_obtained > p_score_maximum THEN
    RAISE EXCEPTION 'score_obtained (%) cannot exceed score_maximum (%)', p_score_obtained, p_score_maximum
      USING ERRCODE = 'P0002';
  END IF;

  IF p_exam_year < 1990 OR p_exam_year > 2100 THEN
    RAISE EXCEPTION 'exam_year (%) must be between 1990 and 2100', p_exam_year
      USING ERRCODE = 'P0002';
  END IF;

  IF p_carry_forward THEN
    -- Resolve the enrollment's exact selected staged route from subject_paper_selections.
    SELECT COUNT(*), MIN(svr.id::text)::uuid
    INTO   v_route_count, v_route_id
    FROM   public.subject_valid_routes svr
    WHERE  svr.subject_id = v_us.subject_id
      AND  svr.route = 'staged'
      AND  (
        SELECT COUNT(*)
        FROM   public.subject_paper_selections sps
        WHERE  sps.user_subject_id = p_user_subject_id
          AND  sps.subject_paper_id IS NOT NULL
      ) = (
        SELECT COUNT(*)
        FROM   public.subject_route_papers srp
        WHERE  srp.route_id = svr.id
      )
      AND  NOT EXISTS (
        SELECT 1
        FROM   public.subject_route_papers srp
        WHERE  srp.route_id = svr.id
          AND  NOT EXISTS (
            SELECT 1
            FROM   public.subject_paper_selections sps
            WHERE  sps.user_subject_id = p_user_subject_id
              AND  sps.subject_paper_id = srp.subject_paper_id
              AND  sps.stage = srp.stage
          )
      )
      AND  NOT EXISTS (
        SELECT 1
        FROM   public.subject_paper_selections sps
        WHERE  sps.user_subject_id = p_user_subject_id
          AND  (
            sps.subject_paper_id IS NULL
            OR NOT EXISTS (
              SELECT 1
              FROM   public.subject_route_papers srp
              WHERE  srp.route_id = svr.id
                AND  srp.subject_paper_id = sps.subject_paper_id
                AND  srp.stage = sps.stage
            )
          )
      );

    IF v_route_count != 1 OR v_route_id IS NULL THEN
      RAISE EXCEPTION 'Carry-forward requires an enrollment whose selected papers match an approved staged route'
        USING ERRCODE = 'P0003';
    END IF;

    v_target_series := CASE p_exam_series
      WHEN 'feb_mar'::public.paper_session_enum THEN 'march'
      WHEN 'may_jun'::public.paper_session_enum THEN 'june'
      WHEN 'oct_nov'::public.paper_session_enum THEN 'november'
    END;

    -- Require active, published, approved carry-forward evidence for this exact route.
    IF NOT EXISTS (
      SELECT 1
      FROM   public.published_grade_threshold_carry_forward_mappings m
      JOIN   public.grade_threshold_combinations c ON c.id = m.combination_id
      JOIN   public.grade_threshold_publications p ON p.id = c.publication_id
      WHERE  m.atlas_route_id = v_route_id
        AND  p.subject_id = v_us.subject_id
        AND  c.planner_eligibility = 'eligible'
    ) THEN
      RAISE EXCEPTION 'Carry-forward is unavailable because no published carry-forward evidence exists for your staged route'
        USING ERRCODE = 'P0003';
    END IF;

    -- Require matching carried AS exam series and year.
    IF NOT EXISTS (
      SELECT 1
      FROM   public.published_grade_threshold_carry_forward_mappings m
      JOIN   public.grade_threshold_combinations c ON c.id = m.combination_id
      JOIN   public.grade_threshold_publications p ON p.id = c.publication_id
      WHERE  m.atlas_route_id = v_route_id
        AND  p.subject_id = v_us.subject_id
        AND  c.planner_eligibility = 'eligible'
        AND  m.carried_exam_series = v_target_series
        AND  m.carried_exam_year = p_exam_year
    ) THEN
      RAISE EXCEPTION 'No published carry-forward evidence exists for % % on your staged route', v_target_series, p_exam_year
        USING ERRCODE = 'P0003';
    END IF;

    -- Require exact match with the official carry-forward token maximum mark.
    SELECT MIN(t.maximum_mark)
    INTO   v_expected_max
    FROM   public.published_grade_threshold_carry_forward_mappings m
    JOIN   public.grade_threshold_combinations c ON c.id = m.combination_id
    JOIN   public.grade_threshold_publications p ON p.id = c.publication_id
    JOIN   public.grade_threshold_combination_tokens t
           ON t.id = m.token_id
          AND t.combination_id = c.id
          AND t.token_kind = 'carry_forward'
          AND t.stage = 'as'
    WHERE  m.atlas_route_id = v_route_id
      AND  p.subject_id = v_us.subject_id
      AND  c.planner_eligibility = 'eligible'
      AND  m.carried_exam_series = v_target_series
      AND  m.carried_exam_year = p_exam_year
      AND  t.maximum_mark IS NOT NULL
      AND  t.maximum_mark > 0;

    IF NOT EXISTS (
      SELECT 1
      FROM   public.published_grade_threshold_carry_forward_mappings m
      JOIN   public.grade_threshold_combinations c ON c.id = m.combination_id
      JOIN   public.grade_threshold_publications p ON p.id = c.publication_id
      JOIN   public.grade_threshold_combination_tokens t
             ON t.id = m.token_id
            AND t.combination_id = c.id
            AND t.token_kind = 'carry_forward'
            AND t.stage = 'as'
      WHERE  m.atlas_route_id = v_route_id
        AND  p.subject_id = v_us.subject_id
        AND  c.planner_eligibility = 'eligible'
        AND  m.carried_exam_series = v_target_series
        AND  m.carried_exam_year = p_exam_year
        AND  t.maximum_mark IS NOT NULL
        AND  t.maximum_mark > 0
        AND  t.maximum_mark = p_score_maximum
    ) THEN
      RAISE EXCEPTION 'score_maximum (%) does not match the official carry-forward maximum mark (%) for % %',
        p_score_maximum, COALESCE(v_expected_max::text, 'unavailable'), v_target_series, p_exam_year
        USING ERRCODE = 'P0002';
    END IF;
  END IF;

  IF p_result_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM   public.subject_stage_results
    WHERE  id = p_result_id
      AND  user_subject_id = p_user_subject_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Stage result not found for this enrollment' USING ERRCODE = '42501';
    END IF;

    IF v_existing.stage != 'as'
       OR v_existing.result_type != 'actual'::public.result_type_enum THEN
      RAISE EXCEPTION 'Only actual AS results can be edited here' USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.subject_stage_results
    SET    score_obtained = p_score_obtained::SMALLINT,
           score_maximum  = p_score_maximum::SMALLINT,
           exam_series    = p_exam_series,
           exam_year      = p_exam_year::SMALLINT,
           carry_forward  = p_carry_forward,
           updated_at     = NOW()
    WHERE  id = p_result_id
    RETURNING * INTO v_result;
  ELSE
    INSERT INTO public.subject_stage_results (
      user_subject_id,
      stage,
      result_type,
      score_obtained,
      score_maximum,
      exam_series,
      exam_year,
      carry_forward
    )
    VALUES (
      p_user_subject_id,
      'as',
      'actual'::public.result_type_enum,
      p_score_obtained::SMALLINT,
      p_score_maximum::SMALLINT,
      p_exam_series,
      p_exam_year::SMALLINT,
      p_carry_forward
    )
    ON CONFLICT (user_subject_id, stage, result_type, exam_series, exam_year) DO UPDATE
      SET score_obtained = EXCLUDED.score_obtained,
          score_maximum  = EXCLUDED.score_maximum,
          carry_forward  = EXCLUDED.carry_forward,
          updated_at     = NOW()
    RETURNING * INTO v_result;
  END IF;

  RETURN v_result;
END;
$$;

COMMENT ON FUNCTION public.save_manual_a2_preview_as_result(UUID, INTEGER, INTEGER, public.paper_session_enum, INTEGER, BOOLEAN, UUID) IS
  'Owner-scoped RPC to record or edit an actual AS result for an active staged A2 enrollment unlocked manually, without re-running transition_to_a2 or relabelling a2_unlock_method.';

REVOKE ALL ON FUNCTION public.save_manual_a2_preview_as_result(UUID, INTEGER, INTEGER, public.paper_session_enum, INTEGER, BOOLEAN, UUID) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.save_manual_a2_preview_as_result(UUID, INTEGER, INTEGER, public.paper_session_enum, INTEGER, BOOLEAN, UUID) TO authenticated;


CREATE OR REPLACE FUNCTION public.exit_manual_a2_preview(
  p_user_subject_id UUID
)
RETURNS public.user_subjects
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id UUID;
  v_us      public.user_subjects%ROWTYPE;
  v_updated public.user_subjects%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_user_subject_id IS NULL THEN
    RAISE EXCEPTION 'Enrollment ID is required' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_us
  FROM   public.user_subjects
  WHERE  id = p_user_subject_id
    AND  user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Enrollment not found or not owned' USING ERRCODE = '42501';
  END IF;

  IF v_us.is_archived THEN
    RAISE EXCEPTION 'Cannot exit A2 preview for an archived enrollment' USING ERRCODE = 'P0001';
  END IF;

  IF v_us.study_route != 'staged'
     OR v_us.current_stage::TEXT != 'a2'
     OR v_us.a2_unlock_method IS DISTINCT FROM 'manual'::public.a2_unlock_method_enum THEN
    RAISE EXCEPTION 'Exit A2 preview is only available for active staged A2 enrollments unlocked manually'
      USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM   public.subject_stage_results ssr
    WHERE  ssr.user_subject_id = p_user_subject_id
      AND  ssr.stage = 'as'
      AND  ssr.result_type = 'actual'::public.result_type_enum
  ) THEN
    RAISE EXCEPTION 'Cannot exit A2 preview after an actual AS result has been recorded'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.user_subjects
  SET    current_stage    = 'as'::public.subject_stage_enum,
         a2_unlocked_at   = NULL,
         a2_unlock_method = NULL,
         updated_at       = NOW()
  WHERE  id = p_user_subject_id
  RETURNING * INTO v_updated;

  -- Non-destructively skip newly inaccessible pending A2 missions while leaving
  -- completed and historical missions unchanged.
  PERFORM public.cancel_inaccessible_missions(v_user_id, p_user_subject_id);

  RETURN v_updated;
END;
$$;

COMMENT ON FUNCTION public.exit_manual_a2_preview(UUID) IS
  'Owner-scoped RPC to exit manual A2 preview back to AS stage when no actual AS result exists, preserving all A2 work, selections, papers, practice sessions, and history.';

REVOKE ALL ON FUNCTION public.exit_manual_a2_preview(UUID) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.exit_manual_a2_preview(UUID) TO authenticated;
