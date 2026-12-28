-- =============================================================================
-- FUERZA VERIFICADA — MÓDULO MULTIUSUARIO "MI EQUIPO" (ADMIN & RECLUTADOR)
-- =============================================================================
-- Migración 100% idempotente para ejecutar en Supabase SQL Editor.
--
-- Incluye:
--   1. Tabla public.company_members (roles 'admin' y 'recruiter', estados
--      'pending', 'active', 'disabled') + backfill idempotente de propietarios
--      actuales + triggers de sincronización de propietario y activación.
--   2. Columna de autoría public.job_posts.created_by + backfill e índice.
--   3. Funciones SECURITY DEFINER:
--      - public.is_company_member(p_company_id uuid, p_require_admin boolean DEFAULT false)
--      - public.get_my_company_context()
--   4. Actualización quirúrgica de RLS en company_members, companies, job_posts,
--      applications, company_talent_pool, security_study_orders y
--      company_credit_transactions.
--   5. Actualización quirúrgica en storage.objects ÚNICAMENTE de la política
--      "Lectura autorizada de informes de confiabilidad parcial" preservando
--      intactas todas las políticas FV_Storage_* y el aislamiento partial-reports/%.
--   6. Actualización de RPCs transaccionales con is_company_member y actor_id:
--      - public.create_security_study_order
--      - public.request_partial_reliability_study
--      - public.request_external_partial_reliability_study
--      - public.consume_job_publication_credits
--      - public.request_security_study_order (compatibilidad)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. TABLA public.company_members, ÍNDICES, BACKFILL Y TRIGGERS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.company_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL,
  phone text,
  role text NOT NULL CHECK (role IN ('admin', 'recruiter')),
  is_owner boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'disabled')),
  invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_company_members_user_id
  ON public.company_members (user_id);

CREATE INDEX IF NOT EXISTS idx_company_members_company_status
  ON public.company_members (company_id, status);

CREATE INDEX IF NOT EXISTS idx_company_members_company_role
  ON public.company_members (company_id, role);

-- Backfill automático idempotente: todo propietario actual queda como admin activo propietario
INSERT INTO public.company_members (
  company_id,
  user_id,
  email,
  full_name,
  phone,
  role,
  is_owner,
  status,
  invited_by,
  created_at,
  updated_at
)
SELECT
  c.id AS company_id,
  c.owner_id AS user_id,
  lower(
    COALESCE(
      NULLIF(trim(p.email), ''),
      NULLIF(trim(u.email), ''),
      'propietario-' || substr(c.owner_id::text, 1, 8) || '@fuerzaverificada.local'
    )
  ) AS email,
  COALESCE(
    NULLIF(trim(p.full_name), ''),
    NULLIF(trim(c.contact_person), ''),
    NULLIF(trim(c.company_name), ''),
    'Administrador Principal'
  ) AS full_name,
  COALESCE(
    NULLIF(trim(p.phone_whatsapp), ''),
    NULLIF(trim(c.contact_phone), '')
  ) AS phone,
  'admin' AS role,
  true AS is_owner,
  'active' AS status,
  c.owner_id AS invited_by,
  COALESCE(c.created_at, now()) AS created_at,
  now() AS updated_at
FROM public.companies c
INNER JOIN auth.users u ON u.id = c.owner_id
LEFT JOIN public.profiles p ON p.id = c.owner_id
ON CONFLICT (company_id, user_id) DO UPDATE
SET is_owner = true,
    role = 'admin',
    status = 'active',
    updated_at = now()
WHERE public.company_members.is_owner = false
   OR public.company_members.role <> 'admin'
   OR public.company_members.status <> 'active';

-- Trigger: al crear una nueva empresa en public.companies, registrar automáticamente a su owner_id
CREATE OR REPLACE FUNCTION public.ensure_owner_in_company_members()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
  v_name text;
  v_phone text;
