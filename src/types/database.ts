export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole = "candidate" | "company" | "admin";

export type ProfileSegment = "operativo" | "administrativo";

export type ApplicationStatus =
  | "postulado"
  | "preseleccionado"
  | "citado_entrevista"
  | "en_estudio_seguridad"
  | "examenes_medicos"
  | "contratado"
  | "descartado";

export type SecurityStudyStatus =
  | "solicitado"
  | "agendado"
  | "en_proceso"
  | "aprobado"
  | "rechazado_riesgo"
  | "pendiente";

export type SecurityStudyType =
  | "combo_integral_poligrafo_visita"
  | "poligrafia_preempleo"
  | "visita_domiciliaria"
  | "verificacion_antecedentes";

export interface SecurityStudyOrderSelection {
  study_type: SecurityStudyType;
  notes?: string;
}

export type CourseSemaphore =
  | "SIN_CURSO"
  | "VIGENTE"
  | "PROXIMO_A_VENCER"
  | "VENCIDO";

export type SecurityRoleType =
  | "Guarda de seguridad"
  | "Supervisor de seguridad"
  | "Escolta"
  | "Operador de medios tecnológicos"
  | "Coordinador de seguridad"
  | "Guía canino"
  | "Recepcionista"
  | "Conserje"
  | "Analista de seguridad"
  | "Investigador"
  | "Asesor de seguridad"
  | "Consultor de seguridad"
  | "Personal administrativo"
  | "guarda_de_seguridad"
  | "supervisor_de_seguridad"
  | "escolta"
  | "operador_de_medios_tecnologicos"
  | "coordinador_de_seguridad"
  | "guia_canino"
  | "recepcionista"
  | "conserje"
  | "analista_de_seguridad"
  | "investigador"
  | "asesor_de_seguridad"
  | "consultor_de_seguridad"
  | "personal_administrativo"
  | "vigilante_fijo"
  | "vigilante_movil"
  | "escolta_vip"
  | "escolta_mercancia"
  | "supervisor_motorizado"
  | "supervisor_zona"
  | "operador_medios_tecnologicos"
  | "manejador_canino"
  | "Vigilante Fijo"
  | "Vigilante Móvil"
  | "Escolta VIP"
  | "Escolta Mercancía"
  | "Supervisor Motorizado"
  | "Supervisor de Zona"
  | "Operador Medios Tecnológicos"
  | "Operador de Medios Tecnológicos"
  | "Manejador Canino"
  | "Inspector de Seguridad"
  | string;

export interface WorkExperienceItem {
  id?: string;
  company: string;
  role: string;
  startDate: string;
  endDate?: string;
  current?: boolean;
  description?: string;
}

