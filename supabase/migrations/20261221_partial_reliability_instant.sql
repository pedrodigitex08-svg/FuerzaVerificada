-- =============================================================================
-- FUERZA VERIFICADA — ESTUDIO DE CONFIABILIDAD PARCIAL CON ENTREGA INSTANTÁNEA
-- =============================================================================
-- Migración 100% idempotente para ejecutar en Supabase SQL Editor.
-- Incluye:
--   1. Tabla privada public.candidate_partial_reliability_reports con RLS solo Admin.
--   2. Políticas de Storage seguras en bucket 'documents' para prefijo 'partial-reports/%'.
--   3. RPC atómica SECURITY DEFINER public.request_partial_reliability_study(...)
--      con control estricto anti-doble cobro, entrega instantánea si existe pre-informe
--      y cola automática hacia /admin/estudios si aún no existe.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. ASEGURAR COLUMNAS ESPERADAS EN public.security_study_orders (NO-OP SI YA EXISTEN)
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

-- -----------------------------------------------------------------------------
-- 2. TABLA PRIVADA DE PRE-INFORMES: public.candidate_partial_reliability_reports
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.candidate_partial_reliability_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  verdict text NOT NULL CHECK (verdict IN ('favorable', 'no_favorable')),
  executive_summary text,
  report_pdf_url text NOT NULL,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- RLS ESTRICTO: SOLO usuarios con role = 'admin' en public.profiles
ALTER TABLE public.candidate_partial_reliability_reports ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.candidate_partial_reliability_reports FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.candidate_partial_reliability_reports TO authenticated;

DROP POLICY IF EXISTS "SuperAdmin gestiona pre-informes de confiabilidad parcial"
  ON public.candidate_partial_reliability_reports;

CREATE POLICY "SuperAdmin gestiona pre-informes de confiabilidad parcial"
  ON public.candidate_partial_reliability_reports
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'admin'
    )
  );

-- -----------------------------------------------------------------------------
-- 3. STORAGE PRIVADO ('documents') Y POLÍTICAS SEGURAS PARA 'partial-reports/%'
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', false)
ON CONFLICT (id) DO UPDATE SET public = false;