BEGIN
  IF NEW.owner_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT
    lower(COALESCE(NULLIF(trim(p.email), ''), NULLIF(trim(u.email), ''), 'propietario@fuerzaverificada.local')),
    COALESCE(NULLIF(trim(p.full_name), ''), NULLIF(trim(NEW.contact_person), ''), NULLIF(trim(NEW.company_name), ''), 'Administrador Principal'),
    COALESCE(NULLIF(trim(p.phone_whatsapp), ''), NULLIF(trim(NEW.contact_phone), ''))
  INTO v_email, v_name, v_phone
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.id = u.id
  WHERE u.id = NEW.owner_id;

  IF FOUND THEN
    INSERT INTO public.company_members (
      company_id,
      user_id,
      email,
      full_name,
      phone,
      role,
      is_owner,
      status,
      invited_by
    )
    VALUES (
      NEW.id,
      NEW.owner_id,
      v_email,
      v_name,
      v_phone,
      'admin',
      true,
      'active',
      NEW.owner_id
    )
    ON CONFLICT (company_id, user_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ensure_owner_in_company_members ON public.companies;
CREATE TRIGGER trg_ensure_owner_in_company_members
  AFTER INSERT ON public.companies
  FOR EACH ROW
  EXECUTE FUNCTION public.ensure_owner_in_company_members();

-- Trigger en auth.users para activar automáticamente miembros 'pending' al confirmar correo o iniciar sesión
CREATE OR REPLACE FUNCTION public.activate_pending_company_member_on_auth()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (
    (NEW.email_confirmed_at IS NOT NULL AND OLD.email_confirmed_at IS NULL)
    OR (NEW.last_sign_in_at IS NOT NULL AND OLD.last_sign_in_at IS DISTINCT FROM NEW.last_sign_in_at)
  ) THEN
    UPDATE public.company_members
    SET status = 'active',
        updated_at = now()
    WHERE user_id = NEW.id
      AND status = 'pending';
  END IF;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  DROP TRIGGER IF EXISTS trg_activate_pending_company_member_on_auth ON auth.users;
  CREATE TRIGGER trg_activate_pending_company_member_on_auth
    AFTER UPDATE OF email_confirmed_at, last_sign_in_at ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.activate_pending_company_member_on_auth();
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'No se pudo crear trigger en auth.users; get_my_company_context() realizará la activación automática al iniciar sesión.';
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. AUTORÍA EN VACANTES (public.job_posts.created_by)
-- -----------------------------------------------------------------------------
ALTER TABLE public.job_posts
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- Backfill idempotente para vacantes históricas sin created_by
UPDATE public.job_posts jp
SET created_by = c.owner_id
FROM public.companies c
WHERE jp.company_id = c.id
  AND jp.created_by IS NULL
  AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = c.owner_id);

CREATE INDEX IF NOT EXISTS idx_job_posts_company_created_by
  ON public.job_posts (company_id, created_by);

