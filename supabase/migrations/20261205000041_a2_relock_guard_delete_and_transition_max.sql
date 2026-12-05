-- =============================================================================
-- MIGRATION 041: Prevent Invalid A2 Relocking, Add Manual AS Result Deletion,
--                and Enforce Official Carry-Forward Maxima in transition_to_a2
-- =============================================================================

-- ─── 1. Update configure_subject_route ───────────────────────────────────────
-- Prevents downgrading a staged A2 enrollment with an actual AS result to as_only.
CREATE OR REPLACE FUNCTION public.configure_subject_route(
  p_user_id          UUID,
  p_user_subject_id  UUID,
  p_route            public.study_route_enum,
  p_paper_selections JSONB DEFAULT '[]'::JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_us                   public.user_subjects%ROWTYPE;
  v_new_stage            public.subject_stage_enum;
  v_subject_id           UUID;
  v_subj_code            TEXT;
  v_has_canonical_routes BOOLEAN;
  v_sel                  JSONB;
  v_comp                 TEXT;
  v_sel_stage            TEXT;
  v_paper_num            SMALLINT;
  v_sp_id                UUID;
  v_matching_route_id    UUID;
  v_matching_route_count INTEGER;
  v_selections_count     INTEGER;
  v_is_fixed_route       BOOLEAN;
BEGIN
  -- Trusted caller guard
  IF NOT (
    (auth.uid() IS NOT NULL AND auth.uid() = p_user_id)
    OR (COALESCE(auth.jwt()->>'role', current_setting('request.jwt.claim.role', true), '') = 'service_role')
  ) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  IF p_route = 'unconfirmed' THEN
    RAISE EXCEPTION 'Cannot set study_route to unconfirmed' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_us
  FROM   public.user_subjects
  WHERE  id      = p_user_subject_id
    AND  user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Enrollment not found or not owned' USING ERRCODE = '42501';
  END IF;

  -- Prevent relocking / downgrading an A2 staged enrollment that already has an actual AS result
  IF v_us.study_route = 'staged'
     AND v_us.current_stage::TEXT = 'a2'
     AND p_route = 'as_only'
     AND EXISTS (
       SELECT 1
       FROM   public.subject_stage_results ssr
       WHERE  ssr.user_subject_id = p_user_subject_id
         AND  ssr.stage = 'as'
         AND  ssr.result_type = 'actual'::public.result_type_enum
     ) THEN
    RAISE EXCEPTION 'Cannot switch to AS Level Only after an actual AS result has been recorded'
      USING ERRCODE = 'P0001';
  END IF;

  v_subject_id := v_us.subject_id;

  SELECT code INTO v_subj_code
  FROM   public.subjects
  WHERE  id = v_subject_id;

  SELECT EXISTS (
    SELECT 1 FROM public.subject_valid_routes
    WHERE subject_id = v_subject_id
  ) INTO v_has_canonical_routes;

  -- Stage preservation: If already staged and in A2, staying in staged preserves A2 stage and unlock metadata
  IF p_route = 'staged' AND v_us.study_route = 'staged' AND v_us.current_stage::TEXT = 'a2' THEN
    v_new_stage := 'a2'::public.subject_stage_enum;
  ELSE
    v_new_stage := CASE p_route
      WHEN 'as_only'    THEN 'as'::public.subject_stage_enum
      WHEN 'staged'     THEN 'as'::public.subject_stage_enum
      WHEN 'full_level' THEN 'full'::public.subject_stage_enum
    END;
  END IF;

  v_is_fixed_route := (v_subj_code IN ('9702', '9701', '9618'));

  -- Temporary table to hold resolved paper selections for validation and insertion
  CREATE TEMP TABLE IF NOT EXISTS temp_route_selections (
    component_name   TEXT NOT NULL,
    paper_number     SMALLINT NOT NULL,
    stage            TEXT NOT NULL,
    subject_paper_id UUID
  ) ON COMMIT DROP;
  TRUNCATE TABLE temp_route_selections;

  -- Handle paper selections for catalogued subjects
  IF v_has_canonical_routes THEN
    IF v_is_fixed_route AND (p_paper_selections IS NULL OR jsonb_array_length(p_paper_selections) = 0) THEN
      INSERT INTO temp_route_selections (component_name, paper_number, stage, subject_paper_id)
      SELECT sp.name, sp.paper_number, srp.stage, sp.id
      FROM   public.subject_valid_routes svr
      JOIN   public.subject_route_papers srp ON srp.route_id = svr.id
      JOIN   public.subject_papers sp ON sp.id = srp.subject_paper_id
      WHERE  svr.subject_id = v_subject_id
        AND  svr.route = p_route;
    ELSE
      v_selections_count := COALESCE(jsonb_array_length(p_paper_selections), 0);
      IF v_selections_count = 0 THEN
        RAISE EXCEPTION 'Paper selections must be provided for %', v_subj_code
          USING ERRCODE = 'P0003';
      END IF;

      FOR v_sel IN SELECT * FROM jsonb_array_elements(p_paper_selections) LOOP
        v_comp      := v_sel->>'component_name';
        v_sel_stage := v_sel->>'stage';
        v_paper_num := (v_sel->>'paper_number')::SMALLINT;

        IF v_sel_stage NOT IN ('as', 'a2') THEN
          RAISE EXCEPTION 'Paper selection stage must be ''as'' or ''a2'', got: %', v_sel_stage
            USING ERRCODE = 'P0003';
        END IF;

        IF p_route = 'as_only' AND v_sel_stage = 'a2' THEN
          RAISE EXCEPTION 'as_only route cannot have A2 paper selections'
            USING ERRCODE = 'P0003';
        END IF;

        SELECT id, name, paper_number
        INTO   v_sp_id, v_comp, v_paper_num
        FROM   public.subject_papers
        WHERE  subject_id = v_subject_id
          AND  (
            (v_paper_num IS NOT NULL AND paper_number = v_paper_num)
            OR name ILIKE v_comp || '%'
            OR v_comp ILIKE name || '%'
          )
        LIMIT 1;

        IF v_sp_id IS NULL THEN
          RAISE EXCEPTION 'Paper "%" (num: %) does not belong to subject %', v_comp, v_paper_num, v_subject_id
            USING ERRCODE = 'P0003';
        END IF;

        IF EXISTS (SELECT 1 FROM temp_route_selections WHERE subject_paper_id = v_sp_id) THEN
          RAISE EXCEPTION 'Duplicate paper selection: %', v_comp
            USING ERRCODE = 'P0003';
        END IF;

        INSERT INTO temp_route_selections (component_name, paper_number, stage, subject_paper_id)
        VALUES (v_comp, v_paper_num, v_sel_stage, v_sp_id);
      END LOOP;

      SELECT COUNT(svr.id)
      INTO   v_matching_route_count
      FROM   public.subject_valid_routes svr
      WHERE  svr.subject_id = v_subject_id
        AND  svr.route = p_route
        AND NOT EXISTS (
          SELECT 1 FROM public.subject_route_papers srp
          WHERE srp.route_id = svr.id
            AND NOT EXISTS (
              SELECT 1 FROM temp_route_selections trs
              WHERE trs.subject_paper_id = srp.subject_paper_id
                AND trs.stage = srp.stage
            )
        )
        AND NOT EXISTS (
          SELECT 1 FROM temp_route_selections trs
          WHERE NOT EXISTS (
            SELECT 1 FROM public.subject_route_papers srp
            WHERE srp.route_id = svr.id
              AND srp.subject_paper_id = trs.subject_paper_id
              AND srp.stage = trs.stage
          )
        );

      IF v_matching_route_count != 1 THEN
        RAISE EXCEPTION 'Invalid paper selection combination for % route %', v_subj_code, p_route
          USING ERRCODE = 'P0003';
      END IF;
    END IF;
  ELSE
    FOR v_sel IN SELECT * FROM jsonb_array_elements(p_paper_selections) LOOP
      v_comp      := v_sel->>'component_name';
      v_sel_stage := v_sel->>'stage';
      v_paper_num := COALESCE((v_sel->>'paper_number')::SMALLINT, 1);

      IF v_sel_stage NOT IN ('as', 'a2') THEN
        RAISE EXCEPTION 'Paper selection stage must be ''as'' or ''a2'', got: %', v_sel_stage
          USING ERRCODE = 'P0003';
      END IF;

      IF p_route = 'as_only' AND v_sel_stage = 'a2' THEN
        RAISE EXCEPTION 'as_only route cannot have A2 paper selections'
          USING ERRCODE = 'P0003';
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM public.chapters WHERE subject_id = v_subject_id AND component = v_comp
      ) AND NOT EXISTS (
        SELECT 1 FROM public.subject_papers WHERE subject_id = v_subject_id AND (name ILIKE v_comp || '%' OR v_comp ILIKE name || '%')
      ) THEN
        RAISE EXCEPTION 'Component "%" does not belong to subject %', v_comp, v_subject_id
          USING ERRCODE = 'P0003';
      END IF;

      INSERT INTO temp_route_selections (component_name, paper_number, stage, subject_paper_id)
      VALUES (v_comp, v_paper_num, v_sel_stage, NULL);
    END LOOP;
  END IF;

  UPDATE public.user_subjects
  SET
    study_route      = p_route,
    current_stage    = v_new_stage,
    a2_unlocked_at   = CASE WHEN v_new_stage::TEXT = 'a2' THEN a2_unlocked_at ELSE NULL END,
    a2_unlock_method = CASE WHEN v_new_stage::TEXT = 'a2' THEN a2_unlock_method ELSE NULL END,
    updated_at       = NOW()
  WHERE id = p_user_subject_id;

  DELETE FROM public.subject_paper_selections
  WHERE  user_subject_id = p_user_subject_id;

  INSERT INTO public.subject_paper_selections (user_subject_id, component_name, paper_number, stage, subject_paper_id)
  SELECT p_user_subject_id, component_name, paper_number, stage, subject_paper_id
  FROM   temp_route_selections;

  INSERT INTO public.user_chapters (user_id, chapter_id, notes_status)
  SELECT p_user_id, c.id, 'none'
  FROM   public.chapters c
  WHERE  c.subject_id = v_subject_id
    AND  c.is_active = TRUE
    AND  public.user_can_access_chapter(p_user_id, c.id)
  ON CONFLICT (user_id, chapter_id) DO NOTHING;

  PERFORM public.cancel_inaccessible_missions(p_user_id, p_user_subject_id);