export interface Profile {
  id: string;
  role: UserRole;
  full_name: string;
  phone_whatsapp: string;
  email: string;
  habeas_data_accepted_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CandidateProfile {
  user_id: string;
  national_id: string;
  city: string;
  locality_neighborhood: string | null;
  address: string | null;
  birth_date: string | null;
  primary_role: SecurityRoleType;
  profile_segment?: ProfileSegment | null;
  years_experience: number;
  has_military_booklet: boolean;
  has_own_motorcycle: boolean;
  motorcycle_cc: number | null;
  has_driving_license: boolean;
  license_category: string | null;
  has_weapon_permit_experience: boolean;
  available_immediately: boolean;
  bio_summary: string | null;
  work_experience_json: Json | null;
  resume_pdf_url: string | null;
  is_verified?: boolean;
  verification_status?: "pendiente" | "aprobado" | "rechazado" | string;
  verification_notes?: string | null;
  verified_at?: string | null;
  verified_by?: string | null;
  updated_at: string;
}

export interface CandidateCourse {
  id: string;
  candidate_id: string;
  course_name: string;
  academy_name: string;
  nro_credencial_supervigilancia: string | null;
  completion_date: string;
  expiration_date: string;
  certificate_file_url: string | null;
  is_verified_by_admin: boolean;
  created_at: string;
}

export interface CandidateDocument {
  id: string;
  candidate_id: string;
  doc_type: string;
  file_url: string;
  uploaded_at: string;
}

export interface Company {
  id: string;
  owner_id: string;
  company_name: string;
  nit: string;
  supervigilancia_license: string | null;
  city: string;
  address: string | null;
  contact_person: string;
  contact_phone: string;
  logo_url: string | null;
  is_verified_company: boolean;
  plan_name: string;
  credits_security_studies: number;
  credits_job_posts?: number | null;
  credits_featured?: number | null;
  credits_urgent?: number | null;
  credits_flash?: number | null;
  credits_confidential?: number | null;
  plan_expires_at?: string | null;
  created_at: string;
}

export interface RequiredLanguageItem {
  language: string;
  level: "Básico" | "Intermedio" | "Avanzado" | "Nativo" | string;
}

export interface ScreeningQuestionItem {
  id: string;
  question: string;
  type: "cerrada" | "abierta";
  ideal_answer?: "Sí" | "No";
}

export type CompanyMemberRole = "admin" | "recruiter";

export type CompanyMemberStatus = "pending" | "active" | "disabled";

export interface CompanyMember {
  id: string;
  company_id: string;
  user_id: string;
  email: string;
  full_name: string;
  phone: string | null;
  role: CompanyMemberRole;
  is_owner: boolean;
  status: CompanyMemberStatus;
  invited_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface JobPost {
  id: string;
  company_id: string;
  created_by?: string | null;
  title: string;
  title_complement?: string | null;
  role_required: SecurityRoleType;
  profile_segment?: ProfileSegment | null;
  department?: string | null;
  city: string;
  zone_neighborhood: string | null;
  postal_code_zone?: string | null;
  shift: string;
  work_modality?: string | null;
  contract_type?: string | null;
  salary_monthly: number;
  vacancies_count?: number | null;
  hire_date?: string | null;
  includes_surcharges: boolean;
  requires_active_course: boolean;
  requires_motorcycle: boolean;
  min_motorcycle_cc: number | null;
  requires_military_booklet: boolean;
  min_experience_years: number;
  min_education_level?: string | null;
  required_languages?: RequiredLanguageItem[] | null;
  required_skills?: string[] | null;
  requires_license?: boolean | null;
  license_class_required?: string | null;
  requires_travel_availability?: boolean | null;
  requires_relocation?: boolean | null;
  inclusive_disability?: boolean | null;
  is_strict_filter: boolean;
  is_urgent_relief: boolean;
  is_featured?: boolean | null;
  is_urgent?: boolean | null;
  is_flash?: boolean | null;
  hide_company_name?: boolean | null;
  custom_company_alias?: string | null;
  show_contact_email?: boolean | null;
  show_contact_phone?: boolean | null;
  show_contact_address?: boolean | null;
  screening_questions?: ScreeningQuestionItem[] | null;
  description: string;
  interview_address: string | null;
  is_active: boolean;
  closed_at?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface Application {
  id: string;
  job_id: string;
  candidate_id: string;
  match_score: number | null;
  is_read?: boolean | null;
  status: ApplicationStatus;
  recruiter_notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SecurityStudyOrder {
  id: string;
  company_id: string;
  candidate_id: string | null;
  application_id: string | null;
  study_type: SecurityStudyType | string | null;
  include_polygraph: boolean;
  include_home_visit: boolean;
  include_background_check: boolean;
  include_background_study?: boolean;
  is_external_candidate: boolean;
  evaluated_name: string | null;
  evaluated_national_id: string | null;
  evaluated_phone: string | null;
  evaluated_city: string | null;
  notes: string | null;
  status: SecurityStudyStatus;
  scheduled_date: string | null;
  final_concept: string | null;
  report_pdf_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminSecurityStudyOrderItem {
  id: string;
  candidate_id?: string | null;
  application_id?: string | null;
  is_external_candidate?: boolean;
  candidate_name: string;
  national_id: string;
  candidate_phone: string;
  candidate_address: string;
  evaluated_city?: string | null;
  notes?: string | null;
  company_id?: string;
  company_name: string;
  company_phone: string;
  job_title: string;
  study_type?: SecurityStudyType | string;
  status: SecurityStudyStatus;
  scheduled_date: string;
  scheduled_date_raw?: string | null;
  final_concept: string;
  report_pdf_url: string | null;
  include_polygraph: boolean;
  include_home_visit: boolean;
  include_background_check: boolean;
  include_background_study?: boolean;
  resume_pdf_url: string | null;
  course_diploma_url: string | null;
  created_at: string;
}

export type DemoSecurityOrder = AdminSecurityStudyOrderItem;

export interface PartnerAcademy {
  id: string;
  name: string;
  city: string;
  whatsapp_number: string;
  discount_text: string;
  referral_code: string;
  is_active: boolean;
}

export interface PlatformSetting {
  id: string;
  whatsapp_sales_number: string;
  updated_at?: string;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  price: number;
  credits: number;
  job_posts_credits?: number | null;
  featured_credits?: number | null;
  urgent_credits?: number | null;
  flash_credits?: number | null;
  confidential_credits?: number | null;
  duration_days?: number | null;
  description?: string;
  features: string[] | string;
  badge?: string | null;
  is_active: boolean;
  sort_order?: number;
  created_at?: string;
  updated_at?: string;
}

export type NotificationType =
  | "verification"
  | "application_new"
  | "application_status"
  | "study_status"
  | "system";

export interface NotificationItem {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  message: string;
  link: string | null;
  is_read: boolean;
  metadata: Json | null;
  created_at: string;
}

export interface CompanyCreditTransaction {
  id: string;
  company_id: string;
  actor_id: string | null;
  transaction_type: string;
  plan_id: string | null;
  delta_security_studies: number;
  delta_job_posts: number;
  delta_featured: number;
  delta_urgent: number;
  delta_flash: number;
  delta_confidential: number;
  notes: string | null;
  created_at: string;
}

export interface CandidateWithCourseStatusView {
  user_id: string;
  full_name: string;
  phone_whatsapp: string;
  national_id: string;
  city: string;
  locality_neighborhood: string | null;
  primary_role: SecurityRoleType;
  years_experience: number;
  has_military_booklet: boolean;
  has_own_motorcycle: boolean;
  motorcycle_cc: number | null;
  available_immediately: boolean;
  resume_pdf_url: string | null;
  course_name: string | null;
  completion_date: string | null;
  expiration_date: string | null;
  certificate_file_url: string | null;
  days_remaining: number | null;
  course_semaphore: CourseSemaphore;
}

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: Profile;
        Insert: Partial<Profile> & { id: string; role: UserRole; full_name: string; phone_whatsapp: string; email: string };
        Update: Partial<Profile>;
      };
      candidate_profiles: {
        Row: CandidateProfile;
        Insert: Partial<CandidateProfile> & { user_id: string; national_id: string; city: string; primary_role: SecurityRoleType };
        Update: Partial<CandidateProfile>;
      };
      candidate_courses: {
        Row: CandidateCourse;
        Insert: Partial<CandidateCourse> & { candidate_id: string; course_name: string; academy_name: string; completion_date: string; expiration_date: string };
        Update: Partial<CandidateCourse>;
      };
      candidate_documents: {
        Row: CandidateDocument;
        Insert: Partial<CandidateDocument> & { candidate_id: string; doc_type: string; file_url: string };
        Update: Partial<CandidateDocument>;
      };
      companies: {
        Row: Company;
        Insert: Partial<Company> & { owner_id: string; company_name: string; nit: string; contact_person: string; contact_phone: string; city: string };
        Update: Partial<Company>;
      };
      company_members: {
        Row: CompanyMember;
        Insert: Partial<CompanyMember> & {
          company_id: string;
          user_id: string;
          email: string;
          full_name: string;
          role: CompanyMemberRole;
        };
        Update: Partial<CompanyMember>;
      };
      job_posts: {
        Row: JobPost;
        Insert: Partial<JobPost> & { company_id: string; title: string; role_required: SecurityRoleType; city: string; shift: string; salary_monthly: number; description: string };
        Update: Partial<JobPost>;
      };
      applications: {
        Row: Application;
        Insert: Partial<Application> & { job_id: string; candidate_id: string };
        Update: Partial<Application>;
      };
      security_study_orders: {
        Row: SecurityStudyOrder;
        Insert: Partial<SecurityStudyOrder> & { company_id: string };
        Update: Partial<SecurityStudyOrder>;
      };
      partner_academies: {
        Row: PartnerAcademy;
        Insert: Partial<PartnerAcademy> & { name: string; city: string; whatsapp_number: string; discount_text: string; referral_code: string };
        Update: Partial<PartnerAcademy>;
      };
      platform_settings: {
        Row: PlatformSetting;
        Insert: Partial<PlatformSetting> & { whatsapp_sales_number: string };
        Update: Partial<PlatformSetting>;
      };
      subscription_plans: {
        Row: SubscriptionPlan;
        Insert: Partial<SubscriptionPlan> & { name: string; price: number; credits: number };
        Update: Partial<SubscriptionPlan>;
      };
      company_credit_transactions: {
        Row: CompanyCreditTransaction;
        Insert: Partial<CompanyCreditTransaction> & { company_id: string; transaction_type: string };
        Update: Partial<CompanyCreditTransaction>;
      };
      notifications: {
        Row: NotificationItem;
        Insert: Partial<NotificationItem> & {
          user_id: string;
          type: NotificationType;
          title: string;
          message: string;
        };
        Update: Partial<NotificationItem>;
      };
    };
    Views: {
      v_candidates_with_course_status: {
        Row: CandidateWithCourseStatusView;
      };
    };
    Functions: {
      create_security_study_order: {
        Args: {
          p_company_id: string;
          p_study_type: SecurityStudyType;
          p_candidate_id: string | null;
          p_application_id: string | null;
          p_is_external: boolean;
          p_evaluated_name: string | null;
          p_evaluated_national_id: string | null;
          p_evaluated_phone: string | null;
          p_evaluated_city: string | null;
          p_notes: string | null;
        };
        Returns: Json;
      };
      is_company_member: {
        Args: {
          p_company_id: string;
          p_require_admin?: boolean;
        };
        Returns: boolean;
      };
      get_my_company_context: {
        Args: Record<string, never>;
        Returns: Json;
      };
    };
  };
}