-- -----------------------------------------------------------------------------
-- 3. FUNCIONES CENTRALES SECURITY DEFINER
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_company_member(
  p_company_id uuid,
  p_require_admin boolean DEFAULT false
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR p_company_id IS NULL THEN
    RETURN false;
  END IF;

  -- 1. SuperAdmin de plataforma tiene acceso total
  IF EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = v_uid
      AND p.role = 'admin'
  ) THEN
    RETURN true;
  END IF;

  -- 2. Propietario principal de la empresa (siempre tiene privilegios admin)
  IF EXISTS (
    SELECT 1
    FROM public.companies c
    WHERE c.id = p_company_id
      AND c.owner_id = v_uid
  ) THEN
    RETURN true;
  END IF;

  -- 3. Miembro activo en public.company_members
  RETURN EXISTS (
    SELECT 1
    FROM public.company_members cm
    WHERE cm.company_id = p_company_id
      AND cm.user_id = v_uid
      AND cm.status = 'active'
      AND (NOT COALESCE(p_require_admin, false) OR cm.role = 'admin')
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_company_member(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_company_context()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_member record;
  v_company record;
  v_profile record;
  v_effective_status text;
  v_new_member_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN NULL;
  END IF;

  -- 1. Buscar membresía en public.company_members (priorizando propietario y cuentas activas/pendientes)
  SELECT
    cm.id,
    cm.company_id,
    cm.role,
    cm.is_owner,
    cm.status,
    cm.full_name,
    cm.email
  INTO v_member
  FROM public.company_members cm
  WHERE cm.user_id = v_uid
  ORDER BY
    cm.is_owner DESC,
    CASE cm.status
      WHEN 'active' THEN 1
      WHEN 'pending' THEN 2
      ELSE 3
    END ASC,
    cm.created_at ASC
  LIMIT 1;

  IF FOUND THEN
    v_effective_status := v_member.status;

    -- Activar automáticamente en el primer ingreso autenticado si estaba en 'pending'
    IF v_member.status = 'pending' THEN
      UPDATE public.company_members
      SET status = 'active',
          updated_at = now()
      WHERE id = v_member.id
        AND status = 'pending';

      v_effective_status := 'active';
    END IF;

    RETURN jsonb_build_object(
      'company_id', v_member.company_id,
      'member_id', v_member.id,
      'member_role', v_member.role,
      'is_owner', v_member.is_owner,
      'status', v_effective_status,
      'full_name', v_member.full_name,
      'email', v_member.email
    );
  END IF;

  -- 2. Respaldo para propietarios heredados cuya fila aún no estuviera en company_members
  SELECT c.id, c.company_name, c.contact_person, c.contact_phone
  INTO v_company
  FROM public.companies c
  WHERE c.owner_id = v_uid
  ORDER BY c.created_at ASC
  LIMIT 1;

  IF FOUND THEN
    SELECT p.full_name, p.email, p.phone_whatsapp
    INTO v_profile
    FROM public.profiles p
    WHERE p.id = v_uid;

    INSERT INTO public.company_members (
      company_id,
      user_id,
      email,
      full_name,
      phone,
      role,
      is_owner,
      status,
      invited_by
    )
    VALUES (
      v_company.id,
      v_uid,
      lower(COALESCE(NULLIF(trim(v_profile.email), ''), 'propietario@fuerzaverificada.local')),
      COALESCE(NULLIF(trim(v_profile.full_name), ''), NULLIF(trim(v_company.contact_person), ''), NULLIF(trim(v_company.company_name), ''), 'Administrador Principal'),
      COALESCE(NULLIF(trim(v_profile.phone_whatsapp), ''), NULLIF(trim(v_company.contact_phone), '')),
      'admin',
      true,
      'active',
      v_uid
    )
    ON CONFLICT (company_id, user_id) DO UPDATE
    SET is_owner = true,
        role = 'admin',
        status = 'active',
        updated_at = now()
    RETURNING id INTO v_new_member_id;

    RETURN jsonb_build_object(
      'company_id', v_company.id,
      'member_id', v_new_member_id,
      'member_role', 'admin',
      'is_owner', true,
      'status', 'active',
      'full_name', COALESCE(NULLIF(trim(v_profile.full_name), ''), NULLIF(trim(v_company.contact_person), ''), 'Administrador Principal'),
      'email', lower(COALESCE(NULLIF(trim(v_profile.email), ''), ''))
    );
  END IF;

  RETURN NULL;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_company_context() TO authenticated;

-- -----------------------------------------------------------------------------
-- 4. ACTUALIZACIÓN QUIRÚRGICA DE POLÍTICAS RLS
-- -----------------------------------------------------------------------------

-- 4.1 public.company_members
ALTER TABLE public.company_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_members FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_members TO authenticated;

DROP POLICY IF EXISTS "Miembros activos consultan equipo de su empresa" ON public.company_members;
CREATE POLICY "Miembros activos consultan equipo de su empresa"
  ON public.company_members FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_company_member(company_id, false)
  );

DROP POLICY IF EXISTS "Administradores agregan miembros de empresa" ON public.company_members;
CREATE POLICY "Administradores agregan miembros de empresa"
  ON public.company_members FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_company_member(company_id, true)
    AND is_owner = false
  );

DROP POLICY IF EXISTS "Administradores actualizan miembros no propietarios" ON public.company_members;
CREATE POLICY "Administradores actualizan miembros no propietarios"
  ON public.company_members FOR UPDATE
  TO authenticated
  USING (
    public.is_company_member(company_id, true)
    AND is_owner = false
  )
  WITH CHECK (
    public.is_company_member(company_id, true)
    AND is_owner = false
  );

