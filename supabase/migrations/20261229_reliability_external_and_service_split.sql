-- =============================================================================
-- FUERZA VERIFICADA — ESTUDIOS DE CONFIABILIDAD EXTERNOS Y SEPARACIÓN DE SERVICIOS
-- =============================================================================
-- Migración 100% idempotente para ejecutar en Supabase SQL Editor.
-- NO modifica storage.objects ni sus políticas RLS (FV_Storage_* y partial-reports/%).
-- Incluye:
--   1. Garantiza que public.security_study_orders.candidate_id admita NULL para
--      evaluados externos (is_external_candidate = true) y agrega índice funcional
--      por (company_id, cédula normalizada) para estudios parciales de confiabilidad.
--   2. Crea la RPC atómica SECURITY DEFINER:
--      public.request_external_partial_reliability_study(...)
--      con cruce inteligente por cédula contra candidate_profiles + pre-informes,
--      control estricto anti-doble cobro y cola automática hacia /admin/estudios.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. GARANTIZAR NULLABILITY DE candidate_id E ÍNDICE FUNCIONAL DE CONSULTA
-- -----------------------------------------------------------------------------
ALTER TABLE public.security_study_orders
  ADD COLUMN IF NOT EXISTS study_type text DEFAULT 'combo_integral_poligrafo_visita',
  ADD COLUMN IF NOT EXISTS include_polygraph boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS include_home_visit boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS include_background_check boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_external_candidate boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS evaluated_name text,
  ADD COLUMN IF NOT EXISTS evaluated_national_id text,
  ADD COLUMN IF NOT EXISTS evaluated_phone text,
  ADD COLUMN IF NOT EXISTS evaluated_city text,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'security_study_orders'
      AND column_name = 'candidate_id'
      AND is_nullable = 'NO'
  ) THEN
    ALTER TABLE public.security_study_orders
      ALTER COLUMN candidate_id DROP NOT NULL;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_security_study_orders_company_norm_doc_partial
  ON public.security_study_orders (
    company_id,
    upper(regexp_replace(COALESCE(evaluated_national_id, ''), '[^0-9A-Za-z]', '', 'g'))
  )
  WHERE (
    study_type = 'verificacion_antecedentes'
    OR (
      COALESCE(include_background_check, false) = true
      AND COALESCE(include_polygraph, false) = false
      AND COALESCE(include_home_visit, false) = false
    )
  );