-- Mantener acceso intacto para documentos generales del bucket (CV, cédula, diplomas, reports/*)
-- excluyendo el prefijo restringido 'partial-reports/%' para evitar bypass de cobro.
DROP POLICY IF EXISTS "Lectura segura de documentos autenticados" ON storage.objects;
CREATE POLICY "Lectura segura de documentos autenticados"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'documents'
    AND name NOT LIKE 'partial-reports/%'
  );

DROP POLICY IF EXISTS "Usuarios autenticados suben documentos" ON storage.objects;
CREATE POLICY "Usuarios autenticados suben documentos"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'documents'
    AND name NOT LIKE 'partial-reports/%'
  );

DROP POLICY IF EXISTS "Usuarios autenticados actualizan documentos" ON storage.objects;
CREATE POLICY "Usuarios autenticados actualizan documentos"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'documents'
    AND name NOT LIKE 'partial-reports/%'
  );

-- Lectura de 'partial-reports/%': ÚNICAMENTE SuperAdmin o Empresa con orden pagada
-- cuya columna report_pdf_url coincida con este archivo.
DROP POLICY IF EXISTS "Lectura autorizada de informes de confiabilidad parcial" ON storage.objects;
CREATE POLICY "Lectura autorizada de informes de confiabilidad parcial"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'documents'
    AND name LIKE 'partial-reports/%'
    AND (
      EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.role = 'admin'
      )
      OR EXISTS (
        SELECT 1
        FROM public.security_study_orders o
        INNER JOIN public.companies c ON c.id = o.company_id
        WHERE c.owner_id = auth.uid()
          AND o.report_pdf_url IS NOT NULL
          AND (
            o.report_pdf_url = storage.objects.name
            OR right(o.report_pdf_url, length(storage.objects.name) + 11) = '/documents/' || storage.objects.name
          )
      )
    )
  );

-- Escritura de 'partial-reports/%': ÚNICAMENTE SuperAdmin
DROP POLICY IF EXISTS "SuperAdmin sube informes de confiabilidad parcial" ON storage.objects;
CREATE POLICY "SuperAdmin sube informes de confiabilidad parcial"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'documents'
    AND name LIKE 'partial-reports/%'
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "SuperAdmin actualiza informes de confiabilidad parcial" ON storage.objects;
CREATE POLICY "SuperAdmin actualiza informes de confiabilidad parcial"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'documents'
    AND name LIKE 'partial-reports/%'
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "SuperAdmin elimina informes de confiabilidad parcial" ON storage.objects;
CREATE POLICY "SuperAdmin elimina informes de confiabilidad parcial"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'documents'
    AND name LIKE 'partial-reports/%'
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'admin'
    )
  );

-- -----------------------------------------------------------------------------
-- 4. RPC ATÓMICA SECURITY DEFINER: public.request_partial_reliability_study
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.request_partial_reliability_study(
  p_company_id uuid,
  p_candidate_id uuid,
  p_application_id uuid DEFAULT NULL,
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

  v_prereport record;
  v_has_prereport boolean := false;

  v_existing record;
  v_order_id uuid;

  v_final_status text;
  v_final_verdict text;
  v_final_summary text;
  v_final_pdf_url text;
  v_delivered_instantly boolean := false;

  v_cand_name text;
  v_cand_national_id text;
  v_cand_phone text;
  v_cand_city text;
  v_clean_notes text;
  v_default_summary text;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Debes iniciar sesión para realizar esta solicitud.';
  END IF;

  IF p_company_id IS NULL OR p_candidate_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_PARAMS: Empresa y candidato son obligatorios.';
  END IF;

  -- 1. Validar identidad (dueño de p_company_id o SuperAdmin) y bloquear fila de empresa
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

  -- Consultar si el SuperAdmin ya cargó un pre-informe para este candidato
  SELECT verdict, executive_summary, report_pdf_url
  INTO v_prereport
  FROM public.candidate_partial_reliability_reports
  WHERE candidate_id = p_candidate_id
  LIMIT 1;

  v_has_prereport := FOUND;

  IF v_has_prereport THEN
    v_default_summary := COALESCE(
      NULLIF(trim(v_prereport.executive_summary), ''),
      CASE
        WHEN v_prereport.verdict = 'favorable'
          THEN 'Concepto favorable tras consulta en plataformas privadas y del Estado.'
        ELSE 'Concepto no favorable según hallazgos en plataformas privadas y del Estado.'
      END
    );
  END IF;

  -- 2. Control estricto anti-doble cobro por empresa + candidato (estudio parcial)
  SELECT
    id,
    status::text AS status_text,
    final_concept,
    report_pdf_url
  INTO v_existing
  FROM public.security_study_orders
  WHERE company_id = p_company_id
    AND candidate_id = p_candidate_id
    AND (
      study_type = 'verificacion_antecedentes'
      OR (
        COALESCE(include_background_check, false) = true
        AND COALESCE(include_polygraph, false) = false
        AND COALESCE(include_home_visit, false) = false
      )
    )
  ORDER BY created_at DESC
  LIMIT 1;

  IF FOUND THEN
    v_order_id := v_existing.id;
    v_final_status := v_existing.status_text;
    v_final_summary := NULLIF(trim(COALESCE(v_existing.final_concept, '')), '');
    v_final_pdf_url := NULLIF(trim(COALESCE(v_existing.report_pdf_url, '')), '');

    -- Si la orden previa aún estaba pendiente/solicitada y ya existe pre-informe del Admin,
    -- actualizar esta misma orden SIN descontar ningún crédito adicional.
    IF v_existing.status_text IN ('solicitado', 'pendiente') AND v_has_prereport THEN
      IF v_prereport.verdict = 'favorable' THEN
        UPDATE public.security_study_orders
        SET status = 'aprobado',
            final_concept = v_default_summary,
            report_pdf_url = v_prereport.report_pdf_url,
            updated_at = now()
        WHERE id = v_order_id;

        v_final_status := 'aprobado';
      ELSE
        UPDATE public.security_study_orders
        SET status = 'rechazado_riesgo',
            final_concept = v_default_summary,
            report_pdf_url = v_prereport.report_pdf_url,
            updated_at = now()
        WHERE id = v_order_id;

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

  -- 3. Sin orden previa: validar saldo y descontar 1 crédito de forma atómica
  IF v_current_credits < 1 THEN
    RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
  END IF;

  v_remaining_credits := v_current_credits - 1;

  UPDATE public.companies
  SET credits_security_studies = v_remaining_credits
  WHERE id = p_company_id;

  -- Resolver datos básicos del candidato para trazabilidad completa en la orden y ledger
  SELECT p.full_name, p.phone_whatsapp
  INTO v_cand_name, v_cand_phone
  FROM public.profiles p
  WHERE p.id = p_candidate_id;

  SELECT cp.national_id, cp.city
  INTO v_cand_national_id, v_cand_city
  FROM public.candidate_profiles cp
  WHERE cp.user_id = p_candidate_id;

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
    'Estudio de Confiabilidad Parcial (plataformas privadas y del Estado) - ' ||
      COALESCE(NULLIF(trim(v_cand_name), ''), p_candidate_id::text)
  );

  v_clean_notes := NULLIF(trim(COALESCE(p_notes, '')), '');

  -- 4A. Si EXISTE pre-informe cargado por SuperAdmin -> entrega instantánea
  IF v_has_prereport THEN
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
        p_candidate_id,
        p_application_id,
        'verificacion_antecedentes',
        true,
        false,
        false,
        false,
        NULLIF(trim(COALESCE(v_cand_name, '')), ''),
        NULLIF(trim(COALESCE(v_cand_national_id, '')), ''),
        NULLIF(trim(COALESCE(v_cand_phone, '')), ''),
        NULLIF(trim(COALESCE(v_cand_city, '')), ''),
        COALESCE(v_clean_notes, 'Estudio de Confiabilidad Parcial (entrega instantánea)'),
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
        p_candidate_id,
        p_application_id,
        'verificacion_antecedentes',
        true,
        false,
        false,
        false,
        NULLIF(trim(COALESCE(v_cand_name, '')), ''),
        NULLIF(trim(COALESCE(v_cand_national_id, '')), ''),
        NULLIF(trim(COALESCE(v_cand_phone, '')), ''),
        NULLIF(trim(COALESCE(v_cand_city, '')), ''),
        COALESCE(v_clean_notes, 'Estudio de Confiabilidad Parcial (entrega instantánea)'),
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

  -- 4B. Si NO EXISTE pre-informe -> crear orden en cola 'solicitado' para /admin/estudios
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
    p_candidate_id,
    p_application_id,
    'verificacion_antecedentes',
    true,
    false,
    false,
    false,
    NULLIF(trim(COALESCE(v_cand_name, '')), ''),
    NULLIF(trim(COALESCE(v_cand_national_id, '')), ''),
    NULLIF(trim(COALESCE(v_cand_phone, '')), ''),
    NULLIF(trim(COALESCE(v_cand_city, '')), ''),
    COALESCE(v_clean_notes, 'Estudio de Confiabilidad Parcial (consulta en plataformas privadas y del Estado)'),
    'solicitado',
    NULL,
    'Solicitud en validación en plataformas privadas y del Estado.',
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

GRANT EXECUTE ON FUNCTION public.request_partial_reliability_study(uuid, uuid, uuid, text) TO authenticated;