DROP POLICY IF EXISTS "Administradores eliminan miembros no propietarios" ON public.company_members;
CREATE POLICY "Administradores eliminan miembros no propietarios"
  ON public.company_members FOR DELETE
  TO authenticated
  USING (
    public.is_company_member(company_id, true)
    AND is_owner = false
  );

-- 4.2 public.companies (mantener lectura pública para portal de vacantes + SELECT miembros + UPDATE solo admins)
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Empresas gestionan su propio registro" ON public.companies;

DROP POLICY IF EXISTS "Miembros activos consultan su empresa" ON public.companies;
CREATE POLICY "Miembros activos consultan su empresa"
  ON public.companies FOR SELECT
  TO authenticated
  USING (public.is_company_member(id, false));

DROP POLICY IF EXISTS "Propietarios y SuperAdmin registran empresa" ON public.companies;
CREATE POLICY "Propietarios y SuperAdmin registran empresa"
  ON public.companies FOR INSERT
  TO authenticated
  WITH CHECK (
    owner_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "Administradores actualizan datos de su empresa" ON public.companies;
CREATE POLICY "Administradores actualizan datos de su empresa"
  ON public.companies FOR UPDATE
  TO authenticated
  USING (public.is_company_member(id, true))
  WITH CHECK (public.is_company_member(id, true));

DROP POLICY IF EXISTS "Propietarios y SuperAdmin eliminan empresa" ON public.companies;
CREATE POLICY "Propietarios y SuperAdmin eliminan empresa"
  ON public.companies FOR DELETE
  TO authenticated
  USING (
    owner_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

-- 4.3 public.job_posts
ALTER TABLE public.job_posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lectura publica y candidatos vacantes activas" ON public.job_posts;
CREATE POLICY "Lectura publica y candidatos vacantes activas"
  ON public.job_posts FOR SELECT
  TO anon, authenticated
  USING (
    is_active = true
    OR public.is_company_member(company_id, false)
  );

DROP POLICY IF EXISTS "Empresas pueden publicar vacantes" ON public.job_posts;
CREATE POLICY "Empresas pueden publicar vacantes"
  ON public.job_posts FOR INSERT
  TO authenticated
  WITH CHECK (public.is_company_member(company_id, false));

DROP POLICY IF EXISTS "Empresas pueden actualizar sus vacantes" ON public.job_posts;
CREATE POLICY "Empresas pueden actualizar sus vacantes"
  ON public.job_posts FOR UPDATE
  TO authenticated
  USING (public.is_company_member(company_id, false))
  WITH CHECK (public.is_company_member(company_id, false));

DROP POLICY IF EXISTS "Empresas pueden eliminar sus vacantes" ON public.job_posts;
CREATE POLICY "Empresas pueden eliminar sus vacantes"
  ON public.job_posts FOR DELETE
  TO authenticated
  USING (public.is_company_member(company_id, true));

-- 4.4 public.applications
ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lectura de postulaciones autorizadas" ON public.applications;
CREATE POLICY "Lectura de postulaciones autorizadas"
  ON public.applications FOR SELECT
  TO authenticated
  USING (
    candidate_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.job_posts jp
      WHERE jp.id = applications.job_id
        AND public.is_company_member(jp.company_id, false)
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "Empresas dueñas actualizan postulaciones de sus vacantes" ON public.applications;
DROP POLICY IF EXISTS "Empresas gestionan estado en ATS" ON public.applications;
CREATE POLICY "Empresas gestionan estado en ATS"
  ON public.applications FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.job_posts jp
      WHERE jp.id = applications.job_id
        AND public.is_company_member(jp.company_id, false)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.job_posts jp
      WHERE jp.id = applications.job_id
        AND public.is_company_member(jp.company_id, false)
    )
  );

-- 4.5 public.company_talent_pool
ALTER TABLE public.company_talent_pool ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Empresas gestionan su propio banco de talento" ON public.company_talent_pool;
CREATE POLICY "Empresas gestionan su propio banco de talento"
  ON public.company_talent_pool
  FOR ALL
  TO authenticated
  USING (public.is_company_member(company_id, false))
  WITH CHECK (public.is_company_member(company_id, false));

-- 4.6 public.security_study_orders
ALTER TABLE public.security_study_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Empresas pueden solicitar estudios de seguridad" ON public.security_study_orders;
CREATE POLICY "Empresas pueden solicitar estudios de seguridad"
  ON public.security_study_orders FOR INSERT
  TO authenticated
  WITH CHECK (public.is_company_member(company_id, false));

DROP POLICY IF EXISTS "Empresas pueden ver sus propios estudios de seguridad" ON public.security_study_orders;
CREATE POLICY "Empresas pueden ver sus propios estudios de seguridad"
  ON public.security_study_orders FOR SELECT
  TO authenticated
  USING (public.is_company_member(company_id, false));

-- 4.7 public.company_credit_transactions
ALTER TABLE public.company_credit_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Miembros activos consultan movimientos de creditos" ON public.company_credit_transactions;
CREATE POLICY "Miembros activos consultan movimientos de creditos"
  ON public.company_credit_transactions FOR SELECT
  TO authenticated
  USING (public.is_company_member(company_id, false));

-- -----------------------------------------------------------------------------
-- 5. STORAGE: ACTUALIZACIÓN QUIRÚRGICA SIN ALTERAR FV_Storage_* NI partial-reports/%
-- -----------------------------------------------------------------------------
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
        WHERE public.is_company_member(o.company_id, false)
          AND o.report_pdf_url IS NOT NULL
          AND (
            o.report_pdf_url = storage.objects.name
            OR right(o.report_pdf_url, length(storage.objects.name) + 11) = '/documents/' || storage.objects.name
          )
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 6. ACTUALIZACIÓN DE RPCs TRANSACCIONALES (is_company_member + actor_id = auth.uid())
-- -----------------------------------------------------------------------------

-- 6.1 public.create_security_study_order
CREATE OR REPLACE FUNCTION public.create_security_study_order(
  p_company_id uuid,
  p_study_type text DEFAULT 'combo_integral_poligrafo_visita',
  p_candidate_id uuid DEFAULT NULL,
  p_application_id uuid DEFAULT NULL,
  p_is_external boolean DEFAULT false,
  p_evaluated_name text DEFAULT NULL,
  p_evaluated_national_id text DEFAULT NULL,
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
  v_current_credits integer := 0;
  v_remaining_credits integer := 0;
  v_order_id uuid;
  v_study_type text;
  v_include_polygraph boolean := false;
  v_include_home_visit boolean := false;
  v_include_background boolean := false;
  v_cand_name text;
  v_cand_phone text;
  v_cand_national_id text;
  v_cand_city text;
  v_final_name text;
  v_final_doc text;
  v_final_phone text;
  v_final_city text;
BEGIN
  IF v_caller_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Debes iniciar sesión para realizar esta solicitud.');
  END IF;

  IF p_company_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Empresa obligatoria.');
  END IF;

  IF NOT public.is_company_member(p_company_id, false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No autorizado para descontar créditos de esta empresa.');
  END IF;

  SELECT COALESCE(credits_security_studies, 0)
  INTO v_current_credits
  FROM public.companies
  WHERE id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Empresa no encontrada.');
  END IF;

  IF v_current_credits < 1 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Saldo insuficiente de créditos de estudio/poligrafía.');
  END IF;

  v_study_type := COALESCE(NULLIF(trim(p_study_type), ''), 'combo_integral_poligrafo_visita');

  IF v_study_type = 'poligrafia_preempleo' THEN
    v_include_polygraph := true;
    v_include_home_visit := false;
    v_include_background := false;
  ELSIF v_study_type = 'visita_domiciliaria' THEN
    v_include_polygraph := false;
    v_include_home_visit := true;
    v_include_background := false;
  ELSIF v_study_type = 'verificacion_antecedentes' THEN
    v_include_polygraph := false;
    v_include_home_visit := false;
    v_include_background := true;
  ELSE
    v_study_type := 'combo_integral_poligrafo_visita';
    v_include_polygraph := true;
    v_include_home_visit := true;
    v_include_background := true;
  END IF;

  IF p_candidate_id IS NOT NULL THEN
    SELECT p.full_name, p.phone_whatsapp
    INTO v_cand_name, v_cand_phone
    FROM public.profiles p
    WHERE p.id = p_candidate_id;

    SELECT cp.national_id, cp.city
    INTO v_cand_national_id, v_cand_city
    FROM public.candidate_profiles cp
    WHERE cp.user_id = p_candidate_id;
  END IF;

  v_final_name := COALESCE(NULLIF(trim(COALESCE(p_evaluated_name, '')), ''), NULLIF(trim(COALESCE(v_cand_name, '')), ''));
  v_final_doc := COALESCE(NULLIF(trim(COALESCE(p_evaluated_national_id, '')), ''), NULLIF(trim(COALESCE(v_cand_national_id, '')), ''));
  v_final_phone := COALESCE(NULLIF(trim(COALESCE(p_evaluated_phone, '')), ''), NULLIF(trim(COALESCE(v_cand_phone, '')), ''));
  v_final_city := COALESCE(NULLIF(trim(COALESCE(p_evaluated_city, '')), ''), NULLIF(trim(COALESCE(v_cand_city, '')), ''));

  v_remaining_credits := v_current_credits - 1;

  UPDATE public.companies
  SET credits_security_studies = v_remaining_credits
  WHERE id = p_company_id;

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
    'Orden de estudio (' || v_study_type || ') - ' || COALESCE(v_final_name, COALESCE(p_candidate_id::text, 'Evaluado externo'))
  );

  INSERT INTO public.security_study_orders (
    company_id,
    candidate_id,
    application_id,
    study_type,
    include_polygraph,
    include_home_visit,
    include_background_check,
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
    v_study_type,
    v_include_polygraph,
    v_include_home_visit,
    v_include_background,
    COALESCE(p_is_external, p_candidate_id IS NULL),
    v_final_name,
    v_final_doc,
    v_final_phone,
    v_final_city,
    NULLIF(trim(COALESCE(p_notes, '')), ''),
    'solicitado',
    NULL,
    'Solicitud radicada. En programación de equipo pericial.',
    NULL,
    now()
  )
  RETURNING id INTO v_order_id;

  IF p_application_id IS NOT NULL THEN
    UPDATE public.applications
    SET status = 'en_estudio_seguridad',
        updated_at = now()
    WHERE id = p_application_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'order_id', v_order_id,
    'status', 'solicitado',
    'remaining_credits', v_remaining_credits,
    'credits_security_studies', v_remaining_credits
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_security_study_order(uuid, text, uuid, uuid, boolean, text, text, text, text, text) TO authenticated;

-- 6.2 public.request_partial_reliability_study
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

  IF NOT public.is_company_member(p_company_id, false) THEN
    RAISE EXCEPTION 'FORBIDDEN: No autorizado para descontar créditos de esta empresa.';
  END IF;

  SELECT COALESCE(credits_security_studies, 0)
  INTO v_current_credits
  FROM public.companies
  WHERE id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'COMPANY_NOT_FOUND: Empresa no encontrada (%).', p_company_id;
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
          THEN 'Concepto favorable tras consulta en plataformas públicas y privadas.'
        ELSE 'Concepto no favorable según hallazgos en plataformas públicas y privadas.'
      END
    );
  END IF;

  -- Control estricto anti-doble cobro por empresa + candidato (estudio parcial)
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

    IF v_has_prereport THEN
      IF v_prereport.verdict = 'favorable' THEN
        IF v_existing.status_text IS DISTINCT FROM 'aprobado'
           OR v_existing.final_concept IS DISTINCT FROM v_default_summary
           OR v_existing.report_pdf_url IS DISTINCT FROM v_prereport.report_pdf_url
        THEN
          UPDATE public.security_study_orders
          SET status = 'aprobado',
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
        THEN
          UPDATE public.security_study_orders
          SET status = 'rechazado_riesgo',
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

  IF v_current_credits < 1 THEN
    RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
  END IF;

  v_remaining_credits := v_current_credits - 1;

  UPDATE public.companies
  SET credits_security_studies = v_remaining_credits
  WHERE id = p_company_id;

  SELECT p.full_name, p.phone_whatsapp
  INTO v_cand_name, v_cand_phone
  FROM public.profiles p
  WHERE p.id = p_candidate_id;

  SELECT cp.national_id, cp.city
  INTO v_cand_national_id, v_cand_city
  FROM public.candidate_profiles cp
  WHERE cp.user_id = p_candidate_id;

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
    'Estudio de Confiabilidad Parcial (plataformas públicas y privadas) - ' ||
      COALESCE(NULLIF(trim(v_cand_name), ''), p_candidate_id::text)
  );

  v_clean_notes := NULLIF(trim(COALESCE(p_notes, '')), '');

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
    COALESCE(v_clean_notes, 'Estudio de Confiabilidad Parcial (consulta en plataformas públicas y privadas)'),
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