-- -----------------------------------------------------------------------------
-- 2. RPC ATÓMICA SECURITY DEFINER: public.request_external_partial_reliability_study
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.request_external_partial_reliability_study(
  p_company_id uuid,
  p_evaluated_name text,
  p_evaluated_national_id text,
  p_evaluated_phone text DEFAULT NULL,
  p_evaluated_city text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_caller_role text;
  v_owner_id uuid;
  v_current_credits integer := 0;
  v_remaining_credits integer := 0;

  v_clean_name text;
  v_norm_doc text;
  v_clean_phone text;
  v_clean_city text;
  v_clean_notes text;

  v_matched_candidate_id uuid := NULL;
  v_cand_name text;
  v_cand_phone text;
  v_cand_city text;

  v_prereport record;
  v_has_prereport boolean := false;
  v_default_summary text;

  v_existing record;
  v_order_id uuid;

  v_final_status text;
  v_final_verdict text;
  v_final_summary text;
  v_final_pdf_url text;
  v_delivered_instantly boolean := false;
BEGIN
  -- 1. Validar sesión, parámetros obligatorios y pertenencia de la empresa
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Debes iniciar sesión para realizar esta solicitud.';
  END IF;

  v_clean_name := NULLIF(trim(COALESCE(p_evaluated_name, '')), '');
  v_norm_doc := upper(regexp_replace(trim(COALESCE(p_evaluated_national_id, '')), '[^0-9A-Za-z]', '', 'g'));
  v_clean_phone := NULLIF(trim(COALESCE(p_evaluated_phone, '')), '');
  v_clean_city := NULLIF(trim(COALESCE(p_evaluated_city, '')), '');
  v_clean_notes := NULLIF(trim(COALESCE(p_notes, '')), '');

  IF p_company_id IS NULL OR v_clean_name IS NULL OR v_norm_doc = '' THEN
    RAISE EXCEPTION 'INVALID_PARAMS: Empresa, nombre completo y número de documento son obligatorios.';
  END IF;

  SELECT role::text
  INTO v_caller_role
  FROM public.profiles
  WHERE id = v_caller_id;

  SELECT owner_id, COALESCE(credits_security_studies, 0)
  INTO v_owner_id, v_current_credits
  FROM public.companies
  WHERE id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'COMPANY_NOT_FOUND: Empresa no encontrada (%).', p_company_id;
  END IF;

  IF v_owner_id <> v_caller_id AND COALESCE(v_caller_role, '') <> 'admin' THEN
    RAISE EXCEPTION 'FORBIDDEN: No autorizado para descontar créditos de esta empresa.';
  END IF;

  -- 2. Cruce inteligente por cédula normalizada contra candidatos registrados y pre-informes
  SELECT cp.user_id, cp.city
  INTO v_matched_candidate_id, v_cand_city
  FROM public.candidate_profiles cp
  WHERE upper(regexp_replace(COALESCE(cp.national_id, ''), '[^0-9A-Za-z]', '', 'g')) = v_norm_doc
  ORDER BY
    EXISTS (
      SELECT 1
      FROM public.candidate_partial_reliability_reports r
      WHERE r.candidate_id = cp.user_id
    ) DESC,
    cp.updated_at DESC NULLS LAST
  LIMIT 1;

  IF v_matched_candidate_id IS NOT NULL THEN
    SELECT p.full_name, p.phone_whatsapp
    INTO v_cand_name, v_cand_phone
    FROM public.profiles p
    WHERE p.id = v_matched_candidate_id;

    SELECT verdict, executive_summary, report_pdf_url
    INTO v_prereport
    FROM public.candidate_partial_reliability_reports
    WHERE candidate_id = v_matched_candidate_id
    LIMIT 1;

    v_has_prereport := FOUND;

    IF v_has_prereport THEN
      v_default_summary := COALESCE(
        NULLIF(trim(v_prereport.executive_summary), ''),
        CASE
          WHEN v_prereport.verdict = 'favorable'
            THEN 'Concepto favorable tras consulta en plataformas públicas y privadas.'
          ELSE 'Concepto no favorable según hallazgos en plataformas públicas y privadas.'
        END
      );
    END IF;
  END IF;

  -- 3. Control estricto anti-doble cobro por empresa + candidato cruzado o cédula normalizada
  SELECT
    id,
    candidate_id,
    is_external_candidate,
    status::text AS status_text,
    final_concept,
    report_pdf_url
  INTO v_existing
  FROM public.security_study_orders
  WHERE company_id = p_company_id
    AND (
      study_type = 'verificacion_antecedentes'
      OR (
        COALESCE(include_background_check, false) = true
        AND COALESCE(include_polygraph, false) = false
        AND COALESCE(include_home_visit, false) = false
      )
    )
    AND (
      (v_matched_candidate_id IS NOT NULL AND candidate_id = v_matched_candidate_id)
      OR upper(regexp_replace(COALESCE(evaluated_national_id, ''), '[^0-9A-Za-z]', '', 'g')) = v_norm_doc
    )
  ORDER BY created_at DESC
  LIMIT 1;

  IF FOUND THEN
    v_order_id := v_existing.id;
    v_final_status := v_existing.status_text;
    v_final_summary := NULLIF(trim(COALESCE(v_existing.final_concept, '')), '');
    v_final_pdf_url := NULLIF(trim(COALESCE(v_existing.report_pdf_url, '')), '');

    -- Sincronizar con el pre-informe más reciente del Admin si existe y difiere, SIN cobrar crédito
    IF v_has_prereport THEN
      IF v_prereport.verdict = 'favorable' THEN
        IF v_existing.status_text IS DISTINCT FROM 'aprobado'
           OR v_existing.final_concept IS DISTINCT FROM v_default_summary
           OR v_existing.report_pdf_url IS DISTINCT FROM v_prereport.report_pdf_url
           OR v_existing.candidate_id IS DISTINCT FROM v_matched_candidate_id
        THEN
          UPDATE public.security_study_orders
          SET candidate_id = COALESCE(candidate_id, v_matched_candidate_id),
              is_external_candidate = false,
              status = 'aprobado',
              final_concept = v_default_summary,
              report_pdf_url = v_prereport.report_pdf_url,
              updated_at = now()
          WHERE id = v_order_id;
        END IF;

        v_final_status := 'aprobado';
      ELSE
        IF v_existing.status_text IS DISTINCT FROM 'rechazado_riesgo'
           OR v_existing.final_concept IS DISTINCT FROM v_default_summary
           OR v_existing.report_pdf_url IS DISTINCT FROM v_prereport.report_pdf_url
           OR v_existing.candidate_id IS DISTINCT FROM v_matched_candidate_id
        THEN
          UPDATE public.security_study_orders
          SET candidate_id = COALESCE(candidate_id, v_matched_candidate_id),
              is_external_candidate = false,
              status = 'rechazado_riesgo',
              final_concept = v_default_summary,
              report_pdf_url = v_prereport.report_pdf_url,
              updated_at = now()
          WHERE id = v_order_id;
        END IF;

        v_final_status := 'rechazado_riesgo';
      END IF;

      v_final_summary := v_default_summary;
      v_final_pdf_url := v_prereport.report_pdf_url;
    END IF;

    IF v_final_status = 'aprobado' THEN
      v_final_verdict := 'favorable';
      v_delivered_instantly := true;
    ELSIF v_final_status = 'rechazado_riesgo' THEN
      v_final_verdict := 'no_favorable';
      v_delivered_instantly := true;
    ELSE
      v_final_verdict := NULL;
      v_delivered_instantly := false;
    END IF;

    RETURN jsonb_build_object(
      'already_purchased', true,
      'delivered_instantly', v_delivered_instantly,
      'order_id', v_order_id,
      'status', v_final_status,
      'verdict', v_final_verdict,
      'executive_summary', v_final_summary,
      'report_pdf_url', v_final_pdf_url,
      'remaining_credits', v_current_credits
    );
  END IF;

  -- 4. Sin orden previa: validar saldo y descontar 1 crédito de forma atómica
  IF v_current_credits < 1 THEN
    RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
  END IF;

  v_remaining_credits := v_current_credits - 1;

  UPDATE public.companies
  SET credits_security_studies = v_remaining_credits
  WHERE id = p_company_id;

  -- Registrar movimiento -1 en el libro contable de créditos
  INSERT INTO public.company_credit_transactions (
    company_id,
    actor_id,
    transaction_type,
    plan_id,
    delta_security_studies,
    delta_job_posts,
    delta_featured,
    delta_urgent,
    delta_flash,
    delta_confidential,
    notes
  )
  VALUES (
    p_company_id,
    v_caller_id,
    'security_study_order',
    NULL,
    -1,
    0,
    0,
    0,
    0,
    0,
    'Estudio de Confiabilidad externo (plataformas públicas y privadas) - '
      || v_clean_name || ' (' || v_norm_doc || ')'
  );

  -- 5A. Si la cédula cruzó con un pre-informe del Admin -> entrega instantánea
  IF v_has_prereport AND v_matched_candidate_id IS NOT NULL THEN
    IF v_prereport.verdict = 'favorable' THEN
      INSERT INTO public.security_study_orders (
        company_id,
        candidate_id,
        application_id,
        study_type,
        include_background_check,
        include_home_visit,
        include_polygraph,
        is_external_candidate,
        evaluated_name,
        evaluated_national_id,
        evaluated_phone,
        evaluated_city,
        notes,
        status,
        scheduled_date,
        final_concept,
        report_pdf_url,
        updated_at
      )
      VALUES (
        p_company_id,
        v_matched_candidate_id,
        NULL,
        'verificacion_antecedentes',
        true,
        false,
        false,
        false,
        COALESCE(NULLIF(trim(v_cand_name), ''), v_clean_name),
        v_norm_doc,
        COALESCE(v_clean_phone, NULLIF(trim(COALESCE(v_cand_phone, '')), '')),
        COALESCE(v_clean_city, NULLIF(trim(COALESCE(v_cand_city, '')), '')),
        COALESCE(v_clean_notes, 'Estudio de Confiabilidad por cédula (entrega instantánea)'),
        'aprobado',
        NULL,
        v_default_summary,
        v_prereport.report_pdf_url,
        now()
      )
      RETURNING id INTO v_order_id;

      v_final_status := 'aprobado';
    ELSE
      INSERT INTO public.security_study_orders (
        company_id,
        candidate_id,
        application_id,
        study_type,
        include_background_check,
        include_home_visit,
        include_polygraph,
        is_external_candidate,
        evaluated_name,
        evaluated_national_id,
        evaluated_phone,
        evaluated_city,
        notes,
        status,
        scheduled_date,
        final_concept,
        report_pdf_url,
        updated_at
      )
      VALUES (
        p_company_id,
        v_matched_candidate_id,
        NULL,
        'verificacion_antecedentes',
        true,
        false,
        false,
        false,
        COALESCE(NULLIF(trim(v_cand_name), ''), v_clean_name),
        v_norm_doc,
        COALESCE(v_clean_phone, NULLIF(trim(COALESCE(v_cand_phone, '')), '')),
        COALESCE(v_clean_city, NULLIF(trim(COALESCE(v_cand_city, '')), '')),
        COALESCE(v_clean_notes, 'Estudio de Confiabilidad por cédula (entrega instantánea)'),
        'rechazado_riesgo',
        NULL,
        v_default_summary,
        v_prereport.report_pdf_url,
        now()
      )
      RETURNING id INTO v_order_id;

      v_final_status := 'rechazado_riesgo';
    END IF;

    RETURN jsonb_build_object(
      'already_purchased', false,
      'delivered_instantly', true,
      'order_id', v_order_id,
      'status', v_final_status,
      'verdict', v_prereport.verdict,
      'executive_summary', v_default_summary,
      'report_pdf_url', v_prereport.report_pdf_url,
      'remaining_credits', v_remaining_credits
    );
  END IF;

  -- 5B. Sin pre-informe -> crear orden en cola 'solicitado' para /admin/estudios
  INSERT INTO public.security_study_orders (
    company_id,
    candidate_id,
    application_id,
    study_type,
    include_background_check,
    include_home_visit,
    include_polygraph,
    is_external_candidate,
    evaluated_name,
    evaluated_national_id,
    evaluated_phone,
    evaluated_city,
    notes,
    status,
    scheduled_date,
    final_concept,
    report_pdf_url,
    updated_at
  )
  VALUES (
    p_company_id,
    v_matched_candidate_id,
    NULL,
    'verificacion_antecedentes',
    true,
    false,
    false,
    (v_matched_candidate_id IS NULL),
    v_clean_name,
    v_norm_doc,
    COALESCE(v_clean_phone, NULLIF(trim(COALESCE(v_cand_phone, '')), '')),
    COALESCE(v_clean_city, NULLIF(trim(COALESCE(v_cand_city, '')), '')),
    COALESCE(v_clean_notes, 'Estudio de Confiabilidad externo (plataformas públicas y privadas)'),
    'solicitado',
    NULL,
    'Solicitud en validación en plataformas públicas y privadas.',
    NULL,
    now()
  )
  RETURNING id INTO v_order_id;

  RETURN jsonb_build_object(
    'already_purchased', false,
    'delivered_instantly', false,
    'order_id', v_order_id,
    'status', 'solicitado',
    'verdict', NULL,
    'executive_summary', NULL,
    'report_pdf_url', NULL,
    'remaining_credits', v_remaining_credits
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_external_partial_reliability_study(uuid, text, text, text, text, text) TO authenticated;