END;
$$;

COMMENT ON FUNCTION public.configure_subject_route(UUID, UUID, public.study_route_enum, JSONB) IS
  'Configures study route and paper selections with stage preservation and actual-AS relock protection.';

REVOKE ALL ON FUNCTION public.configure_subject_route(UUID, UUID, public.study_route_enum, JSONB) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.configure_subject_route(UUID, UUID, public.study_route_enum, JSONB) TO authenticated, service_role;


-- ─── 2. Add delete_manual_a2_preview_as_result ───────────────────────────────
CREATE OR REPLACE FUNCTION public.delete_manual_a2_preview_as_result(
  p_user_subject_id UUID,
  p_result_id       UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id  UUID;
  v_us       public.user_subjects%ROWTYPE;
  v_existing public.subject_stage_results%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_user_subject_id IS NULL OR p_result_id IS NULL THEN
    RAISE EXCEPTION 'Enrollment ID and result ID are required' USING ERRCODE = 'P0002';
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
    RAISE EXCEPTION 'Cannot delete AS result for an archived enrollment' USING ERRCODE = 'P0001';
  END IF;

  IF v_us.study_route != 'staged'
     OR v_us.current_stage::TEXT != 'a2'
     OR v_us.a2_unlock_method IS DISTINCT FROM 'manual'::public.a2_unlock_method_enum THEN
    RAISE EXCEPTION 'Deleting an actual AS result requires an active staged A2 enrollment unlocked manually'
      USING ERRCODE = 'P0001';
  END IF;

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
    RAISE EXCEPTION 'Only actual AS results can be deleted here' USING ERRCODE = 'P0001';
  END IF;

  DELETE FROM public.subject_stage_results
  WHERE  id = p_result_id
    AND  user_subject_id = p_user_subject_id;

  RETURN p_result_id;
END;
$$;

COMMENT ON FUNCTION public.delete_manual_a2_preview_as_result(UUID, UUID) IS
  'Owner-scoped RPC to delete a user-recorded actual AS result while in manual A2 preview, preserving direct table DELETE denial.';

REVOKE ALL ON FUNCTION public.delete_manual_a2_preview_as_result(UUID, UUID) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.delete_manual_a2_preview_as_result(UUID, UUID) TO authenticated;


-- ─── 3. Update transition_to_a2 ──────────────────────────────────────────────
-- Enforces carry-forward sitting & official maximum validation on both
-- normal_transition and manual-with-result paths (including as_only -> staged).
CREATE OR REPLACE FUNCTION public.transition_to_a2(
  p_user_id          UUID,
  p_user_subject_id  UUID,
  p_unlock_method    public.a2_unlock_method_enum,
  p_result_type      public.result_type_enum   DEFAULT NULL,
  p_score_obtained   SMALLINT                  DEFAULT NULL,
  p_score_maximum    SMALLINT                  DEFAULT NULL,
  p_exam_series      public.paper_session_enum DEFAULT NULL,
  p_exam_year        SMALLINT                  DEFAULT NULL,
  p_carry_forward    BOOLEAN                   DEFAULT FALSE,
  p_paper_selections JSONB                     DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_us                   public.user_subjects%ROWTYPE;
  v_has_result           BOOLEAN;
  v_result_partial       BOOLEAN;
  v_subj_code            TEXT;
  v_has_canonical_routes BOOLEAN;
  v_current_combo_key    TEXT;
  v_target_combo_key     TEXT;
  v_matching_route_count INTEGER;
  v_target_route_id      UUID;
  v_target_series        TEXT;
  v_expected_max         SMALLINT;
  v_sel                  JSONB;
  v_comp                 TEXT;
  v_sel_stage            TEXT;
  v_paper_num            SMALLINT;
  v_sp_id                UUID;
  v_needs_paper_update   BOOLEAN := FALSE;
BEGIN
  -- Trusted caller guard
  IF NOT (
    (auth.uid() IS NOT NULL AND auth.uid() = p_user_id)
    OR (COALESCE(auth.jwt()->>'role', current_setting('request.jwt.claim.role', true), '') = 'service_role')
  ) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_us
  FROM   public.user_subjects
  WHERE  id      = p_user_subject_id
    AND  user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Enrollment not found or not owned' USING ERRCODE = '42501';
  END IF;

  IF v_us.is_archived THEN
    RAISE EXCEPTION 'Cannot transition an archived enrollment to A2' USING ERRCODE = 'P0001';
  END IF;

  IF v_us.current_stage::TEXT IN ('a2', 'full') THEN
    RAISE EXCEPTION 'Already in A2 or full level' USING ERRCODE = 'P0001';
  END IF;

  v_has_result := (p_result_type IS NOT NULL);
  v_result_partial := (
    (p_result_type IS NOT NULL)::INT +
    (p_score_obtained IS NOT NULL)::INT +
    (p_score_maximum IS NOT NULL)::INT +
    (p_exam_series IS NOT NULL)::INT +
    (p_exam_year IS NOT NULL)::INT
  ) NOT IN (0, 5);

  IF v_result_partial THEN
    RAISE EXCEPTION 'All result fields (result_type, score_obtained, score_maximum, exam_series, exam_year) must be provided together'
      USING ERRCODE = 'P0002';
  END IF;

  IF p_unlock_method = 'normal_transition' THEN
    IF v_us.study_route != 'staged' OR v_us.current_stage::TEXT != 'as' THEN
      RAISE EXCEPTION 'normal_transition requires a staged AS enrollment' USING ERRCODE = 'P0001';
    END IF;
    IF NOT v_has_result THEN
      RAISE EXCEPTION 'normal_transition requires an AS examination result' USING ERRCODE = 'P0002';
    END IF;
  ELSIF p_unlock_method = 'manual' THEN
    IF v_us.current_stage::TEXT != 'as' THEN
      RAISE EXCEPTION 'manual unlock requires current_stage=''as''' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF v_has_result THEN
    IF p_score_obtained < 0 OR p_score_maximum <= 0 THEN
      RAISE EXCEPTION 'score_obtained (%) and score_maximum (%) must be valid positive bounds', p_score_obtained, p_score_maximum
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
    IF p_carry_forward AND p_result_type != 'actual' THEN
      RAISE EXCEPTION 'carry_forward can only be TRUE for actual results' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  -- ── Handle Paper Selections Resolution & Validation ───────────────────────
  SELECT code INTO v_subj_code
  FROM   public.subjects
  WHERE  id = v_us.subject_id;

  SELECT EXISTS (
    SELECT 1 FROM public.subject_valid_routes
    WHERE subject_id = v_us.subject_id AND route = 'as_only'
  ) AND EXISTS (
    SELECT 1 FROM public.subject_valid_routes
    WHERE subject_id = v_us.subject_id AND route = 'staged'
  ) INTO v_has_canonical_routes;

  CREATE TEMP TABLE IF NOT EXISTS temp_a2_route_selections (
    component_name   TEXT NOT NULL,
    paper_number     SMALLINT NOT NULL,
    stage            TEXT NOT NULL,
    subject_paper_id UUID
  ) ON COMMIT DROP;
  TRUNCATE TABLE temp_a2_route_selections;

  IF v_us.study_route != 'as_only' AND (p_paper_selections IS NOT NULL AND jsonb_array_length(p_paper_selections) > 0) THEN
    RAISE EXCEPTION 'Cannot specify paper selections during A2 transition for route %; use configure_subject_route instead', v_us.study_route
      USING ERRCODE = 'P0001';
  END IF;

  IF v_us.study_route = 'as_only' THEN
    IF NOT v_has_canonical_routes THEN
      IF p_paper_selections IS NOT NULL AND jsonb_array_length(p_paper_selections) > 0 THEN
        RAISE EXCEPTION 'Cannot specify paper selections during A2 transition for subject % without canonical staged routes', COALESCE(v_subj_code, v_us.subject_id::text)
          USING ERRCODE = 'P0003';
      END IF;
      v_needs_paper_update := FALSE;
    ELSE
      v_needs_paper_update := TRUE;

      SELECT svr.combination_key
      INTO   v_current_combo_key
      FROM   public.subject_valid_routes svr
      WHERE  svr.subject_id = v_us.subject_id
        AND  svr.route = 'as_only'
        AND NOT EXISTS (
          SELECT 1 FROM public.subject_route_papers srp
          WHERE srp.route_id = svr.id
            AND NOT EXISTS (
              SELECT 1 FROM public.subject_paper_selections sps
              WHERE sps.user_subject_id = p_user_subject_id
                AND sps.subject_paper_id = srp.subject_paper_id
                AND sps.stage = srp.stage
            )
        )
        AND NOT EXISTS (
          SELECT 1 FROM public.subject_paper_selections sps
          WHERE sps.user_subject_id = p_user_subject_id
            AND NOT EXISTS (
              SELECT 1 FROM public.subject_route_papers srp
              WHERE srp.route_id = svr.id
                AND srp.subject_paper_id = sps.subject_paper_id
                AND srp.stage = sps.stage
            )
        );

      IF p_paper_selections IS NOT NULL AND jsonb_array_length(p_paper_selections) > 0 THEN
        FOR v_sel IN SELECT * FROM jsonb_array_elements(p_paper_selections) LOOP
          v_comp      := v_sel->>'component_name';
          v_sel_stage := v_sel->>'stage';
          v_paper_num := (v_sel->>'paper_number')::SMALLINT;

          IF v_sel_stage NOT IN ('as', 'a2') THEN
            RAISE EXCEPTION 'Paper selection stage must be ''as'' or ''a2'', got: %', v_sel_stage
              USING ERRCODE = 'P0003';
          END IF;

          SELECT id, name, paper_number
          INTO   v_sp_id, v_comp, v_paper_num
          FROM   public.subject_papers
          WHERE  subject_id = v_us.subject_id
            AND  (
              (v_paper_num IS NOT NULL AND paper_number = v_paper_num)
              OR name ILIKE v_comp || '%'
              OR v_comp ILIKE name || '%'
            )
          LIMIT 1;

          IF v_sp_id IS NULL THEN
            RAISE EXCEPTION 'Paper "%" (num: %) does not belong to subject %', v_comp, v_paper_num, v_us.subject_id
              USING ERRCODE = 'P0003';
          END IF;

          IF EXISTS (SELECT 1 FROM temp_a2_route_selections WHERE subject_paper_id = v_sp_id) THEN
            RAISE EXCEPTION 'Duplicate paper selection: %', v_comp
              USING ERRCODE = 'P0003';
          END IF;

          INSERT INTO temp_a2_route_selections (component_name, paper_number, stage, subject_paper_id)
          VALUES (v_comp, v_paper_num, v_sel_stage, v_sp_id);
        END LOOP;

        SELECT COUNT(svr.id)
        INTO   v_matching_route_count
        FROM   public.subject_valid_routes svr
        WHERE  svr.subject_id = v_us.subject_id
          AND  svr.route = 'staged'
          AND NOT EXISTS (
            SELECT 1 FROM public.subject_route_papers srp
            WHERE srp.route_id = svr.id
              AND NOT EXISTS (
                SELECT 1 FROM temp_a2_route_selections trs
                WHERE trs.subject_paper_id = srp.subject_paper_id
                  AND trs.stage = srp.stage
              )
          )
          AND NOT EXISTS (
            SELECT 1 FROM temp_a2_route_selections trs
            WHERE NOT EXISTS (
              SELECT 1 FROM public.subject_route_papers srp
              WHERE srp.route_id = svr.id
                AND srp.subject_paper_id = trs.subject_paper_id
                AND srp.stage = trs.stage
            )
          );

        IF v_matching_route_count != 1 THEN
          RAISE EXCEPTION 'Invalid paper selection combination for % route staged', v_subj_code
            USING ERRCODE = 'P0003';
        END IF;

        IF NOT (v_subj_code = '9709' AND v_current_combo_key = 'p1_p2') THEN
          IF EXISTS (
            SELECT 1 FROM temp_a2_route_selections trs
            WHERE trs.stage = 'as'
              AND NOT EXISTS (
                SELECT 1 FROM public.subject_paper_selections sps
                WHERE sps.user_subject_id = p_user_subject_id
                  AND sps.subject_paper_id = trs.subject_paper_id
              )
          ) OR EXISTS (
            SELECT 1 FROM public.subject_paper_selections sps
            WHERE sps.user_subject_id = p_user_subject_id
              AND NOT EXISTS (
                SELECT 1 FROM temp_a2_route_selections trs
                WHERE trs.stage = 'as'
                  AND trs.subject_paper_id = sps.subject_paper_id
              )
          ) OR (
            (SELECT COUNT(*) FROM temp_a2_route_selections WHERE stage = 'as') !=
            (SELECT COUNT(*) FROM public.subject_paper_selections WHERE user_subject_id = p_user_subject_id)
          ) THEN
            RAISE EXCEPTION 'Target staged combination AS papers do not match existing AS paper enrollment for %', v_subj_code
              USING ERRCODE = 'P0003';
          END IF;
        END IF;
      ELSE
        IF v_subj_code IN ('9702', '9701', '9618') OR (SELECT COUNT(*) FROM public.subject_valid_routes WHERE subject_id = v_us.subject_id AND route = 'staged') = 1 THEN
          INSERT INTO temp_a2_route_selections (component_name, paper_number, stage, subject_paper_id)
          SELECT sp.name, sp.paper_number, srp.stage, sp.id
          FROM   public.subject_valid_routes svr
          JOIN   public.subject_route_papers srp ON srp.route_id = svr.id
          JOIN   public.subject_papers sp ON sp.id = srp.subject_paper_id
          WHERE  svr.subject_id = v_us.subject_id
            AND  svr.route = 'staged';
        ELSE
          IF v_subj_code = '9709' THEN
            IF v_current_combo_key = 'p1_m1' THEN
              v_target_combo_key := 'mech_stats';
            ELSIF v_current_combo_key = 'p1_s1' THEN
              v_target_combo_key := 'stats_mech';
            ELSIF v_current_combo_key = 'p1_p2' THEN
              RAISE EXCEPTION 'Mathematics p1_p2 must select a valid staged paper combination before transitioning to A2'
                USING ERRCODE = 'P0003';
            ELSE
              RAISE EXCEPTION 'Cannot resolve valid staged paper combination for Mathematics'
                USING ERRCODE = 'P0003';
            END IF;

            INSERT INTO temp_a2_route_selections (component_name, paper_number, stage, subject_paper_id)
            SELECT sp.name, sp.paper_number, srp.stage, sp.id
            FROM   public.subject_valid_routes svr
            JOIN   public.subject_route_papers srp ON srp.route_id = svr.id
            JOIN   public.subject_papers sp ON sp.id = srp.subject_paper_id
            WHERE  svr.subject_id = v_us.subject_id
              AND  svr.route = 'staged'
              AND  svr.combination_key = v_target_combo_key;
          ELSIF v_subj_code = '9231' THEN
            IF v_current_combo_key = 'fp1_fm' THEN
              v_target_combo_key := 'fm_fps';
            ELSIF v_current_combo_key = 'fp1_fps' THEN
              v_target_combo_key := 'fps_fm';
            ELSE
              RAISE EXCEPTION 'Cannot resolve valid staged paper combination for Further Mathematics'
                USING ERRCODE = 'P0003';
            END IF;

            INSERT INTO temp_a2_route_selections (component_name, paper_number, stage, subject_paper_id)
            SELECT sp.name, sp.paper_number, srp.stage, sp.id
            FROM   public.subject_valid_routes svr
            JOIN   public.subject_route_papers srp ON srp.route_id = svr.id
            JOIN   public.subject_papers sp ON sp.id = srp.subject_paper_id
            WHERE  svr.subject_id = v_us.subject_id
              AND  svr.route = 'staged'
              AND  svr.combination_key = v_target_combo_key;
          ELSE
            RAISE EXCEPTION 'Unsupported subject for automatic A2 transition: %', COALESCE(v_subj_code, v_us.subject_id::text)
              USING ERRCODE = 'P0003';
          END IF;
        END IF;
      END IF;
    END IF;
  END IF;

  -- ── Authoritative Carry-Forward Validation (before any mutation) ─────────
  IF v_has_result AND p_carry_forward THEN
    IF v_needs_paper_update THEN
      SELECT COUNT(*), MIN(svr.id::text)::uuid
      INTO   v_matching_route_count, v_target_route_id
      FROM   public.subject_valid_routes svr
      WHERE  svr.subject_id = v_us.subject_id
        AND  svr.route = 'staged'
        AND  (SELECT COUNT(*) FROM temp_a2_route_selections WHERE subject_paper_id IS NOT NULL)
           = (SELECT COUNT(*) FROM public.subject_route_papers srp WHERE srp.route_id = svr.id)
        AND  NOT EXISTS (
          SELECT 1 FROM public.subject_route_papers srp
          WHERE srp.route_id = svr.id
            AND NOT EXISTS (
              SELECT 1 FROM temp_a2_route_selections trs
              WHERE trs.subject_paper_id = srp.subject_paper_id
                AND trs.stage = srp.stage
            )
        )
        AND  NOT EXISTS (
          SELECT 1 FROM temp_a2_route_selections trs
          WHERE trs.subject_paper_id IS NULL
             OR NOT EXISTS (
               SELECT 1 FROM public.subject_route_papers srp
               WHERE srp.route_id = svr.id
                 AND srp.subject_paper_id = trs.subject_paper_id
                 AND srp.stage = trs.stage
             )
        );
    ELSE
      SELECT COUNT(*), MIN(svr.id::text)::uuid
      INTO   v_matching_route_count, v_target_route_id
      FROM   public.subject_valid_routes svr
      WHERE  svr.subject_id = v_us.subject_id
        AND  svr.route = 'staged'
        AND  (SELECT COUNT(*) FROM public.subject_paper_selections sps WHERE sps.user_subject_id = p_user_subject_id AND sps.subject_paper_id IS NOT NULL)
           = (SELECT COUNT(*) FROM public.subject_route_papers srp WHERE srp.route_id = svr.id)
        AND  NOT EXISTS (
          SELECT 1 FROM public.subject_route_papers srp
          WHERE srp.route_id = svr.id
            AND NOT EXISTS (
              SELECT 1 FROM public.subject_paper_selections sps
              WHERE sps.user_subject_id = p_user_subject_id
                AND sps.subject_paper_id = srp.subject_paper_id
                AND sps.stage = srp.stage
            )
        )
        AND  NOT EXISTS (
          SELECT 1 FROM public.subject_paper_selections sps
          WHERE sps.user_subject_id = p_user_subject_id
            AND (
              sps.subject_paper_id IS NULL
              OR NOT EXISTS (
                SELECT 1 FROM public.subject_route_papers srp
                WHERE srp.route_id = svr.id
                  AND srp.subject_paper_id = sps.subject_paper_id
                  AND srp.stage = sps.stage
              )
            )
        );
    END IF;

    IF v_matching_route_count != 1 OR v_target_route_id IS NULL THEN
      RAISE EXCEPTION 'Carry-forward requires an enrollment whose selected papers match an approved staged route'
        USING ERRCODE = 'P0003';
    END IF;

    v_target_series := CASE p_exam_series
      WHEN 'feb_mar'::public.paper_session_enum THEN 'march'
      WHEN 'may_jun'::public.paper_session_enum THEN 'june'
      WHEN 'oct_nov'::public.paper_session_enum THEN 'november'
    END;

    IF NOT EXISTS (
      SELECT 1
      FROM   public.published_grade_threshold_carry_forward_mappings m
      JOIN   public.grade_threshold_combinations c ON c.id = m.combination_id
      JOIN   public.grade_threshold_publications p ON p.id = c.publication_id
      WHERE  m.atlas_route_id = v_target_route_id
        AND  p.subject_id = v_us.subject_id
        AND  c.planner_eligibility = 'eligible'
    ) THEN
      RAISE EXCEPTION 'Carry-forward is unavailable because no published carry-forward evidence exists for your staged route'
        USING ERRCODE = 'P0003';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM   public.published_grade_threshold_carry_forward_mappings m
      JOIN   public.grade_threshold_combinations c ON c.id = m.combination_id
      JOIN   public.grade_threshold_publications p ON p.id = c.publication_id
      WHERE  m.atlas_route_id = v_target_route_id
        AND  p.subject_id = v_us.subject_id
        AND  c.planner_eligibility = 'eligible'
        AND  m.carried_exam_series = v_target_series
        AND  m.carried_exam_year = p_exam_year
    ) THEN
      RAISE EXCEPTION 'No published carry-forward evidence exists for % % on your staged route', v_target_series, p_exam_year
        USING ERRCODE = 'P0003';
    END IF;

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
    WHERE  m.atlas_route_id = v_target_route_id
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
      WHERE  m.atlas_route_id = v_target_route_id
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

  -- ── Persist stage result if provided ─────────────────────────────────────
  IF v_has_result THEN
    INSERT INTO public.subject_stage_results (
      user_subject_id, stage, result_type, score_obtained, score_maximum,
      exam_series, exam_year, carry_forward
    )
    VALUES (
      p_user_subject_id, 'as', p_result_type, p_score_obtained, p_score_maximum,
      p_exam_series, p_exam_year, p_carry_forward
    )
    ON CONFLICT (user_subject_id, stage, result_type, exam_series, exam_year) DO UPDATE
      SET score_obtained = EXCLUDED.score_obtained,
          score_maximum  = EXCLUDED.score_maximum,
          carry_forward  = EXCLUDED.carry_forward,
          updated_at     = NOW();
  END IF;

  -- ── Update user_subjects route and stage ─────────────────────────────────
  UPDATE public.user_subjects
  SET
    study_route      = CASE WHEN study_route = 'as_only' THEN 'staged'::public.study_route_enum ELSE study_route END,
    current_stage    = 'a2'::public.subject_stage_enum,
    a2_unlocked_at   = NOW(),
    a2_unlock_method = p_unlock_method,
    updated_at       = NOW()
  WHERE id = p_user_subject_id;

  -- ── Apply Paper Selections if needed ─────────────────────────────────────
  IF v_needs_paper_update THEN
    DELETE FROM public.subject_paper_selections
    WHERE  user_subject_id = p_user_subject_id;

    INSERT INTO public.subject_paper_selections (user_subject_id, component_name, paper_number, stage, subject_paper_id)
    SELECT p_user_subject_id, component_name, paper_number, stage, subject_paper_id
    FROM   temp_a2_route_selections;
  END IF;

  -- ── Auto-populate user_chapters for newly accessible active chapters ──────
  INSERT INTO public.user_chapters (user_id, chapter_id, notes_status)
  SELECT p_user_id, c.id, 'none'
  FROM   public.chapters c
  WHERE  c.subject_id = v_us.subject_id
    AND  c.is_active = TRUE
    AND  public.user_can_access_chapter(p_user_id, c.id)
  ON CONFLICT (user_id, chapter_id) DO NOTHING;

  -- ── Cancel inaccessible missions ─────────────────────────────────────────
  PERFORM public.cancel_inaccessible_missions(p_user_id, p_user_subject_id);
END;
$$;

COMMENT ON FUNCTION public.transition_to_a2(UUID, UUID, public.a2_unlock_method_enum, public.result_type_enum, SMALLINT, SMALLINT, public.paper_session_enum, SMALLINT, BOOLEAN, JSONB) IS
  'Atomically transitions enrollment to A2, validates carry-forward official maxima, converts as_only to staged, updates results, unlocks chapters, and cancels missions.';

REVOKE ALL ON FUNCTION public.transition_to_a2(UUID, UUID, public.a2_unlock_method_enum, public.result_type_enum, SMALLINT, SMALLINT, public.paper_session_enum, SMALLINT, BOOLEAN, JSONB) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.transition_to_a2(UUID, UUID, public.a2_unlock_method_enum, public.result_type_enum, SMALLINT, SMALLINT, public.paper_session_enum, SMALLINT, BOOLEAN, JSONB) TO authenticated, service_role;