GRANT EXECUTE ON FUNCTION public.request_partial_reliability_study(uuid, uuid, uuid, text) TO authenticated;

-- 6.3 public.request_external_partial_reliability_study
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

  IF NOT public.is_company_member(p_company_id, false) THEN
    RAISE EXCEPTION 'FORBIDDEN: No autorizado para descontar créditos de esta empresa.';
  END IF;

  SELECT COALESCE(credits_security_studies, 0)
  INTO v_current_credits
  FROM public.companies
  WHERE id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'COMPANY_NOT_FOUND: Empresa no encontrada (%).', p_company_id;
  END IF;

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

  IF v_current_credits < 1 THEN
    RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
  END IF;

  v_remaining_credits := v_current_credits - 1;

  UPDATE public.companies
  SET credits_security_studies = v_remaining_credits
  WHERE id = p_company_id;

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

-- 6.4 public.consume_job_publication_credits (habilita publicación de vacantes a Reclutadores y Admins)
CREATE OR REPLACE FUNCTION public.consume_job_publication_credits(
  p_company_id uuid,
  p_use_featured boolean DEFAULT false,
  p_use_urgent boolean DEFAULT false,
  p_use_flash boolean DEFAULT false,
  p_use_confidential boolean DEFAULT false,
  p_job_title text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_comp record;
  v_new_job_posts integer;
  v_new_featured integer;
  v_new_urgent integer;
  v_new_flash integer;
  v_new_confidential integer;
BEGIN
  IF v_caller_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Debes iniciar sesión para publicar vacantes.');
  END IF;

  IF p_company_id IS NULL OR NOT public.is_company_member(p_company_id, false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No autorizado para publicar vacantes con créditos de esta empresa.');
  END IF;

  SELECT
    COALESCE(credits_job_posts, 0) AS credits_job_posts,
    COALESCE(credits_featured, 0) AS credits_featured,
    COALESCE(credits_urgent, 0) AS credits_urgent,
    COALESCE(credits_flash, 0) AS credits_flash,
    COALESCE(credits_confidential, 0) AS credits_confidential
  INTO v_comp
  FROM public.companies
  WHERE id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Empresa no encontrada.');
  END IF;

  IF v_comp.credits_job_posts < 1 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'missing_item', 'credits_job_posts',
      'error', 'No tienes unidades de publicación de vacantes disponibles.'
    );
  END IF;

  IF COALESCE(p_use_featured, false) AND v_comp.credits_featured < 1 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'missing_item', 'credits_featured',
      'error', 'No tienes créditos disponibles para vacante Destacada.'
    );
  END IF;

  IF COALESCE(p_use_urgent, false) AND v_comp.credits_urgent < 1 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'missing_item', 'credits_urgent',
      'error', 'No tienes créditos disponibles para vacante Urgente.'
    );
  END IF;

  IF COALESCE(p_use_flash, false) AND v_comp.credits_flash < 1 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'missing_item', 'credits_flash',
      'error', 'No tienes créditos disponibles para vacante Flash.'
    );
  END IF;

  IF COALESCE(p_use_confidential, false) AND v_comp.credits_confidential < 1 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'missing_item', 'credits_confidential',
      'error', 'No tienes créditos disponibles para vacante Confidencial.'
    );
  END IF;

  v_new_job_posts := v_comp.credits_job_posts - 1;
  v_new_featured := v_comp.credits_featured - CASE WHEN COALESCE(p_use_featured, false) THEN 1 ELSE 0 END;
  v_new_urgent := v_comp.credits_urgent - CASE WHEN COALESCE(p_use_urgent, false) THEN 1 ELSE 0 END;
  v_new_flash := v_comp.credits_flash - CASE WHEN COALESCE(p_use_flash, false) THEN 1 ELSE 0 END;
  v_new_confidential := v_comp.credits_confidential - CASE WHEN COALESCE(p_use_confidential, false) THEN 1 ELSE 0 END;

  UPDATE public.companies
  SET credits_job_posts = v_new_job_posts,
      credits_featured = v_new_featured,
      credits_urgent = v_new_urgent,
      credits_flash = v_new_flash,
      credits_confidential = v_new_confidential
  WHERE id = p_company_id;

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
    'job_post_publish',
    NULL,
    0,
    -1,
    CASE WHEN COALESCE(p_use_featured, false) THEN -1 ELSE 0 END,
    CASE WHEN COALESCE(p_use_urgent, false) THEN -1 ELSE 0 END,
    CASE WHEN COALESCE(p_use_flash, false) THEN -1 ELSE 0 END,
    CASE WHEN COALESCE(p_use_confidential, false) THEN -1 ELSE 0 END,
    'Publicación de vacante - ' || COALESCE(NULLIF(trim(COALESCE(p_job_title, '')), ''), 'Sin título')
  );

  RETURN jsonb_build_object(
    'ok', true,
    'balances', jsonb_build_object(
      'credits_job_posts', v_new_job_posts,
      'credits_featured', v_new_featured,
      'credits_urgent', v_new_urgent,
      'credits_flash', v_new_flash,
      'credits_confidential', v_new_confidential
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.consume_job_publication_credits(uuid, boolean, boolean, boolean, boolean, text) TO authenticated;

-- 6.5 public.request_security_study_order (compatibilidad retroactiva)
CREATE OR REPLACE FUNCTION public.request_security_study_order(
  p_company_id uuid,
  p_candidate_id uuid,
  p_application_id uuid DEFAULT NULL,
  p_study_type text DEFAULT 'combo_integral_poligrafo_visita'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_current_credits integer;
  v_remaining_credits integer;
  v_order_id uuid;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para realizar esta solicitud.';
  END IF;

  IF NOT public.is_company_member(p_company_id, false) THEN
    RAISE EXCEPTION 'No autorizado para descontar créditos de esta empresa.';
  END IF;

  SELECT credits_security_studies
  INTO v_current_credits
  FROM public.companies
  WHERE id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Empresa no encontrada (%).', p_company_id;
  END IF;

  IF COALESCE(v_current_credits, 0) <= 0 THEN
    RAISE EXCEPTION 'Saldo insuficiente de créditos de estudio/poligrafía.';
  END IF;

  v_remaining_credits := v_current_credits - 1;

  UPDATE public.companies
  SET credits_security_studies = v_remaining_credits
  WHERE id = p_company_id;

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
    'Solicitud de estudio (' || COALESCE(p_study_type, 'combo_integral_poligrafo_visita') || ')'
  );

  INSERT INTO public.security_study_orders (
    company_id,
    candidate_id,
    application_id,
    study_type,
    status,
    scheduled_date,
    final_concept,
    report_pdf_url
  )
  VALUES (
    p_company_id,
    p_candidate_id,
    p_application_id,
    p_study_type,
    'solicitado',
    NULL,
    'En verificación de antecedentes y prueba de poligrafía',
    NULL
  )
  RETURNING id INTO v_order_id;

  IF p_application_id IS NOT NULL THEN
    UPDATE public.applications
    SET status = 'en_estudio_seguridad',
        updated_at = now()
    WHERE id = p_application_id;
  END IF;

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'remaining_credits', v_remaining_credits,
    'status', 'solicitado'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_security_study_order(uuid, uuid, uuid, text) TO authenticated;
