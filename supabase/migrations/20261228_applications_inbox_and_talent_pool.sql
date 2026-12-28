-- =============================================================================
-- FUERZA VERIFICADA — BANDEJA DE POSTULACIONES, LECTURA REAL Y BANCO DE TALENTO
-- =============================================================================
-- Migración 100% idempotente para ejecutar en Supabase SQL Editor.
-- Nota de esquema: la tabla productiva de postulaciones en FuerzaVerificada es
-- public.applications (verificada en el repositorio y políticas RLS vigentes).
--
-- Incluye:
--   1. Columnas retrocompatibles en public.applications (viewed_at, viewed_by,
--      archived_at, discard_reason, recruiter_notes, recruiter_rating + CHECK 1..5).
--   2. Índices de rendimiento para consultas de "Sin leer" y archivados.
--   3. Verificación idempotente de RLS UPDATE en public.applications sin debilitar
--      políticas existentes.
--   4. Nueva tabla public.company_talent_pool con RLS estricto por dueño de empresa
--      o SuperAdmin (role = 'admin').
--
-- NO modifica storage.objects, request_partial_reliability_study ni
-- candidate_partial_reliability_reports.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. COLUMNAS RETROCOMPATIBLES E ÍNDICES EN public.applications
-- -----------------------------------------------------------------------------
ALTER TABLE public.applications
  ADD COLUMN IF NOT EXISTS viewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS viewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS discard_reason text,
  ADD COLUMN IF NOT EXISTS recruiter_notes text,
  ADD COLUMN IF NOT EXISTS recruiter_rating smallint,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

-- Constraint CHECK idempotente para recruiter_rating (NULL o entero entre 1 y 5)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'applications_recruiter_rating_check'
      AND conrelid = 'public.applications'::regclass
  ) THEN
    ALTER TABLE public.applications
      ADD CONSTRAINT applications_recruiter_rating_check
      CHECK (
        recruiter_rating IS NULL
        OR (recruiter_rating >= 1 AND recruiter_rating <= 5)
      );
  END IF;
END;
$$;

-- Índices para bandeja global, contador de Sin leer y archivados
CREATE INDEX IF NOT EXISTS idx_applications_job_id_viewed_at
  ON public.applications (job_id, viewed_at);

CREATE INDEX IF NOT EXISTS idx_applications_archived_at
  ON public.applications (archived_at);

-- Garantizar RLS activo en public.applications y política UPDATE estricta solo si faltara
ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'applications'
      AND cmd IN ('UPDATE', 'ALL')
  ) THEN
    CREATE POLICY "Empresas dueñas actualizan postulaciones de sus vacantes"
      ON public.applications
      FOR UPDATE
      TO authenticated
      USING (
        EXISTS (
          SELECT 1
          FROM public.job_posts jp
          INNER JOIN public.companies c ON c.id = jp.company_id
          WHERE jp.id = applications.job_id
            AND c.owner_id = auth.uid()
        )
        OR EXISTS (
          SELECT 1
          FROM public.profiles p
          WHERE p.id = auth.uid()
            AND p.role = 'admin'
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1
          FROM public.job_posts jp
          INNER JOIN public.companies c ON c.id = jp.company_id
          WHERE jp.id = applications.job_id
            AND c.owner_id = auth.uid()
        )
        OR EXISTS (
          SELECT 1
          FROM public.profiles p
          WHERE p.id = auth.uid()
            AND p.role = 'admin'
        )
      );
  END IF;
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. NUEVA TABLA: public.company_talent_pool (BANCO DE TALENTO / RESERVA)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.company_talent_pool (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  candidate_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source_application_id uuid REFERENCES public.applications(id) ON DELETE SET NULL,
  folder_name text NOT NULL DEFAULT 'Reserva General',
  notes text,
  saved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, candidate_id)
);

CREATE INDEX IF NOT EXISTS idx_company_talent_pool_company_folder
  ON public.company_talent_pool (company_id, folder_name);

CREATE INDEX IF NOT EXISTS idx_company_talent_pool_company_created
  ON public.company_talent_pool (company_id, created_at DESC);

-- RLS ESTRICTO: solo dueño de company_id o SuperAdmin ('admin')
ALTER TABLE public.company_talent_pool ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.company_talent_pool FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_talent_pool TO authenticated;

DROP POLICY IF EXISTS "Empresas gestionan su propio banco de talento"
  ON public.company_talent_pool;

CREATE POLICY "Empresas gestionan su propio banco de talento"
  ON public.company_talent_pool
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.companies c
      WHERE c.id = company_talent_pool.company_id
        AND c.owner_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.companies c
      WHERE c.id = company_talent_pool.company_id
        AND c.owner_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'admin'
    )
  );
