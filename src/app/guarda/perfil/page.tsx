"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  User,
  Shield,
  Phone,
  Mail,
  MapPin,
  Briefcase,
  FileText,
  FileCheck,
  CreditCard,
  Pencil,
  Plus,
  Check,
  CheckCircle2,
  AlertCircle,
  Award,
  Upload,
  ExternalLink,
  Lightbulb,
  Camera,
  X,
  GraduationCap,
  Car,
  Trash2,
  Calendar,
  Clock,
  XCircle,
  Shirt,
  Ruler,
  Footprints,
  HardHat,
  ArrowRight,
} from "lucide-react";
import { ProfileSegment, SecurityRoleType } from "@/types/database";
import {
  OFFICIAL_SECURITY_PROFILES,
  normalizeSecurityRole,
  formatSecurityRoleLabel,
} from "@/lib/utils/shiftNormalizer";
import {
  ADMINISTRATIVE_SECURITY_ROLES,
  inferProfileSegment,
} from "@/lib/utils/roleNormalizer";
import {
  parseWorkExperienceJson,
  mergeWorkExperienceJson,
} from "@/lib/utils/workExperienceJson";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/lib/supabase/useAuth";
import {
  openSecureDocument,
  extractStoragePath,
} from "@/lib/utils/storageSecurity";

const OPERATIONAL_PROFILE_ROLES = OFFICIAL_SECURITY_PROFILES.filter(
  (p) => p.label !== "Personal administrativo"
).map((p) => p.label);

const ADMINISTRATIVE_PROFILE_ROLES = [
  "Personal administrativo",
  ...ADMINISTRATIVE_SECURITY_ROLES.map((r) => r.label),
];

// Habilidades y conocimientos frecuentes en seguridad privada (operativos)
const DEFAULT_SKILLS = [
  "Control de Acceso Peatonal y Vehicular",
  "Rondas Perimétricas y Vigilancia Fija",
  "Monitoreo de Cámaras y Alarmas CCTV",
  "Atención al Usuario y Manejo de Conflictos",
  "Protocolos de Emergencia y Primeros Auxilios",
  "Elaboración de Minutas y Reportes de Novedades",
  "Defensa Personal y Uso Proporcional de la Fuerza",
];

// Habilidades y conocimientos frecuentes para personal administrativo del sector seguridad
const ADMIN_SKILLS = [
  "Gestión de Talento Humano y Selección",
  "Nómina, Seguridad Social y Contratación",
  "Facturación, Cartera y Contabilidad",
  "Excel Avanzado y Herramientas Ofimáticas",
  "Gestión Comercial y Licitaciones",
  "Atención al Cliente Corporativo y PQRS",
  "Coordinación Administrativa y Programación",
  "Gestión Documental y Archivo",
];

function isValidNationalId(value?: string | null): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  const upper = trimmed.toUpperCase();
  if (upper.startsWith("CC-") || upper.startsWith("TEMP-")) {
    return false;
  }
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 5;
}

const EDUCATION_LEVEL_OPTIONS = [
  "Educación Básica primaria",
  "Educación Básica secundaria",
  "Bachillerato / Educación Media",
  "Universidad / Carrera técnica",
  "Universidad / Carrera tecnológica",
  "Universidad / Carrera profesional",
  "Postgrado / Especialización",
  "Postgrado / Maestría",
  "Postgrado / Doctorado",
] as const;

const VEHICLE_TYPE_OPTIONS = ["Motocicleta", "Automóvil", "Camioneta"] as const;

const COMMON_SECURITY_COURSES = [
  "Fundamentación en Vigilancia",
  "Reentrenamiento en Vigilancia",
  "Fundamentación en Medios Tecnológicos (CCTV)",
  "Reentrenamiento en Medios Tecnológicos",
  "Fundamentación en Escolta",
  "Reentrenamiento en Escolta",
  "Fundamentación Guía Canino",
  "Reentrenamiento Guía Canino",
  "Supervisor de Seguridad",
  "Operador CCTV",
  "Manejador Canino",
  "Primeros Auxilios y Control de Emergencias",
  "Protección VIP y Manejo Defensivo",
  "Seguridad Física y Control de Accesos",
  "Otro curso especializado",
];

const MONTHS_ES = [
  { value: "01", label: "Enero" },
  { value: "02", label: "Febrero" },
  { value: "03", label: "Marzo" },
  { value: "04", label: "Abril" },
  { value: "05", label: "Mayo" },
  { value: "06", label: "Junio" },
  { value: "07", label: "Julio" },
  { value: "08", label: "Agosto" },
  { value: "09", label: "Septiembre" },
  { value: "10", label: "Octubre" },
  { value: "11", label: "Noviembre" },
  { value: "12", label: "Diciembre" },
];

export interface CandidateSecurityCourse {
  id: string;
  courseName: string;
  academyName: string;
  completionDate: string;
  hasSimetricCourse: boolean;
  simetricCourseNumber: string;
}

export interface CandidateDiplomaItem {
  id?: string;
  name: string;
  url: string;
  uploaded_at: string;
}

interface ProfileWorkExperience {
  id: string;
  company: string;
  startDate: string;
  endDate: string | null;
  currentlyWorking: boolean;
  functions: string;
  role?: string;
}

function formatReadableDate(dateStr?: string | null): string {
  if (!dateStr) return "";
  const clean = dateStr.trim().split("T")[0];
  const parts = clean.split("-");
  if (parts.length === 3) {
    const [y, m, d] = parts;
    const monthObj = MONTHS_ES.find((item) => item.value === m.padStart(2, "0"));
    if (monthObj && y && d) {
      return `${parseInt(d, 10)} de ${monthObj.label} de ${y}`;
    }
  }
  return dateStr;
}

export default function PerfilGuardaPage() {
  const { fullName: authName, email: authEmail, avatarUrl: authAvatar } = useAuth();
  const supabase = createClient();

  // Estados del candidato
  const [userId, setUserId] = useState<string>("");
  const [nationalId, setNationalId] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState("Bogotá D.C.");
  const [locality, setLocality] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string>("");

  // Segmento de Perfil ('operativo' | 'administrativo') y Especialidades (hasta 5 opciones)
  const [profileSegment, setProfileSegment] =
    useState<ProfileSegment>("operativo");
  const [selectedRoles, setSelectedRoles] = useState<string[]>([
    "Guarda de seguridad",
  ]);
  const [primaryRole, setPrimaryRole] = useState<SecurityRoleType>(
    "Guarda de seguridad"
  );
  const [roleLimitNotice, setRoleLimitNotice] = useState<string | null>(null);
  const [yearsExperience, setYearsExperience] = useState(0);
  const [bioSummary, setBioSummary] = useState("");
  const [hasMilitaryBooklet, setHasMilitaryBooklet] = useState(false);
  const workExpJsonRef = useRef<unknown>(null);

  // Formación Académica
  const [educationLevel, setEducationLevel] = useState<string>(
    "Bachillerato / Educación Media"
  );
  const [educationTitle, setEducationTitle] = useState("");
  const [educationInstitution, setEducationInstitution] = useState("");
  const [educationCurrentlyStudying, setEducationCurrentlyStudying] =
    useState(false);
  const [educationStartDate, setEducationStartDate] = useState("");
  const [educationEndDate, setEducationEndDate] = useState("");

  // Cursos de Seguridad Realizados Múltiples (security_courses JSONB)
  const [securityCourses, setSecurityCourses] = useState<CandidateSecurityCourse[]>([]);
  const [courseName, setCourseName] = useState("Reentrenamiento en Vigilancia");
  const [academyName, setAcademyName] = useState(
    "Academia Superior de Seguridad"
  );
  const [courseCompletionDate, setCourseCompletionDate] = useState<
    string | null
  >(null);
  const [courseId, setCourseId] = useState<string | null>(null);
  const [hasSimetricCourse, setHasSimetricCourse] = useState(false);
  const [simetricCourseNumber, setSimetricCourseNumber] = useState("");

  // Experiencia Laboral Múltiple (work_experiences JSONB)
  const [workExperiences, setWorkExperiences] = useState<
    ProfileWorkExperience[]
  >([]);
  const [newExpCompany, setNewExpCompany] = useState("");
  const [newExpStartDate, setNewExpStartDate] = useState("");
  const [newExpEndDate, setNewExpEndDate] = useState("");
  const [newExpCurrentlyWorking, setNewExpCurrentlyWorking] = useState(false);
  const [newExpFunctions, setNewExpFunctions] = useState("");

  // Competencias y Dotación
  const [shirtSize, setShirtSize] = useState("M");
  const [pantsSize, setPantsSize] = useState("32");
  const [shoesSize, setShoesSize] = useState("40");
  const [bookletType, setBookletType] = useState("Primera Clase");
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);

  // Vehículo propio y Movilidad
  const [hasOwnVehicle, setHasOwnVehicle] = useState(false);
  const [vehicleType, setVehicleType] = useState<string>("Motocicleta");
  const [driverLicenseClass, setDriverLicenseClass] = useState("");
  const [motorcycleCc, setMotorcycleCc] = useState<number | null>(null);
  const [shiftAvailability, setShiftAvailability] = useState(
    "Turnos rotativos 2x2x2 y relevos"
  );

  // Soportes Documentales y Lista Múltiple de Diplomas (document_diplomas_list)
  const [resumeUrl, setResumeUrl] = useState<string | null>(null);
  const [idCardUrl, setIdCardUrl] = useState<string | null>(null);
  const [libretaUrl, setLibretaUrl] = useState<string | null>(null);
  const [diplomaUrl, setDiplomaUrl] = useState<string | null>(null);
  const [diplomasList, setDiplomasList] = useState<CandidateDiplomaItem[]>([]);

  // Estados de control UI y carga
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Estado de verificación de antecedentes (Fase B)
  const [isVerified, setIsVerified] = useState(false);
  const [verificationStatus, setVerificationStatus] = useState<string | null>(
    null
  );
  const [verificationNotes, setVerificationNotes] = useState<string | null>(
    null
  );

  // Estado de edición por sección ("none" | "header" | "role" | "course" | "experience" | "competencies" | "mobility")
  const [editingSection, setEditingSection] = useState<string | null>(null);

  // Estados de carga individual de archivos
  const [uploadingDoc, setUploadingDoc] = useState<string | null>(null);

  // Referencias para inputs tipo archivo
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const resumeInputRef = useRef<HTMLInputElement>(null);
  const idCardInputRef = useRef<HTMLInputElement>(null);
  const libretaInputRef = useRef<HTMLInputElement>(null);
  const diplomaInputRef = useRef<HTMLInputElement>(null);

  // Regla condicional: Personal administrativo o Conserje oculta libreta militar y dotación operativa
  const isAdministrative = profileSegment === "administrativo";
  const isExemptFromMilitaryBooklet =
    isAdministrative ||
    selectedRoles.includes("Personal administrativo") ||
    selectedRoles.includes("Conserje");

  const requiresEducationTitle =
    educationLevel.startsWith("Universidad") ||
    educationLevel.startsWith("Postgrado");

  // Helper de reenvío a verificación cuando el candidato fue rechazado y actualiza soportes
  const buildReverificationPatch = (): Record<string, unknown> => {
    if (verificationStatus === "rechazado" && !isVerified) {
      return {
        verification_status: "pendiente",
        verification_notes: null,
        is_verified: false,
      };
    }
    return {};
  };

  const applyLocalReverificationIfNeeded = () => {
    if (verificationStatus === "rechazado" && !isVerified) {
      setVerificationStatus("pendiente");
      setVerificationNotes(null);
      setIsVerified(false);
    }
  };

  // 1. CARGA DE DATOS DESDE SUPABASE
  useEffect(() => {
    async function loadData() {
      setIsLoading(true);
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (user) {
          setUserId(user.id);
          setEmail(user.email || "");

          // Foto de perfil desde localStorage o metadatos
          const cachedAvatar =
            typeof window !== "undefined"
              ? localStorage.getItem("fv_user_avatar") ||
                user.user_metadata?.avatar_url ||
                user.user_metadata?.picture
              : "";
          if (cachedAvatar) setAvatarUrl(cachedAvatar);

          // Cargar public.profiles
          const { data: profile } = await supabase
            .from("profiles")
            .select("*")
            .eq("id", user.id)
            .maybeSingle();

          if (profile) {
            if (profile.full_name) setFullName(profile.full_name);
            if (profile.phone_whatsapp) setPhone(profile.phone_whatsapp);
            if (profile.avatar_url) setAvatarUrl(profile.avatar_url);
          } else if (user.user_metadata?.full_name || authName) {
            setFullName(user.user_metadata?.full_name || authName || "");
          }

          // Cargar public.candidate_profiles
          const { data: candProfile } = await supabase
            .from("candidate_profiles")
            .select("*")
            .eq("user_id", user.id)
            .maybeSingle();

          if (candProfile) {
            const cp = candProfile as any;

            if (isValidNationalId(cp.national_id)) {
              setNationalId(String(cp.national_id).trim());
            } else {
              setNationalId("");
            }
            if (cp.city) setCity(cp.city);

            // Estado de verificación de antecedentes (Fase B)
            setIsVerified(cp.is_verified === true);
            setVerificationStatus(cp.verification_status ?? null);
            setVerificationNotes(cp.verification_notes ?? null);
            if (cp.locality_neighborhood) setLocality(cp.locality_neighborhood);

            // Especialidades seleccionadas (selected_roles hasta 5 + primary_role)
            let resolvedPrimary = "Guarda de seguridad";
            if (
              Array.isArray(cp.selected_roles) &&
              cp.selected_roles.length > 0
            ) {
              const normalizedRoles = Array.from(
                new Set(
                  cp.selected_roles
                    .map((r: string) => normalizeSecurityRole(r))
                    .filter(Boolean)
                )
              ).slice(0, 5) as string[];
              if (normalizedRoles.length > 0) {
                setSelectedRoles(normalizedRoles);
                setPrimaryRole(normalizedRoles[0] as SecurityRoleType);
                resolvedPrimary = normalizedRoles[0];
              }
            } else if (cp.primary_role) {
              const normPrimary = normalizeSecurityRole(cp.primary_role);
              setPrimaryRole(normPrimary);
              setSelectedRoles([normPrimary]);
              resolvedPrimary = normPrimary;
            }

            // Segmento de perfil (operativo vs administrativo)
            const loadedSegment: ProfileSegment =
              cp.profile_segment === "administrativo" ||
              cp.profile_segment === "operativo"
                ? cp.profile_segment
                : inferProfileSegment(resolvedPrimary);
            setProfileSegment(loadedSegment);

            if (
              cp.years_experience !== undefined &&
              cp.years_experience !== null
            ) {
              setYearsExperience(Number(cp.years_experience) || 0);
            } else {
              setYearsExperience(0);
            }
            if (cp.bio_summary) {
              setBioSummary(cp.bio_summary);
            }
            if (cp.has_military_booklet !== undefined) {
              setHasMilitaryBooklet(Boolean(cp.has_military_booklet));
            }

            // Formación Académica
            if (cp.education_level) setEducationLevel(cp.education_level);
            if (cp.education_title) setEducationTitle(cp.education_title);
            if (cp.education_institution) {
              setEducationInstitution(cp.education_institution);
            }
            if (cp.education_currently_studying !== undefined) {
              setEducationCurrentlyStudying(
                Boolean(cp.education_currently_studying)
              );
            }
            if (cp.education_start_date) {
              setEducationStartDate(cp.education_start_date);
            }
            if (cp.education_end_date) {
              setEducationEndDate(cp.education_end_date);
            }

            // Cursos Realizados Múltiples (security_courses)
            if (Array.isArray(cp.security_courses) && cp.security_courses.length > 0) {
              const coursesList: CandidateSecurityCourse[] = cp.security_courses.map(
                (c: any, idx: number) => ({
                  id: c.id || `c-${idx}-${Date.now()}`,
                  courseName: c.courseName || c.course_name || "Reentrenamiento en Vigilancia",
                  academyName: c.academyName || c.academy_name || "",
                  completionDate: c.completionDate || c.completion_date || "",
                  hasSimetricCourse: Boolean(c.hasSimetricCourse ?? c.has_simetric_course ?? false),
                  simetricCourseNumber: c.simetricCourseNumber || c.simetric_course_number || "",
                })
              );
              setSecurityCourses(coursesList);
              if (coursesList[0]) {
                setCourseName(coursesList[0].courseName);
                setAcademyName(coursesList[0].academyName);
                setCourseCompletionDate(coursesList[0].completionDate);
                setHasSimetricCourse(coursesList[0].hasSimetricCourse);
                setSimetricCourseNumber(coursesList[0].simetricCourseNumber);
              }
            } else {
              if (cp.has_simetric_course !== undefined) {
                setHasSimetricCourse(Boolean(cp.has_simetric_course));
              }
              if (cp.simetric_course_number) {
                setSimetricCourseNumber(cp.simetric_course_number);
              }
            }

            // Vehículo propio y licencia
            if (cp.has_own_vehicle !== undefined && cp.has_own_vehicle !== null) {
              setHasOwnVehicle(Boolean(cp.has_own_vehicle));
            } else if (cp.has_own_motorcycle || cp.has_motorcycle) {
              setHasOwnVehicle(true);
              setVehicleType("Motocicleta");
            }
            if (cp.vehicle_type) {
              setVehicleType(cp.vehicle_type);
            }
            if (cp.driver_license_class) {
              setDriverLicenseClass(cp.driver_license_class);
            } else if (cp.license_category) {
              setDriverLicenseClass(cp.license_category);
            }
            if (cp.motorcycle_cc) {
              setMotorcycleCc(cp.motorcycle_cc);
            }

            // Soportes en candidate_profiles
            if (cp.document_cv_url || cp.resume_pdf_url) {
              setResumeUrl(cp.document_cv_url || cp.resume_pdf_url);
            }
            if (cp.document_cedula_url) {
              setIdCardUrl(cp.document_cedula_url);
            }
            if (cp.document_libreta_url) {
              setLibretaUrl(cp.document_libreta_url);
            }
            if (cp.document_diplomas_url) {
              setDiplomaUrl(cp.document_diplomas_url);
            }

            // Diplomas Múltiples (document_diplomas_list)
            if (Array.isArray(cp.document_diplomas_list) && cp.document_diplomas_list.length > 0) {
              setDiplomasList(
                cp.document_diplomas_list.map((d: any, idx: number) => ({
                  id: d.id || `dip-${idx}-${Date.now()}`,
                  name: d.name || `Diploma o Certificado ${idx + 1}`,
                  url: d.url || "",
                  uploaded_at: d.uploaded_at || new Date().toISOString(),
                }))
              );
            } else if (cp.document_diplomas_url) {
              setDiplomasList([
                {
                  id: `dip-0-${Date.now()}`,
                  name: "Diploma / Certificado Principal",
                  url: cp.document_diplomas_url,
                  uploaded_at: new Date().toISOString(),
                },
              ]);
            }

            // Parseo seguro y unificado de work_experience_json (evita corrupción entre Perfil y Documentos)
            workExpJsonRef.current = cp.work_experience_json ?? null;
            const parsedWorkExp = parseWorkExperienceJson(cp.work_experience_json);

            const rawWorkExps =
              Array.isArray(cp.work_experiences) && cp.work_experiences.length > 0
                ? cp.work_experiences
                : parsedWorkExp.experiences;

            if (rawWorkExps.length > 0) {
              setWorkExperiences(
                rawWorkExps.map((item: any, idx: number) => ({
                  id: item.id || `exp-${idx}-${Date.now()}`,
                  company: item.company || "",
                  startDate: item.startDate || item.start_date || "",
                  endDate: item.endDate || item.end_date || null,
                  currentlyWorking: Boolean(
                    item.currentlyWorking ?? item.current ?? false
                  ),
                  functions: String(
                    item.functions || item.description || item.role || ""
                  ).slice(0, 500),
                  role: item.role || item.functions || "",
                }))
              );
            }

            if (parsedWorkExp.uniform_sizes) {
              if (parsedWorkExp.uniform_sizes.shirt) {
                setShirtSize(String(parsedWorkExp.uniform_sizes.shirt));
              }
              if (parsedWorkExp.uniform_sizes.pants) {
                setPantsSize(String(parsedWorkExp.uniform_sizes.pants));
              }
              if (parsedWorkExp.uniform_sizes.shoes) {
                setShoesSize(String(parsedWorkExp.uniform_sizes.shoes));
              }
              if (parsedWorkExp.uniform_sizes.booklet) {
                setBookletType(String(parsedWorkExp.uniform_sizes.booklet));
              }
            }

            if (
              Array.isArray(parsedWorkExp.skills) &&
              parsedWorkExp.skills.length > 0
            ) {
              setSelectedSkills(parsedWorkExp.skills);
            } else {
              setSelectedSkills([]);
            }

            if (parsedWorkExp.shift_availability) {
              setShiftAvailability(parsedWorkExp.shift_availability);
            } else if (loadedSegment === "administrativo") {
              setShiftAvailability("Horario de oficina (Lunes a Viernes)");
            }
          }

          // Cargar último curso de seguridad en public.candidate_courses
          const { data: course } = await supabase
            .from("candidate_courses")
            .select("*")
            .eq("candidate_id", user.id)
            .order("completion_date", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (course) {
            setCourseId(course.id);
            if (course.course_name) setCourseName(course.course_name);
            if (course.academy_name) setAcademyName(course.academy_name);
            if (course.completion_date)
              setCourseCompletionDate(course.completion_date);
            const regNumber =
              course.nro_credencial_supervigilancia ||
              (course as any).credential_number;
            if (regNumber && !simetricCourseNumber) {
              setSimetricCourseNumber(regNumber);
            }
            if (course.certificate_file_url) {
              setDiplomaUrl((prev) => prev || course.certificate_file_url);
              setDiplomasList((prev) => {
                if (prev.length === 0) {
                  return [
                    {
                      id: `dip-cand-${Date.now()}`,
                      name: course.course_name || "Certificado de Curso",
                      url: course.certificate_file_url!,
                      uploaded_at: new Date().toISOString(),
                    },
                  ];
                }
                return prev;
              });
            }

            // Si securityCourses estaba vacío, alimentarlo con candidate_courses
            setSecurityCourses((prev) => {
              if (prev.length === 0) {
                return [
                  {
                    id: course.id || `c-${Date.now()}`,
                    courseName: course.course_name || "Reentrenamiento en Vigilancia",
                    academyName: course.academy_name || "Academia de Seguridad",
                    completionDate: course.completion_date || "",
                    hasSimetricCourse: Boolean(candProfile?.has_simetric_course),
                    simetricCourseNumber: candProfile?.simetric_course_number || "",
                  },
                ];
              }
              return prev;
            });
          }

          // Cargar soportes documentales desde public.candidate_documents
          const { data: docs } = await supabase
            .from("candidate_documents")
            .select("*")
            .eq("candidate_id", user.id);

          if (docs && docs.length > 0) {
            docs.forEach((doc: any) => {
              const type = doc.doc_type || doc.document_type;
              if (type === "hoja_de_vida_pdf" && doc.file_url) {
                setResumeUrl((prev) => prev || doc.file_url);
              } else if (type === "cedula_ciudadania" && doc.file_url) {
                setIdCardUrl((prev) => prev || doc.file_url);
              } else if (type === "libreta_militar" && doc.file_url) {
                setLibretaUrl((prev) => prev || doc.file_url);
              } else if (type === "diploma_curso" && doc.file_url) {
                setDiplomaUrl((prev) => prev || doc.file_url);
                setDiplomasList((prev) => {
                  if (!prev.some((d) => d.url === doc.file_url)) {
                    return [
                      ...prev,
                      {
                        id: `dip-doc-${Date.now()}-${Math.random()}`,
                        name: doc.file_name || "Diploma o Certificado",
                        url: doc.file_url,
                        uploaded_at: doc.created_at || new Date().toISOString(),
                      },
                    ];
                  }
                  return prev;
                });
              }
            });
          }
        }
      } catch (err) {
        console.error("Error al cargar perfil del guarda:", err);
      } finally {
        setIsLoading(false);
      }
    }

    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authAvatar]);

  // Toast temporizado de notificación
  const showToast = (msg: string) => {
    setSuccessToast(msg);
    setTimeout(() => setSuccessToast(null), 3500);
  };

  // Alternar selección de hasta 5 especialidades
  const handleToggleRoleInProfile = (roleLabel: string) => {
    setRoleLimitNotice(null);
    setSelectedRoles((prev) => {
      const exists = prev.includes(roleLabel);
      if (exists) {
        if (prev.length === 1) {
          setRoleLimitNotice("Debes mantener al menos 1 especialidad activa.");
          return prev;
        }
        const next = prev.filter((r) => r !== roleLabel);
        setPrimaryRole(next[0] as SecurityRoleType);
        return next;
      } else {
        if (prev.length >= 5) {
          setRoleLimitNotice(
            "Puedes seleccionar máximo 5 especialidades al mismo tiempo."
          );
          return prev;
        }
        const next = [...prev, roleLabel];
        setPrimaryRole(next[0] as SecurityRoleType);
        return next;
      }
    });
  };

  // 2. SUBIDA INDIVIDUAL DE FOTO DE PERFIL
  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !userId) return;

    try {
      setUploadingDoc("avatar");
      const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const filePath = `avatars/${userId}/${Date.now()}_${cleanName}`;

      const { error: uploadError } = await supabase.storage
        .from("documents")
        .upload(filePath, file, { upsert: true });

      if (uploadError) throw uploadError;

      const {
        data: { publicUrl },
      } = supabase.storage.from("documents").getPublicUrl(filePath);

      setAvatarUrl(publicUrl);
      if (typeof window !== "undefined") {
        localStorage.setItem("fv_user_avatar", publicUrl);
      }

      const { error: avatarProfileError } = await supabase
        .from("profiles")
        .update({ avatar_url: publicUrl })
        .eq("id", userId);
      if (avatarProfileError) throw avatarProfileError;

      await supabase.auth.updateUser({
        data: { avatar_url: publicUrl, picture: publicUrl },
      });

      showToast("Foto de perfil actualizada correctamente.");
    } catch (err: any) {
      console.error("Error al subir foto:", err);
      setErrorMessage(err.message || "No se pudo actualizar la foto.");
    } finally {
      setUploadingDoc(null);
      if (e.target) e.target.value = "";
    }
  };

  // 3. SUBIDA INDIVIDUAL DE HOJA DE VIDA (PDF)
  const handleUploadResume = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !userId) return;

    try {
      setUploadingDoc("resume");
      const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const filePath = `cvs/${userId}/${Date.now()}_${cleanName}`;

      const { error: uploadError } = await supabase.storage
        .from("documents")
        .upload(filePath, file, { upsert: true });

      if (uploadError) throw uploadError;

      const {
        data: { publicUrl },
      } = supabase.storage.from("documents").getPublicUrl(filePath);

      const { error: updateErr } = await supabase
        .from("candidate_profiles")
        .update({
          resume_pdf_url: publicUrl,
          document_cv_url: publicUrl,
          ...buildReverificationPatch(),
          updated_at: new Date().toISOString(),
        } as any)
        .eq("user_id", userId);
      if (updateErr) throw updateErr;

      const { error: docErr } = await supabase.from("candidate_documents").insert({
        candidate_id: userId,
        doc_type: "hoja_de_vida_pdf",
        file_url: publicUrl,
      });
      if (docErr) throw docErr;

      setResumeUrl(publicUrl);
      applyLocalReverificationIfNeeded();
      showToast("Hoja de Vida cargada con éxito.");
    } catch (err: any) {
      console.error("Error al subir Hoja de Vida:", err);
      setErrorMessage(err.message || "Error al subir la Hoja de Vida.");
    } finally {
      setUploadingDoc(null);
      if (e.target) e.target.value = "";
    }
  };

  // 4. SUBIDA INDIVIDUAL DE CÉDULA DE CIUDADANÍA
  const handleUploadIdCard = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !userId) return;

    try {
      setUploadingDoc("idCard");
      const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const filePath = `id_cards/${userId}/${Date.now()}_${cleanName}`;

      const { error: uploadError } = await supabase.storage
        .from("documents")
        .upload(filePath, file, { upsert: true });

      if (uploadError) throw uploadError;

      const {
        data: { publicUrl },
      } = supabase.storage.from("documents").getPublicUrl(filePath);

      const { error: updateErr } = await supabase
        .from("candidate_profiles")
        .update({
          document_cedula_url: publicUrl,
          ...buildReverificationPatch(),
          updated_at: new Date().toISOString(),
        } as any)
        .eq("user_id", userId);
      if (updateErr) throw updateErr;

      const { error: docErr } = await supabase.from("candidate_documents").insert({
        candidate_id: userId,
        doc_type: "cedula_ciudadania",
        file_url: publicUrl,
      });
      if (docErr) throw docErr;

      setIdCardUrl(publicUrl);
      applyLocalReverificationIfNeeded();
      showToast("Cédula de Ciudadanía cargada con éxito.");
    } catch (err: any) {
      console.error("Error al subir Cédula:", err);
      setErrorMessage(
        err.message || "Error al subir documento de identidad."
      );
    } finally {
      setUploadingDoc(null);
      if (e.target) e.target.value = "";
    }
  };

  // 5. SUBIDA INDIVIDUAL DE LIBRETA MILITAR
  const handleUploadLibreta = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !userId) return;

    try {
      setUploadingDoc("libreta");
      const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const filePath = `military_booklets/${userId}/${Date.now()}_${cleanName}`;

      const { error: uploadError } = await supabase.storage
        .from("documents")
        .upload(filePath, file, { upsert: true });

      if (uploadError) throw uploadError;

      const {
        data: { publicUrl },
      } = supabase.storage.from("documents").getPublicUrl(filePath);

      const { error: updateErr } = await supabase
        .from("candidate_profiles")
        .update({
          document_libreta_url: publicUrl,
          ...buildReverificationPatch(),
          updated_at: new Date().toISOString(),
        } as any)
        .eq("user_id", userId);
      if (updateErr) throw updateErr;

      const { error: docErr } = await supabase.from("candidate_documents").insert({
        candidate_id: userId,
        doc_type: "libreta_militar",
        file_url: publicUrl,
      });
      if (docErr) throw docErr;

      setLibretaUrl(publicUrl);
      applyLocalReverificationIfNeeded();
      showToast("Libreta Militar cargada con éxito.");
    } catch (err: any) {
      console.error("Error al subir Libreta Militar:", err);
      setErrorMessage(err.message || "Error al subir la Libreta Militar.");
    } finally {
      setUploadingDoc(null);
      if (e.target) e.target.value = "";
    }
  };

  // 6. SUBIDA MÚLTIPLE DE DIPLOMAS Y CERTIFICADOS (document_diplomas_list)
  const handleUploadDiploma = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !userId) return;

    try {
      setUploadingDoc("diploma");
      const newItems: CandidateDiplomaItem[] = [];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const filePath = `diplomas/${userId}/${Date.now()}_${cleanName}`;

        const { error: uploadError } = await supabase.storage
          .from("documents")
          .upload(filePath, file, { upsert: true });

        if (uploadError) throw uploadError;

        const {
          data: { publicUrl },
        } = supabase.storage.from("documents").getPublicUrl(filePath);

        newItems.push({
          id: `dip-${Date.now()}-${i}`,
          name: file.name,
          url: publicUrl,
          uploaded_at: new Date().toISOString(),
        });

        const { error: docInsertErr } = await supabase
          .from("candidate_documents")
          .insert({
            candidate_id: userId,
            doc_type: "diploma_curso",
            file_url: publicUrl,
          });
        if (docInsertErr) throw docInsertErr;
      }

      const updatedList = [...diplomasList, ...newItems];
      const mainUrl = updatedList[0]?.url || null;

      const { error: profileUpdateErr } = await supabase
        .from("candidate_profiles")
        .update({
          document_diplomas_list: updatedList,
          document_diplomas_url: mainUrl,
          ...buildReverificationPatch(),
          updated_at: new Date().toISOString(),
        } as any)
        .eq("user_id", userId);
      if (profileUpdateErr) throw profileUpdateErr;

      if (!isAdministrative && courseId && mainUrl) {
        const { error: courseUpdateErr } = await supabase
          .from("candidate_courses")
          .update({ certificate_file_url: mainUrl })
          .eq("id", courseId);
        if (courseUpdateErr) {
          console.warn("Aviso actualizando certificado en candidate_courses:", courseUpdateErr);
        }
      }

      setDiplomasList(updatedList);
      setDiplomaUrl(mainUrl);
      applyLocalReverificationIfNeeded();
      showToast(`Se adjuntaron ${newItems.length} diploma(s) o certificado(s) con éxito.`);
    } catch (err: any) {
      console.error("Error al subir Diplomas:", err);
      setErrorMessage(err.message || "Error al subir diplomas.");
    } finally {
      setUploadingDoc(null);
      if (e.target) e.target.value = "";
    }
  };

  const handleRemoveDiplomaInProfile = async (index: number) => {
    if (!userId) return;
    const removedItem = diplomasList[index];
    if (!removedItem) return;

    try {
      setErrorMessage(null);
      const updatedList = diplomasList.filter((_, i) => i !== index);
      const newMainUrl = updatedList[0]?.url || null;

      // 1. Borrado real en public.candidate_documents para evitar que resucite al recargar
      if (removedItem.url) {
        const { error: deleteDocErr } = await supabase
          .from("candidate_documents")
          .delete()
          .eq("candidate_id", userId)
          .eq("file_url", removedItem.url);
        if (deleteDocErr) throw deleteDocErr;

        // 2. Limpieza en Supabase Storage si aplica (no bloqueante si política restringe borrado)
        const storagePath = extractStoragePath(removedItem.url);
        if (storagePath) {
          try {
            await supabase.storage.from("documents").remove([storagePath]);
          } catch {}
        }
      }

      // 3. Actualizar lista y URL principal en public.candidate_profiles
      const { error: updateProfileErr } = await supabase
        .from("candidate_profiles")
        .update({
          document_diplomas_list: updatedList,
          document_diplomas_url: newMainUrl,
          updated_at: new Date().toISOString(),
        } as any)
        .eq("user_id", userId);
      if (updateProfileErr) throw updateProfileErr;

      // 4. Sincronizar candidate_courses si apuntaba al diploma eliminado
      if (courseId && removedItem.url) {
        await supabase
          .from("candidate_courses")
          .update({ certificate_file_url: newMainUrl })
          .eq("id", courseId)
          .eq("certificate_file_url", removedItem.url);
      }

      setDiplomasList(updatedList);
      setDiplomaUrl(newMainUrl);
      showToast("Diploma o certificado eliminado permanentemente.");
    } catch (err: any) {
      console.error("Error eliminando diploma:", err);
      setErrorMessage(err.message || "No fue posible retirar el diploma.");
    }
  };

  // 7. GUARDAR SECCIÓN A: CABECERA Y CONTACTO
  const handleSaveHeader = async () => {
    if (!userId) return;
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const { error: profErr } = await supabase
        .from("profiles")
        .update({
          full_name: fullName.trim(),
          phone_whatsapp: phone.trim(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", userId);
      if (profErr) throw profErr;

      const { error: candErr } = await supabase
        .from("candidate_profiles")
        .update({
          city,
          locality_neighborhood: locality,
          ...buildReverificationPatch(),
          updated_at: new Date().toISOString(),
        } as any)
        .eq("user_id", userId);
      if (candErr) throw candErr;

      applyLocalReverificationIfNeeded();
      setEditingSection(null);
      showToast("Datos de contacto actualizados.");
    } catch (err: any) {
      setErrorMessage(err.message || "Error al guardar datos de contacto.");
    } finally {
      setIsSaving(false);
    }
  };

  // 8. GUARDAR SECCIÓN B: SEGMENTO, ESPECIALIDADES (HASTA 5) Y DESCRIPCIÓN
  const handleSaveRole = async () => {
    if (!userId) return;
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const fallbackRole = isAdministrative
        ? "Personal administrativo"
        : "Guarda de seguridad";
      const validRoles =
        selectedRoles.length > 0 ? selectedRoles.slice(0, 5) : [fallbackRole];
      const firstRole = normalizeSecurityRole(validRoles[0]);
      setPrimaryRole(firstRole);

      const { error: roleErr } = await supabase
        .from("candidate_profiles")
        .update({
          profile_segment: profileSegment,
          selected_roles: validRoles,
          primary_role: firstRole,
          years_experience: yearsExperience,
          bio_summary: bioSummary.trim(),
          has_military_booklet: isExemptFromMilitaryBooklet
            ? false
            : hasMilitaryBooklet,
          ...buildReverificationPatch(),
          updated_at: new Date().toISOString(),
        } as any)
        .eq("user_id", userId);
      if (roleErr) throw roleErr;

      applyLocalReverificationIfNeeded();
      setEditingSection(null);
      showToast("Tipo de perfil, especialidades y descripción guardados.");
    } catch (err: any) {
      setErrorMessage(err.message || "Error al guardar especialidades.");
    } finally {
      setIsSaving(false);
    }
  };

  // 9. GUARDAR SECCIÓN C: FORMACIÓN ACADÉMICA, CURSOS REALIZADOS Y SIMETRIC
  const handleSaveCourseAndEducation = async () => {
    if (!userId) return;
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const firstCourse = securityCourses[0] || null;
      const finalSimetric = isAdministrative
        ? false
        : firstCourse
        ? Boolean(firstCourse.hasSimetricCourse)
        : hasSimetricCourse;
      const finalSimetricNumber = isAdministrative
        ? null
        : firstCourse?.hasSimetricCourse && firstCourse.simetricCourseNumber
        ? firstCourse.simetricCourseNumber.trim()
        : simetricCourseNumber.trim() || null;

      const { error: eduErr } = await supabase
        .from("candidate_profiles")
        .update({
          education_level: educationLevel,
          education_title: requiresEducationTitle
            ? educationTitle.trim() || null
            : null,
          education_institution: educationInstitution.trim() || null,
          education_currently_studying: educationCurrentlyStudying,
          education_start_date: educationStartDate || null,
          education_end_date: educationCurrentlyStudying
            ? null
            : educationEndDate || null,
          ...(isAdministrative
            ? {}
            : {
                security_courses: securityCourses,
                has_simetric_course: finalSimetric,
                simetric_course_number: finalSimetricNumber,
              }),
          ...buildReverificationPatch(),
          updated_at: new Date().toISOString(),
        } as any)
        .eq("user_id", userId);
      if (eduErr) throw eduErr;

      // Sincronizar en candidate_courses el primer curso con fecha (solo para perfiles operativos)
      const activeCourseDate = firstCourse?.completionDate || courseCompletionDate;
      if (!isAdministrative && activeCourseDate) {
        const compDateObj = new Date(activeCourseDate);
        const expDateObj = new Date(compDateObj);
        expDateObj.setFullYear(expDateObj.getFullYear() + 1);
        const expirationDate = expDateObj.toISOString().split("T")[0];

        let targetCourseId = courseId;
        if (!targetCourseId) {
          const { data: existingCourse } = await supabase
            .from("candidate_courses")
            .select("id")
            .eq("candidate_id", userId)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (existingCourse?.id) {
            targetCourseId = existingCourse.id;
            setCourseId(existingCourse.id);
          }
        }

        if (targetCourseId) {
          const { error: courseUpdateErr } = await supabase
            .from("candidate_courses")
            .update({
              course_name: firstCourse?.courseName || courseName,
              academy_name: firstCourse?.academyName || academyName,
              completion_date: activeCourseDate,
              expiration_date: expirationDate,
              nro_credencial_supervigilancia: finalSimetricNumber,
            })
            .eq("id", targetCourseId);
          if (courseUpdateErr) throw courseUpdateErr;
        } else {
          const { data: newCourse, error: courseInsertErr } = await supabase
            .from("candidate_courses")
            .insert({
              candidate_id: userId,
              course_name: firstCourse?.courseName || courseName,
              academy_name: firstCourse?.academyName || academyName,
              completion_date: activeCourseDate,
              expiration_date: expirationDate,
              nro_credencial_supervigilancia: finalSimetricNumber,
              certificate_file_url: diplomaUrl,
            })
            .select("id")
            .single();
          if (courseInsertErr) throw courseInsertErr;

          if (newCourse) setCourseId(newCourse.id);
        }
      }

      applyLocalReverificationIfNeeded();
      setEditingSection(null);
      showToast(
        isAdministrative
          ? "Formación académica actualizada."
          : "Formación académica y cursos actualizados."
      );
    } catch (err: any) {
      setErrorMessage(err.message || "Error al guardar formación y cursos.");
    } finally {
      setIsSaving(false);
    }
  };

  // 10. GUARDAR SECCIÓN EXPERIENCIA LABORAL MÚLTIPLE (preservando work_experience_json)
  const handleAddExperienceInProfile = async () => {
    if (!newExpCompany.trim() || !newExpFunctions.trim()) {
      setErrorMessage("Ingresa el nombre de la Empresa y el rol o funciones.");
      return;
    }
    setErrorMessage(null);
    const nextExp: ProfileWorkExperience = {
      id: `exp-${Date.now()}`,
      company: newExpCompany.trim(),
      startDate: newExpStartDate || "",
      endDate: newExpCurrentlyWorking ? null : newExpEndDate || null,
      currentlyWorking: newExpCurrentlyWorking,
      functions: newExpFunctions.trim().slice(0, 500),
      role: newExpFunctions.trim().slice(0, 120),
    };
    const updatedList = [...workExperiences, nextExp];

    if (userId) {
      try {
        const mergedJson = mergeWorkExperienceJson(workExpJsonRef.current, {
          experiences: updatedList,
        });
        const { error: expErr } = await supabase
          .from("candidate_profiles")
          .update({
            work_experiences: updatedList,
            work_experience_json: mergedJson,
            ...buildReverificationPatch(),
            updated_at: new Date().toISOString(),
          } as any)
          .eq("user_id", userId);
        if (expErr) throw expErr;

        workExpJsonRef.current = mergedJson;
        setWorkExperiences(updatedList);
        setNewExpCompany("");
        setNewExpStartDate("");
        setNewExpEndDate("");
        setNewExpCurrentlyWorking(false);
        setNewExpFunctions("");
        applyLocalReverificationIfNeeded();
        showToast("Experiencia laboral añadida.");
      } catch (err: any) {
        setErrorMessage(err.message || "No fue posible guardar la experiencia laboral.");
      }
    }
  };

  const handleRemoveExperienceInProfile = async (expId: string) => {
    const updatedList = workExperiences.filter((e) => e.id !== expId);
    if (userId) {
      try {
        setErrorMessage(null);
        const mergedJson = mergeWorkExperienceJson(workExpJsonRef.current, {
          experiences: updatedList,
        });
        const { error: expErr } = await supabase
          .from("candidate_profiles")
          .update({
            work_experiences: updatedList,
            work_experience_json: mergedJson,
            updated_at: new Date().toISOString(),
          } as any)
          .eq("user_id", userId);
        if (expErr) throw expErr;

        workExpJsonRef.current = mergedJson;
        setWorkExperiences(updatedList);
        showToast("Experiencia laboral eliminada.");
      } catch (err: any) {
        setErrorMessage(err.message || "No fue posible eliminar la experiencia laboral.");
      }
    }
  };

  // 11. GUARDAR SECCIÓN D: COMPETENCIAS Y DOTACIÓN (usando mergeWorkExperienceJson)
  const handleSaveCompetencies = async () => {
    if (!userId) return;
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const patch = isAdministrative
        ? {
            skills: selectedSkills,
            shift_availability: shiftAvailability,
          }
        : {
            uniform_sizes: {
              shirt: shirtSize,
              pants: pantsSize,
              shoes: shoesSize,
              booklet: isExemptFromMilitaryBooklet ? "No aplica" : bookletType,
            },
            skills: selectedSkills,
            shift_availability: shiftAvailability,
          };

      const payloadJson = mergeWorkExperienceJson(workExpJsonRef.current, patch);

      const { error: compErr } = await supabase
        .from("candidate_profiles")
        .update({
          work_experience_json: payloadJson,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", userId);
      if (compErr) throw compErr;

      workExpJsonRef.current = payloadJson;
      setEditingSection(null);
      showToast(
        isAdministrative
          ? "Competencias actualizadas."
          : "Dotación y competencias actualizadas."
      );
    } catch (err: any) {
      setErrorMessage(err.message || "Error al guardar competencias.");
    } finally {
      setIsSaving(false);
    }
  };

  // 12. GUARDAR SECCIÓN E: VEHÍCULO PROPIO, LICENCIA, LIBRETA E IDENTIFICACIÓN
  const handleSaveMobility = async () => {
    if (!userId) return;
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const isMoto = hasOwnVehicle && vehicleType === "Motocicleta";
      const payloadJson = mergeWorkExperienceJson(workExpJsonRef.current, {
        shift_availability: shiftAvailability,
      });

      const baseUpdate: Record<string, any> = {
        national_id: nationalId.trim() || `CC-${userId.slice(0, 8)}`,
        has_military_booklet: isExemptFromMilitaryBooklet
          ? false
          : hasMilitaryBooklet,
        has_own_vehicle: hasOwnVehicle,
        vehicle_type: hasOwnVehicle ? vehicleType : null,
        driver_license_class: hasOwnVehicle
          ? driverLicenseClass.trim() || null
          : null,
        has_own_motorcycle: isMoto,
        has_driving_license:
          hasOwnVehicle && Boolean(driverLicenseClass.trim()),
        license_category: hasOwnVehicle
          ? driverLicenseClass.trim() || null
          : null,
        motorcycle_cc: isMoto ? motorcycleCc : null,
        work_experience_json: payloadJson,
        ...buildReverificationPatch(),
        updated_at: new Date().toISOString(),
      };

      const { error: firstErr } = await supabase
        .from("candidate_profiles")
        .update({
          ...baseUpdate,
          has_motorcycle: isMoto,
        } as any)
        .eq("user_id", userId);

      if (firstErr) {
        const { error: retryErr } = await supabase
          .from("candidate_profiles")
          .update(baseUpdate as any)
          .eq("user_id", userId);
        if (retryErr) throw retryErr;
      }

      workExpJsonRef.current = payloadJson;
      applyLocalReverificationIfNeeded();
      setEditingSection(null);
      showToast("Datos de movilidad e identificación actualizados.");
    } catch (err: any) {
      setErrorMessage(err.message || "Error al guardar movilidad e identificación.");
    } finally {
      setIsSaving(false);
    }
  };

  // 13. CÁLCULO DINÁMICO EN VIVO DE COMPLETITUD (0% A 100%, HONESTO Y ADAPTADO POR SEGMENTO)
  const hasAvatar = Boolean(avatarUrl && avatarUrl.trim().length > 0);
  const hasPersonalInfo = Boolean(
    fullName.trim().length >= 3 && phone.replace(/\D/g, "").length >= 7
  );
  const hasCity = Boolean(city && city.trim().length > 0);
  const hasRoleAndBio = Boolean(
    selectedRoles.length > 0 &&
      (bioSummary.trim().length > 15 ||
        yearsExperience > 0 ||
        workExperiences.length > 0)
  );
  const hasNationalId = isValidNationalId(nationalId);
  const hasCourse = Boolean(
    securityCourses.some((c) => Boolean(c.completionDate?.trim())) ||
      (courseCompletionDate && courseCompletionDate.trim().length > 0) ||
      hasSimetricCourse ||
      Boolean(educationInstitution.trim())
  );
  const hasAdminExperienceOrEducation = Boolean(
    workExperiences.length > 0 ||
      Boolean(educationInstitution.trim()) ||
      yearsExperience > 0 ||
      bioSummary.trim().length > 15
  );
  const hasResume = Boolean(resumeUrl && resumeUrl.trim().length > 0);
  const hasIdCard = Boolean(idCardUrl && idCardUrl.trim().length > 0);
  const hasDiploma = Boolean(
    diplomasList.length > 0 || (diplomaUrl && diplomaUrl.trim().length > 0)
  );

  const checklist = isAdministrative
    ? [
        {
          label: "Datos personales (Nombre y WhatsApp)",
          done: hasPersonalInfo,
          weight: 15,
        },
        {
          label: "Cédula de Ciudadanía válida",
          done: hasNationalId,
          weight: 15,
        },
        {
          label: "Ciudad de residencia registrada",
          done: hasCity,
          weight: 10,
        },
        {
          label: "Especialidad administrativa definida",
          done: selectedRoles.length > 0,
          weight: 15,
        },
        {
          label: "Experiencia laboral o formación académica",
          done: hasAdminExperienceOrEducation,
          weight: 20,
        },
        {
          label: "Hoja de Vida (PDF / Word) adjunta",
          done: hasResume,
          weight: 25,
        },
      ]
    : [
        { label: "Foto de perfil cargada", done: hasAvatar, weight: 12 },
        {
          label: "Datos de contacto (Nombre y WhatsApp)",
          done: hasPersonalInfo,
          weight: 13,
        },
        {
          label: "Especialidades (hasta 5) y perfil",
          done: hasRoleAndBio,
          weight: 15,
        },
        {
          label: "Cédula de Ciudadanía registrada",
          done: hasNationalId,
          weight: 15,
        },
        {
          label: "Cursos realizados / Registro SIMETRIC",
          done: hasCourse,
          weight: 15,
        },
        { label: "Hoja de Vida adjunta", done: hasResume, weight: 10 },
        { label: "Copia de Cédula adjunta", done: hasIdCard, weight: 10 },
        { label: "Diplomas o Certificados adjuntos", done: hasDiploma, weight: 10 },
      ];

  const totalPercentage = checklist.reduce(
    (acc, item) => (item.done ? acc + item.weight : acc),
    0
  );

  if (isLoading) {
    return (
      <div className="p-12 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
        <div className="w-4 h-4 border-2 border-[#0B3B70] border-t-transparent rounded-full animate-spin" />
        <span>Sincronizando tu Hoja de Vida...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ALERTA DE TOAST FLOTANTE */}
      {successToast && (
        <div className="fixed top-20 right-4 z-50 bg-emerald-50 border border-emerald-300 text-emerald-900 px-4 py-3 rounded-2xl shadow-lg flex items-center gap-2.5">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" strokeWidth={1.75} />
          <span className="text-xs font-semibold">{successToast}</span>
        </div>
      )}

      {errorMessage && (
        <div className="fixed top-20 right-4 z-50 bg-rose-50 border border-rose-300 text-rose-900 px-4 py-3 rounded-2xl shadow-lg flex items-center gap-2.5">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" strokeWidth={1.75} />
          <span className="text-xs font-semibold">{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-rose-400 hover:text-rose-600 ml-2"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 1. ENCABEZADO PRINCIPAL ALINEADO AL GRID MAX-W-7XL */}
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Mi Hoja de Vida
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {isAdministrative
              ? "Gestiona tu perfil administrativo, especialidades, formación académica y soportes verificados."
              : "Gestiona tu perfil operativo, especialidades, formación académica y soportes verificados."}
          </p>
        </div>
        <Link
          href="/guarda/documentos"
          className="rounded-full bg-white hover:bg-[#EAF3FA] text-[#0B3B70] border border-slate-200 text-xs font-semibold px-4 py-2 inline-flex items-center gap-1.5 self-start sm:self-auto shadow-sm transition-colors"
        >
          <Shield className="w-4 h-4 text-[#005DA4]" strokeWidth={1.75} />
          <span>Configurar HV y Soportes</span>
        </Link>
      </div>

      {/* INSIGNIA DE ESTADO DE VERIFICACIÓN DE ANTECEDENTES (FASE B) */}
      <div className="max-w-7xl mx-auto">
        {isVerified && verificationStatus === "aprobado" ? (
          <div className="flex flex-wrap items-center gap-2 px-3.5 py-2 rounded-2xl sm:rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold shadow-sm">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" strokeWidth={1.75} />
              <span>Perfil Verificado</span>
            </span>
            <span className="text-[11px] font-normal text-emerald-700">
              • Habilitado para postularte a todas las vacantes
            </span>
          </div>
        ) : verificationStatus === "rechazado" ? (
          <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
            <div className="flex items-start gap-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 font-bold shrink-0">
                <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" strokeWidth={1.75} />
                <span>Requiere Corrección</span>
              </span>
              <span className="text-rose-800 leading-relaxed">
                {verificationNotes ||
                  "Nuestro equipo solicitó ajustar tus soportes documentales para completar la verificación."}
              </span>
            </div>
            <Link
              href="/guarda/documentos"
              className="rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-4 py-1.5 shrink-0 text-center transition-colors"
            >
              Corregir soportes
            </Link>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 px-3.5 py-2 rounded-2xl sm:rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold shadow-sm">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" strokeWidth={1.75} />
              <span>En Verificación de Antecedentes</span>
            </span>
            <span className="text-[11px] font-normal text-amber-700">
              • Nuestro equipo está validando tu cédula y soportes
            </span>
          </div>
        )}
      </div>

      {/* 2. LAYOUT DE 2 COLUMNAS (lg:grid-cols-12 gap-6) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* ========================================================================= */}
        {/* COLUMNA IZQUIERDA PRINCIPAL (lg:col-span-8) - TARJETA BLANCA CONTINUA     */}
        {/* ========================================================================= */}
        <div className="lg:col-span-8 bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-8 shadow-sm space-y-8">
          {/* --------------------------------------------------------------------- */}
          {/* SECCIÓN A: CABECERA CON FOTO, BOTÓN + Y CONTACTO (✏️)                 */}
          {/* --------------------------------------------------------------------- */}
          <div className="relative pb-6 border-b border-slate-100">
            {editingSection !== "header" ? (
              <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
                {/* Foto circular con botón '+' flotante */}
                <div className="relative shrink-0">
                  <div className="w-28 h-28 rounded-full border-2 border-slate-100 shadow-sm overflow-hidden bg-[#0B3B70] text-white flex items-center justify-center font-bold text-2xl">
                    {avatarUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={avatarUrl}
                        alt={fullName || "Aspirante"}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span>
                        {fullName ? fullName.slice(0, 2).toUpperCase() : "PO"}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    disabled={uploadingDoc === "avatar"}
                    className="w-8 h-8 rounded-full bg-[#005DA4] hover:bg-[#0B3B70] text-white flex items-center justify-center shadow-md absolute bottom-0 right-0 cursor-pointer active:scale-95 transition-all"
                    title="Subir o cambiar foto de perfil"
                  >
                    {uploadingDoc === "avatar" ? (
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <Camera className="w-4 h-4" />
                    )}
                  </button>
                  <input
                    type="file"
                    ref={avatarInputRef}
                    accept="image/*"
                    onChange={handleAvatarChange}
                    className="hidden"
                  />
                </div>

                {/* Datos de Identificación y Contacto */}
                <div className="flex-1 text-center sm:text-left min-w-0 space-y-1">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-bold text-slate-900 tracking-tight leading-tight">
                        {fullName ||
                          (isAdministrative
                            ? "Personal Administrativo del Sector Seguridad"
                            : "Personal Operativo de Seguridad")}
                      </h2>
                      <p className="text-xs font-semibold text-slate-600 flex items-center justify-center sm:justify-start gap-1 mt-0.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        <span>
                          {city}
                          {locality ? ` • ${locality}` : ""}
                        </span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setEditingSection("header")}
                      className="p-2 rounded-full text-[#005DA4] hover:bg-[#EAF3FA] transition-colors cursor-pointer shrink-0"
                      title="Editar datos de contacto"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="pt-2 flex flex-wrap items-center justify-center sm:justify-start gap-4 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-slate-600 font-medium">
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      <span>{email || authEmail || "Sin correo"}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-slate-800 font-bold">
                      <Phone className="w-3.5 h-3.5 text-emerald-600" strokeWidth={1.75} />
                      <span className={phone ? "font-mono tabular-nums" : "font-medium text-slate-500"}>
                        {phone ? `+57 ${phone}` : "Sin celular registrado"}
                      </span>
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              /* MODO EDICIÓN SECCIÓN A */
              <div className="space-y-4 bg-[#F2F5F8]/70 p-5 rounded-2xl border border-slate-200">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <span className="text-xs font-bold text-[#0B3B70] uppercase tracking-wider">
                    Editar Datos Personales y de Contacto
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingSection(null)}
                    className="text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Nombre Completo
                    </label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Nombres y apellidos completos"
                      className="w-full h-11 bg-white border border-slate-300 rounded-md px-3 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#005DA4]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      WhatsApp / Teléfono
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Ej. 3001234567"
                      className="w-full h-11 bg-white border border-slate-300 rounded-md px-3 text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:border-[#005DA4]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Ciudad Principal
                    </label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full h-11 bg-white border border-slate-300 rounded-md px-2.5 text-xs font-medium text-slate-900 focus:outline-none focus:border-[#005DA4]"
                    >
                      <option value="Bogotá D.C.">Bogotá D.C.</option>
                      <option value="Medellín">Medellín</option>
                      <option value="Cali">Cali</option>
                      <option value="Barranquilla">Barranquilla</option>
                      <option value="Bucaramanga">Bucaramanga</option>
                      <option value="Cartagena">Cartagena</option>
                      <option value="Pereira">Pereira</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Barrio o Localidad
                    </label>
                    <input
                      type="text"
                      value={locality}
                      onChange={(e) => setLocality(e.target.value)}
                      placeholder="Ej. Suba, Kennedy, Poblado..."
                      className="w-full h-11 bg-white border border-slate-300 rounded-md px-3 text-xs font-medium text-slate-900 focus:outline-none focus:border-[#005DA4]"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingSection(null)}
                    className="px-4 py-1.5 rounded-full text-xs font-semibold text-slate-600 hover:bg-slate-200"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveHeader}
                    disabled={isSaving}
                    className="px-5 py-1.5 rounded-full bg-[#0B3B70] text-white text-xs font-semibold hover:bg-[#082B54] shadow-sm"
                  >
                    Guardar
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* --------------------------------------------------------------------- */}
          {/* SECCIÓN B: ESPECIALIDADES SELECCIONADAS (HASTA 5) Y DESCRIPCIÓN (✏️)  */}
          {/* --------------------------------------------------------------------- */}
          <div className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 tracking-tight">
                      {formatSecurityRoleLabel(
                        (selectedRoles[0] as SecurityRoleType) || primaryRole
                      )}
                    </h3>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#EAF3FA] text-[#0B3B70] border border-[#D5E6F5]">
                      {isAdministrative ? (
                        <Briefcase className="w-3 h-3 text-[#005DA4]" strokeWidth={1.75} />
                      ) : (
                        <Shield className="w-3 h-3 text-[#005DA4]" strokeWidth={1.75} />
                      )}
                      <span>
                        {isAdministrative
                          ? "Personal Administrativo"
                          : "Personal Operativo"}
                      </span>
                    </span>
                  </div>
                  <span className="text-xs text-[#005DA4] font-semibold">
                    {yearsExperience} año{yearsExperience !== 1 ? "s" : ""} de
                    experiencia certificada
                  </span>
                </div>

                {/* Píldoras de las especialidades seleccionadas (selected_roles, hasta 5) */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {selectedRoles.map((roleItem, idx) => (
                    <span
                      key={roleItem}
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full border ${
                        idx === 0
                          ? "bg-[#0B3B70] text-white border-[#0B3B70]"
                          : "bg-[#EAF3FA] text-[#0B3B70] border-[#D5E6F5]"
                      }`}
                    >
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                          idx === 0
                            ? "bg-[#FFE066] text-[#0B3B70]"
                            : "bg-white text-[#005DA4]"
                        }`}
                      >
                        {idx === 0 ? "1° Principal" : `${idx + 1}°`}
                      </span>
                      <span>{roleItem}</span>
                    </span>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  setEditingSection(editingSection === "role" ? null : "role")
                }
                className="p-2 rounded-full text-[#005DA4] hover:bg-[#EAF3FA] transition-colors cursor-pointer shrink-0"
                title="Editar especialidades y descripción"
              >
                <Pencil className="w-4 h-4" />
              </button>
            </div>

            {editingSection !== "role" ? (
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed pt-1">
                {bioSummary.trim() ||
                  (isAdministrative
                    ? "Profesional administrativo del sector de seguridad privada con orientación a resultados, gestión documental y soporte corporativo."
                    : "Personal de seguridad privada con vocación de servicio, disciplina y cumplimiento normativo ante la SuperVigilancia. Experiencia en control de acceso, rondas y protección de activos en instalaciones corporativas y residenciales.")}
              </p>
            ) : (
              /* MODO EDICIÓN SECCIÓN B */
              <div className="space-y-4 bg-[#F2F5F8]/70 p-5 rounded-2xl border border-slate-200 mt-2">
                {/* Selector de Segmento: Personal Operativo vs Personal Administrativo */}
                <div>
                  <label className="block font-bold text-slate-800 text-xs mb-1.5">
                    Tipo de Perfil en el Sector:
                  </label>
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-white border border-slate-200">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileSegment("operativo");
                        setRoleLimitNotice(null);
                        const stillValid = selectedRoles.filter((r) =>
                          OPERATIONAL_PROFILE_ROLES.includes(r)
                        );
                        if (stillValid.length === 0) {
                          setSelectedRoles(["Guarda de seguridad"]);
                          setPrimaryRole("Guarda de seguridad");
                        } else {
                          setSelectedRoles(stillValid);
                          setPrimaryRole(stillValid[0] as SecurityRoleType);
                        }
                      }}
                      className={`h-10 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 px-2 transition-all cursor-pointer ${
                        !isAdministrative
                          ? "bg-[#0B3B70] text-white shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Shield className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span className="truncate">Personal Operativo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileSegment("administrativo");
                        setRoleLimitNotice(null);
                        setHasMilitaryBooklet(false);
                        const stillValid = selectedRoles.filter((r) =>
                          ADMINISTRATIVE_PROFILE_ROLES.includes(r)
                        );
                        if (stillValid.length === 0) {
                          setSelectedRoles(["Personal administrativo"]);
                          setPrimaryRole("Personal administrativo");
                        } else {
                          setSelectedRoles(stillValid);
                          setPrimaryRole(stillValid[0] as SecurityRoleType);
                        }
                      }}
                      className={`h-10 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 px-2 transition-all cursor-pointer ${
                        isAdministrative
                          ? "bg-[#0B3B70] text-white shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Briefcase className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span className="truncate">Personal Administrativo</span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <label className="block font-bold text-slate-800 text-xs">
                    {isAdministrative
                      ? "Especialidades Administrativas (Selecciona hasta 5):"
                      : "Especialidades en Seguridad Privada (Selecciona hasta 5):"}
                  </label>
                  <span className="text-[11px] font-bold text-[#0B3B70] bg-[#EAF3FA] px-2.5 py-0.5 rounded-full border border-[#D5E6F5] shrink-0">
                    {selectedRoles.length} / 5 seleccionadas
                  </span>
                </div>

                {roleLimitNotice && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800">
                    {roleLimitNotice}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {(isAdministrative
                    ? ADMINISTRATIVE_PROFILE_ROLES
                    : OPERATIONAL_PROFILE_ROLES
                  ).map((roleLabel) => {
                    const idx = selectedRoles.indexOf(roleLabel);
                    const isSel = idx !== -1;
                    return (
                      <button
                        key={roleLabel}
                        type="button"
                        onClick={() => handleToggleRoleInProfile(roleLabel)}
                        className={`p-2.5 rounded-xl text-xs font-semibold border text-left flex items-center justify-between gap-1.5 transition-all cursor-pointer ${
                          isSel
                            ? "bg-[#0B3B70] text-white border-[#0B3B70]"
                            : "bg-white text-slate-700 border-slate-200 hover:border-[#005DA4]"
                        }`}
                      >
                        <span className="truncate">{roleLabel}</span>
                        {isSel && (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                              idx === 0
                                ? "bg-[#FFE066] text-[#0B3B70]"
                                : "bg-white/20 text-white"
                            }`}
                          >
                            {idx === 0 ? "1°" : `${idx + 1}°`}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Años de Experiencia
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="40"
                      value={yearsExperience}
                      onChange={(e) =>
                        setYearsExperience(parseInt(e.target.value, 10) || 0)
                      }
                      className="w-full h-11 bg-white border border-slate-300 rounded-md px-3 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-[#005DA4]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1 text-xs">
                    Descripción / Resumen Profesional
                  </label>
                  <textarea
                    rows={3}
                    value={bioSummary}
                    onChange={(e) => setBioSummary(e.target.value)}
                    placeholder={
                      isAdministrative
                        ? "Describe tus principales logros, áreas administrativas y herramientas que dominas..."
                        : "Describe tus principales responsabilidades, habilidades y logros operativos..."
                    }
                    className="w-full bg-white border border-slate-300 rounded-md p-3 text-xs text-slate-900 focus:outline-none focus:border-[#005DA4]"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditingSection(null)}
                    className="px-4 py-1.5 rounded-full text-xs font-semibold text-slate-600 hover:bg-slate-200"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveRole}
                    disabled={isSaving}
                    className="px-5 py-1.5 rounded-full bg-[#0B3B70] text-white text-xs font-semibold hover:bg-[#082B54] shadow-sm"
                  >
                    Guardar
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* --------------------------------------------------------------------- */}
          {/* SECCIÓN C: FORMACIÓN ACADÉMICA (Y CURSOS / SIMETRIC SOLO OPERATIVOS)  */}
          {/* --------------------------------------------------------------------- */}
          <div className="space-y-4 pb-6 border-b border-slate-100">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 tracking-tight">
                {isAdministrative
                  ? "Formación Académica"
                  : "Formación Académica, Cursos y Registro SIMETRIC"}
              </h3>
              <button
                type="button"
                onClick={() =>
                  setEditingSection(
                    editingSection === "course" ? null : "course"
                  )
                }
                className="p-2 rounded-full text-[#005DA4] hover:bg-[#EAF3FA] transition-colors cursor-pointer"
                title={
                  isAdministrative
                    ? "Editar formación académica"
                    : "Editar formación académica y cursos"
                }
              >
                <Pencil className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {editingSection !== "course" ? (
              <div className="space-y-4">
                {/* Tarjeta Formación Académica */}
                <div className="p-4 rounded-2xl border border-slate-200 bg-[#F2F5F8] space-y-1.5">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B3B70]">
                      <GraduationCap className="w-4 h-4 text-[#005DA4]" />
                      <span>{educationLevel}</span>
                    </span>
                    <span className="text-[11px] font-semibold text-[#005DA4] bg-[#EAF3FA] border border-[#D5E6F5] px-2.5 py-0.5 rounded-full">
                      {educationCurrentlyStudying
                        ? "Cursando actualmente"
                        : educationEndDate
                        ? `Finalizado: ${formatReadableDate(educationEndDate)}`
                        : "Estudio registrado"}
                    </span>
                  </div>

                  {requiresEducationTitle && educationTitle && (
                    <p className="text-xs font-bold text-slate-900">
                      Título recibido: {educationTitle}
                    </p>
                  )}

                  <p className="text-xs text-slate-600 font-medium">
                    Institución:{" "}
                    <strong className="text-slate-800">
                      {educationInstitution || "Por especificar"}
                    </strong>
                  </p>

                  {(educationStartDate ||
                    educationEndDate ||
                    educationCurrentlyStudying) && (
                    <p className="text-[11px] text-slate-500">
                      Periodo:{" "}
                      {educationStartDate
                        ? formatReadableDate(educationStartDate)
                        : "Inicio no registrado"}{" "}
                      —{" "}
                      {educationCurrentlyStudying
                        ? "Cursando actualmente"
                        : educationEndDate
                        ? formatReadableDate(educationEndDate)
                        : "Completado"}
                    </p>
                  )}
                </div>

                {/* Línea de tiempo Cursos Realizados (Solo para perfiles operativos) */}
                {!isAdministrative && (
                  <div className="space-y-2 pt-1">
                    <span className="text-xs font-bold text-slate-800 block">
                      Cursos de Seguridad Realizados ({securityCourses.length || 1})
                    </span>

                    <div className="relative pl-6 space-y-4 pt-1">
                      <div className="absolute left-[7px] top-2 bottom-1 w-0.5 bg-slate-200" />

                      {securityCourses.length > 0 ? (
                        securityCourses.map((c, idx) => (
                          <div key={c.id || idx} className="relative">
                            <div className="w-3.5 h-3.5 rounded-full bg-[#005DA4] ring-4 ring-[#EAF3FA] absolute -left-[23px] top-1" />
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="text-sm font-bold text-slate-900">
                                  {c.courseName || `Curso #${idx + 1}`}
                                </h4>
                                {c.hasSimetricCourse && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EAF3FA] text-[#0B3B70] border border-[#D5E6F5] inline-flex items-center gap-1">
                                    <Award className="w-3 h-3 text-[#FFE066]" strokeWidth={1.75} />
                                    <span>SIMETRIC: {c.simetricCourseNumber || "Activo"}</span>
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-600 font-medium mt-0.5">
                                {c.academyName || "Academia de Seguridad Autorizada"}
                              </p>
                              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
                                <span>
                                  Fecha de realización:{" "}
                                  <strong className="text-slate-800">
                                    {c.completionDate
                                      ? formatReadableDate(c.completionDate)
                                      : "Sin registrar"}
                                  </strong>
                                </span>
                                <span>•</span>
                                <span>
                                  Curso SIMETRIC:{" "}
                                  <strong className={c.hasSimetricCourse ? "text-[#0B3B70]" : "text-slate-500"}>
                                    {c.hasSimetricCourse ? (
                                      <>
                                        Sí (N°{" "}
                                        <span className="font-mono tabular-nums">
                                          {c.simetricCourseNumber || "Registrado"}
                                        </span>
                                        )
                                      </>
                                    ) : (
                                      "No registrado"
                                    )}
                                  </strong>
                                </span>
                              </div>
                            </div>
                          </div>
                        ))
                      ) : (
                        /* Fallback para curso único tradicional */
                        <div className="relative">
                          <div className="w-3.5 h-3.5 rounded-full bg-[#005DA4] ring-4 ring-[#EAF3FA] absolute -left-[23px] top-1" />
                          <div>
                            <h4 className="text-sm font-bold text-slate-900">
                              {courseName}
                            </h4>
                            <p className="text-xs text-slate-600 font-medium mt-0.5">
                              {academyName}
                            </p>
                            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
                              <span>
                                Fecha:{" "}
                                <strong className="text-slate-800">
                                  {courseCompletionDate || "Sin registrar"}
                                </strong>
                              </span>
                              <span>•</span>
                              <span>
                                Curso SIMETRIC:{" "}
                                <strong className="text-[#0B3B70]">
                                  {hasSimetricCourse ? (
                                    <>
                                      Sí (Registro:{" "}
                                      <span className="font-mono tabular-nums">
                                        {simetricCourseNumber || "Activo"}
                                      </span>
                                      )
                                    </>
                                  ) : (
                                    "No registrado"
                                  )}
                                </strong>
                              </span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Caja de sugerencia azul suave */}
                <div className="bg-[#EAF3FA]/60 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-700 border border-[#D5E6F5]">
                  <div className="flex items-start gap-2.5">
                    <Lightbulb className="w-4 h-4 text-[#005DA4] shrink-0 mt-0.5" strokeWidth={1.75} />
                    <p className="leading-relaxed">
                      {isAdministrative
                        ? "Mantén actualizada tu formación académica y tus diplomas o certificaciones administrativas en Configuración de HV y Soportes."
                        : "Mantén al día tu reentrenamiento anual y tu certificación SIMETRIC. Puedes agregar varios cursos realizados y gestionar tus certificados en Configuración de HV y Soportes."}
                    </p>
                  </div>
                  <Link
                    href="/guarda/documentos"
                    className="font-bold text-[#0B3B70] hover:underline whitespace-nowrap shrink-0 self-end sm:self-auto inline-flex items-center gap-1"
                  >
                    <span>Abrir Configuración de HV</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  </Link>
                </div>
              </div>
            ) : (
              /* MODO EDICIÓN SECCIÓN C */
              <div className="space-y-5 bg-[#F2F5F8]/70 p-5 rounded-2xl border border-slate-200">
                <span className="text-xs font-bold text-[#0B3B70] uppercase tracking-wider block">
                  {isAdministrative
                    ? "Editar Formación Académica"
                    : "Editar Formación Académica y Cursos Realizados"}
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Formación Académica
                    </label>
                    <select
                      value={educationLevel}
                      onChange={(e) => setEducationLevel(e.target.value)}
                      className="w-full h-9 bg-white border border-slate-300 rounded-xl px-2.5 text-xs font-medium text-slate-900 focus:outline-none focus:border-[#005DA4]"
                    >
                      {EDUCATION_LEVEL_OPTIONS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Nombre de la institución
                    </label>
                    <input
                      type="text"
                      value={educationInstitution}
                      onChange={(e) => setEducationInstitution(e.target.value)}
                      placeholder="Colegio / SENA / Universidad"
                      className="w-full h-9 bg-white border border-slate-300 rounded-xl px-3 text-xs font-medium text-slate-900 focus:outline-none focus:border-[#005DA4]"
                    />
                  </div>

                  {requiresEducationTitle && (
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 mb-1">
                        Nombre del título que recibió
                      </label>
                      <input
                        type="text"
                        value={educationTitle}
                        onChange={(e) => setEducationTitle(e.target.value)}
                        placeholder="Ej. Tecnólogo en Seguridad / Profesional..."
                        className="w-full h-9 bg-white border border-slate-300 rounded-xl px-3 text-xs font-medium text-slate-900 focus:outline-none focus:border-[#005DA4]"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Fecha de inicio (Estudios)
                    </label>
                    <input
                      type="date"
                      value={educationStartDate}
                      onChange={(e) => setEducationStartDate(e.target.value)}
                      className="w-full h-9 bg-white border border-slate-300 rounded-xl px-3 text-xs font-mono text-slate-900 focus:outline-none focus:border-[#005DA4]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">
                        Fecha de fin
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#005DA4] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={educationCurrentlyStudying}
                          onChange={(e) =>
                            setEducationCurrentlyStudying(e.target.checked)
                          }
                        />
                        <span>Cursando actualmente</span>
                      </label>
                    </div>
                    {!educationCurrentlyStudying ? (
                      <input
                        type="date"
                        value={educationEndDate}
                        onChange={(e) => setEducationEndDate(e.target.value)}
                        className="w-full h-9 bg-white border border-slate-300 rounded-xl px-3 text-xs font-mono text-slate-900 focus:outline-none focus:border-[#005DA4]"
                      />
                    ) : (
                      <div className="h-9 rounded-xl bg-slate-100 border border-slate-200 px-3 flex items-center text-xs font-semibold text-[#005DA4]">
                        Cursando actualmente
                      </div>
                    )}
                  </div>
                </div>

                {/* Edición de cursos de seguridad (Solo para perfiles operativos) */}
                {!isAdministrative && (
                <div className="pt-3 border-t border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">
                      Cursos de Seguridad Realizados
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSecurityCourses((prev) => [
                          ...prev,
                          {
                            id: `c-${Date.now()}-${Math.random()}`,
                            courseName: "Reentrenamiento en Vigilancia",
                            academyName: "",
                            completionDate: "",
                            hasSimetricCourse: false,
                            simetricCourseNumber: "",
                          },
                        ])
                      }
                      className="text-xs font-semibold text-[#005DA4] hover:underline inline-flex items-center gap-1"
                    >
                      <Plus className="w-4 h-4" strokeWidth={1.75} />
                      <span>Añadir otro curso</span>
                    </button>
                  </div>

                  <div className="space-y-3">
                    {securityCourses.map((c, idx) => (
                      <div
                        key={c.id || idx}
                        className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#0B3B70]">
                            Curso #{idx + 1}
                          </span>
                          {securityCourses.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setSecurityCourses((prev) =>
                                  prev.filter((_, i) => i !== idx)
                                )
                              }
                              className="text-slate-400 hover:text-rose-600"
                              title="Quitar curso"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Nombre o Tipo de Curso
                            </label>
                            <input
                              type="text"
                              list="common-courses-profile"
                              value={c.courseName}
                              onChange={(e) => {
                                const val = e.target.value;
                                setSecurityCourses((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, courseName: val } : item
                                  )
                                );
                              }}
                              placeholder="Ej. Reentrenamiento en Vigilancia"
                              className="w-full h-8 bg-slate-50 border border-slate-300 rounded-lg px-2.5 text-xs text-slate-900"
                            />
                            <datalist id="common-courses-profile">
                              {COMMON_SECURITY_COURSES.map((opt) => (
                                <option key={opt} value={opt} />
                              ))}
                            </datalist>
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Academia Emisora
                            </label>
                            <input
                              type="text"
                              value={c.academyName}
                              onChange={(e) => {
                                const val = e.target.value;
                                setSecurityCourses((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, academyName: val } : item
                                  )
                                );
                              }}
                              placeholder="Academia autorizada"
                              className="w-full h-8 bg-slate-50 border border-slate-300 rounded-lg px-2.5 text-xs text-slate-900"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Fecha de realización
                            </label>
                            <input
                              type="date"
                              value={c.completionDate}
                              onChange={(e) => {
                                const val = e.target.value;
                                setSecurityCourses((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, completionDate: val } : item
                                  )
                                );
                              }}
                              className="w-full h-8 bg-slate-50 border border-slate-300 rounded-lg px-2.5 text-xs font-mono text-slate-900"
                            />
                          </div>

                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[11px] font-semibold text-slate-600">
                                ¿Cuenta con curso SIMETRIC?
                              </label>
                              <input
                                type="checkbox"
                                checked={c.hasSimetricCourse}
                                onChange={(e) => {
                                  const val = e.target.checked;
                                  setSecurityCourses((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? { ...item, hasSimetricCourse: val }
                                        : item
                                    )
                                  );
                                }}
                              />
                            </div>
                            {c.hasSimetricCourse ? (
                              <input
                                type="text"
                                value={c.simetricCourseNumber}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setSecurityCourses((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? { ...item, simetricCourseNumber: val }
                                        : item
                                    )
                                  );
                                }}
                                placeholder="N° de registro SIMETRIC"
                                className="w-full h-8 bg-slate-50 border border-slate-300 rounded-lg px-2.5 text-xs font-mono text-slate-900"
                              />
                            ) : (
                              <span className="text-[10px] text-slate-400 block pt-1">
                                Sin registro SIMETRIC
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditingSection(null)}
                    className="px-4 py-1.5 rounded-full text-xs font-semibold text-slate-600 hover:bg-slate-200"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveCourseAndEducation}
                    disabled={isSaving}
                    className="px-5 py-1.5 rounded-full bg-[#0B3B70] text-white text-xs font-semibold hover:bg-[#082B54] shadow-sm"
                  >
                    Guardar
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* --------------------------------------------------------------------- */}
          {/* SECCIÓN EXPERIENCIAS LABORALES MÚLTIPLES (work_experiences)           */}
          {/* --------------------------------------------------------------------- */}
          <div className="space-y-4 pb-6 border-b border-slate-100">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 tracking-tight">
                  Experiencia Laboral
                </h3>
                <p className="text-xs text-slate-500">
                  Historial de empresas, fechas laboradas y funciones desempeñadas.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setEditingSection(
                    editingSection === "experience" ? null : "experience"
                  )
                }
                className="rounded-full border border-[#0B3B70] text-[#0B3B70] hover:bg-[#EAF3FA] px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer self-start sm:self-auto shrink-0"
              >
                {editingSection === "experience"
                  ? "Cerrar"
                  : "+ Añadir experiencia"}
              </button>
            </div>

            {workExperiences.length === 0 ? (
              <div className="p-4 rounded-2xl bg-[#F2F5F8] border border-slate-200 text-xs text-slate-500 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span>Aún no has registrado experiencias laborales.</span>
                <Link
                  href="/guarda/documentos"
                  className="font-bold text-[#005DA4] hover:underline inline-flex items-center gap-1"
                >
                  <span>Agregar en Configuración de HV</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                {workExperiences.map((exp) => (
                  <div
                    key={exp.id}
                    className="p-4 rounded-2xl border border-slate-200 bg-[#F2F5F8] flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                          <Briefcase className="w-3.5 h-3.5 text-[#005DA4]" />
                          {exp.company}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#005DA4] bg-[#EAF3FA] border border-[#D5E6F5] px-2.5 py-0.5 rounded-full">
                          <Calendar className="w-3 h-3" />
                          <span>
                            {exp.startDate
                              ? formatReadableDate(exp.startDate)
                              : "Inicio"}{" "}
                            —{" "}
                            {exp.currentlyWorking
                              ? "Trabajando actualmente en esta empresa"
                              : exp.endDate
                              ? formatReadableDate(exp.endDate)
                              : "Finalizado"}
                          </span>
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed break-words pt-0.5">
                        {exp.functions}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveExperienceInProfile(exp.id)}
                      className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition-colors shrink-0 cursor-pointer"
                      title="Eliminar experiencia"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {editingSection === "experience" && (
              <div className="p-5 rounded-2xl border border-slate-200 bg-[#F2F5F8]/70 space-y-3 text-xs">
                <span className="text-xs font-bold text-[#0B3B70] uppercase tracking-wider block">
                  Añadir Experiencia Laboral
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-1">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Empresa
                    </label>
                    <input
                      type="text"
                      placeholder="Empresa"
                      value={newExpCompany}
                      onChange={(e) => setNewExpCompany(e.target.value)}
                      className="w-full h-9 bg-white border border-slate-300 rounded-xl px-3 text-xs text-slate-900 focus:outline-none focus:border-[#005DA4]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Fecha de inicio
                    </label>
                    <input
                      type="date"
                      value={newExpStartDate}
                      onChange={(e) => setNewExpStartDate(e.target.value)}
                      className="w-full h-9 bg-white border border-slate-300 rounded-xl px-3 text-xs font-mono text-slate-900 focus:outline-none focus:border-[#005DA4]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">
                        Fecha de fin
                      </label>
                      <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#005DA4] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newExpCurrentlyWorking}
                          onChange={(e) =>
                            setNewExpCurrentlyWorking(e.target.checked)
                          }
                        />
                        <span>Trabajando actualmente</span>
                      </label>
                    </div>
                    {!newExpCurrentlyWorking ? (
                      <input
                        type="date"
                        value={newExpEndDate}
                        onChange={(e) => setNewExpEndDate(e.target.value)}
                        className="w-full h-9 bg-white border border-slate-300 rounded-xl px-3 text-xs font-mono text-slate-900 focus:outline-none focus:border-[#005DA4]"
                      />
                    ) : (
                      <div className="h-9 rounded-xl bg-slate-100 border border-slate-200 px-3 flex items-center text-[11px] font-semibold text-[#005DA4]">
                        Trabajando actualmente en esta empresa
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-slate-700">
                      Rol o funciones desempeñadas
                    </label>
                    <span className="text-[11px] text-slate-400">
                      <span className="font-mono tabular-nums">{newExpFunctions.length} / 500</span> caracteres
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={newExpFunctions}
                    onChange={(e) =>
                      setNewExpFunctions(e.target.value.slice(0, 500))
                    }
                    placeholder="Describe tu rol o funciones desempeñadas (máximo 500 caracteres)..."
                    className="w-full bg-white border border-slate-300 rounded-xl p-3 text-xs text-slate-900 focus:outline-none focus:border-[#005DA4]"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingSection(null)}
                    className="px-4 py-1.5 rounded-full text-xs font-semibold text-slate-600 hover:bg-slate-200"
                  >
                    Cerrar
                  </button>
                  <button
                    type="button"
                    onClick={handleAddExperienceInProfile}
                    className="px-5 py-1.5 rounded-full bg-[#0B3B70] text-white text-xs font-semibold hover:bg-[#082B54] inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Guardar experiencia</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* --------------------------------------------------------------------- */}
          {/* SECCIÓN D: COMPETENCIAS (Y DOTACIÓN SOLO PARA PERFILES OPERATIVOS)    */}
          {/* --------------------------------------------------------------------- */}
          <div className="space-y-4 pb-6 border-b border-slate-100">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900 tracking-tight">
                {isAdministrative
                  ? "Conocimientos y competencias"
                  : "Conocimientos, competencias y dotación"}
              </h3>
              <button
                type="button"
                onClick={() =>
                  setEditingSection(
                    editingSection === "competencies" ? null : "competencies"
                  )
                }
                className="rounded-full border border-[#0B3B70] text-[#0B3B70] hover:bg-[#EAF3FA] px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer self-start sm:self-auto shrink-0"
              >
                {editingSection === "competencies"
                  ? "Cerrar"
                  : "Editar / Añadir"}
              </button>
            </div>

            {editingSection !== "competencies" ? (
              <div className="space-y-3">
                {/* Píldoras de Dotación Corporativa (ocultas en perfiles administrativos) */}
                {!isAdministrative && (
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                      Tallas de Dotación Corporativa
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <span className="bg-[#EAF3FA] text-slate-800 rounded-full px-3.5 py-1 text-xs font-medium inline-flex items-center gap-1.5 border border-[#D5E6F5]">
                        <Shirt className="w-3.5 h-3.5 text-[#005DA4] shrink-0" strokeWidth={1.75} />
                        <span>Camisa:</span>
                        <strong className="text-[#0B3B70]">
                          Talla {shirtSize}
                        </strong>
                      </span>
                      <span className="bg-[#EAF3FA] text-slate-800 rounded-full px-3.5 py-1 text-xs font-medium inline-flex items-center gap-1.5 border border-[#D5E6F5]">
                        <Ruler className="w-3.5 h-3.5 text-[#005DA4] shrink-0" strokeWidth={1.75} />
                        <span>Pantalón:</span>
                        <strong className="text-[#0B3B70]">
                          Talla {pantsSize}
                        </strong>
                      </span>
                      <span className="bg-[#EAF3FA] text-slate-800 rounded-full px-3.5 py-1 text-xs font-medium inline-flex items-center gap-1.5 border border-[#D5E6F5]">
                        <Footprints className="w-3.5 h-3.5 text-[#005DA4] shrink-0" strokeWidth={1.75} />
                        <span>Calzado / Botas:</span>
                        <strong className="text-[#0B3B70]">
                          Talla {shoesSize}
                        </strong>
                      </span>
                      {!isExemptFromMilitaryBooklet && (
                        <span className="bg-[#EAF3FA] text-slate-800 rounded-full px-3.5 py-1 text-xs font-medium inline-flex items-center gap-1.5 border border-[#D5E6F5]">
                          <HardHat className="w-3.5 h-3.5 text-[#005DA4] shrink-0" strokeWidth={1.75} />
                          <span>Libreta Militar:</span>
                          <strong className="text-[#0B3B70]">
                            {bookletType}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Píldoras de Competencias */}
                <div className="space-y-1.5 pt-1">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                    Competencias y Habilidades
                  </span>
                  {selectedSkills.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {selectedSkills.map((sk) => (
                        <span
                          key={sk}
                          className="bg-[#F2F5F8] text-slate-700 rounded-full px-3.5 py-1 text-xs font-medium border border-slate-200"
                        >
                          {sk}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Aún no has seleccionado competencias. Haz clic en &quot;Editar / Añadir&quot; para elegir las más acordes a tu perfil.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              /* MODO EDICIÓN SECCIÓN D */
              <div className="space-y-4 bg-[#F2F5F8]/70 p-5 rounded-2xl border border-slate-200">
                <span className="text-xs font-bold text-[#0B3B70] uppercase tracking-wider block">
                  {isAdministrative
                    ? "Configurar Competencias Administrativas"
                    : "Configurar Tallas y Competencias"}
                </span>

                {!isAdministrative && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Camisa
                      </label>
                      <select
                        value={shirtSize}
                        onChange={(e) => setShirtSize(e.target.value)}
                        className="w-full h-11 bg-white border border-slate-300 rounded-md px-2 text-xs font-bold text-slate-900 focus:outline-none"
                      >
                        {["S", "M", "L", "XL", "XXL"].map((s) => (
                          <option key={s} value={s}>
                            Talla {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Pantalón
                      </label>
                      <select
                        value={pantsSize}
                        onChange={(e) => setPantsSize(e.target.value)}
                        className="w-full h-11 bg-white border border-slate-300 rounded-md px-2 text-xs font-bold text-slate-900 focus:outline-none"
                      >
                        {["28", "30", "32", "34", "36", "38"].map((s) => (
                          <option key={s} value={s}>
                            Talla {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Calzado
                      </label>
                      <select
                        value={shoesSize}
                        onChange={(e) => setShoesSize(e.target.value)}
                        className="w-full h-11 bg-white border border-slate-300 rounded-md px-2 text-xs font-bold text-slate-900 focus:outline-none"
                      >
                        {["37", "38", "39", "40", "41", "42", "43", "44"].map(
                          (s) => (
                            <option key={s} value={s}>
                              Talla {s}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                    {!isExemptFromMilitaryBooklet && (
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Libreta Militar
                        </label>
                        <select
                          value={bookletType}
                          onChange={(e) => setBookletType(e.target.value)}
                          className="w-full h-11 bg-white border border-slate-300 rounded-md px-2 text-xs font-bold text-slate-900 focus:outline-none"
                        >
                          <option value="Primera Clase">Primera Clase</option>
                          <option value="Segunda Clase">Segunda Clase</option>
                          <option value="No aplica">No aplica</option>
                        </select>
                      </div>
                    )}
                  </div>
                )}

                <div className="pt-2">
                  <label className="block font-semibold text-slate-700 mb-2 text-xs">
                    {isAdministrative
                      ? "Selecciona tus competencias administrativas y de gestión:"
                      : "Selecciona tus competencias operativas:"}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {(isAdministrative ? ADMIN_SKILLS : DEFAULT_SKILLS).map((sk) => {
                      const isChecked = selectedSkills.includes(sk);
                      return (
                        <button
                          key={sk}
                          type="button"
                          onClick={() => {
                            if (isChecked) {
                              setSelectedSkills(
                                selectedSkills.filter((s) => s !== sk)
                              );
                            } else {
                              setSelectedSkills([...selectedSkills, sk]);
                            }
                          }}
                          className={`p-2.5 rounded-xl text-left border flex items-center gap-2 transition-all cursor-pointer ${
                            isChecked
                              ? "bg-[#0B3B70] text-white border-[#0B3B70]"
                              : "bg-white text-slate-700 border-slate-200 hover:border-slate-300"
                          }`}
                        >
                          <div
                            className={`w-4 h-4 rounded-md flex items-center justify-center border text-[10px] shrink-0 ${
                              isChecked
                                ? "bg-white text-[#0B3B70] border-white"
                                : "border-slate-300"
                            }`}
                          >
                            {isChecked && <Check className="w-3 h-3" strokeWidth={1.75} />}
                          </div>
                          <span className="truncate">{sk}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingSection(null)}
                    className="px-4 py-1.5 rounded-full text-xs font-semibold text-slate-600 hover:bg-slate-200"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveCompetencies}
                    disabled={isSaving}
                    className="px-5 py-1.5 rounded-full bg-[#0B3B70] text-white text-xs font-semibold hover:bg-[#082B54] shadow-sm"
                  >
                    Guardar
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* --------------------------------------------------------------------- */}
          {/* SECCIÓN E: VEHÍCULO PROPIO, LICENCIA, MOVILIDAD E IDENTIFICACIÓN (✏️) */}
          {/* --------------------------------------------------------------------- */}
          <div className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 tracking-tight">
                Vehículo propio, movilidad e identificación
              </h3>
              <button
                type="button"
                onClick={() =>
                  setEditingSection(
                    editingSection === "mobility" ? null : "mobility"
                  )
                }
                className="p-2 rounded-full text-[#005DA4] hover:bg-[#EAF3FA] transition-colors cursor-pointer"
                title="Editar vehículo propio e identificación"
              >
                <Pencil className="w-4 h-4" />
              </button>
            </div>

            {editingSection !== "mobility" ? (
              <ul className="space-y-2 text-xs sm:text-sm text-slate-700">
                <li className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#005DA4] shrink-0" />
                  <span>
                    <strong>Cédula de Ciudadanía:</strong>{" "}
                    <span className={isValidNationalId(nationalId) ? "font-mono tabular-nums text-slate-900" : "text-slate-500"}>
                      {isValidNationalId(nationalId)
                        ? nationalId
                        : "Sin registrar"}
                    </span>
                  </span>
                </li>
                {!isExemptFromMilitaryBooklet && (
                  <li className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#005DA4] shrink-0" />
                    <span>
                      <strong>Situación Libreta Militar:</strong>{" "}
                      {hasMilitaryBooklet ? "Sí posee libreta militar" : "No registrada"}
                    </span>
                  </li>
                )}
                <li className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#005DA4] shrink-0" />
                  <span>
                    <strong>Vehículo propio:</strong>{" "}
                    {hasOwnVehicle
                      ? `${vehicleType}${
                          driverLicenseClass
                            ? ` • Licencia de conducción: ${driverLicenseClass}`
                            : ""
                        }`
                      : "Sin vehículo propio / Transporte público"}
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#005DA4] shrink-0" />
                  <span>
                    <strong>
                      {isAdministrative
                        ? "Disponibilidad de horario:"
                        : "Disponibilidad de turno y relevos:"}
                    </strong>{" "}
                    {shiftAvailability}
                  </span>
                </li>
              </ul>
            ) : (
              /* MODO EDICIÓN SECCIÓN E */
              <div className="space-y-4 bg-[#F2F5F8]/70 p-5 rounded-2xl border border-slate-200">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Cédula de Ciudadanía
                    </label>
                    <input
                      type="text"
                      value={nationalId}
                      onChange={(e) => setNationalId(e.target.value)}
                      placeholder="Número de cédula de ciudadanía"
                      className="w-full h-11 bg-white border border-slate-300 rounded-md px-3 text-xs font-mono font-bold text-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      {isAdministrative
                        ? "Disponibilidad de Horario"
                        : "Disponibilidad de Turno"}
                    </label>
                    <select
                      value={shiftAvailability}
                      onChange={(e) => setShiftAvailability(e.target.value)}
                      className="w-full h-11 bg-white border border-slate-300 rounded-md px-2.5 text-xs font-medium text-slate-900 focus:outline-none"
                    >
                      {isAdministrative ? (
                        <>
                          <option value="Horario de oficina (Lunes a Viernes)">
                            Horario de oficina (Lunes a Viernes)
                          </option>
                          <option value="Lunes a Sábado">
                            Lunes a Sábado
                          </option>
                          <option value="Presencial / Híbrido">
                            Presencial / Híbrido
                          </option>
                          <option value="Disponibilidad inmediata total">
                            Disponibilidad inmediata total
                          </option>
                        </>
                      ) : (
                        <>
                          <option value="Turnos rotativos 2x2x2 y relevos">
                            Turnos rotativos 2x2x2 y relevos
                          </option>
                          <option value="Turnos 4x4x2 rotativo">
                            Turnos 4x4x2 rotativo
                          </option>
                          <option value="Exclusivo turno nocturno">
                            Exclusivo turno nocturno
                          </option>
                          <option value="Exclusivo turno diurno">
                            Exclusivo turno diurno
                          </option>
                          <option value="Disponibilidad inmediata total">
                            Disponibilidad inmediata total
                          </option>
                        </>
                      )}
                    </select>
                  </div>
                </div>

                {/* Switch Vehículo propio y Libreta Militar condicional */}
                <div className="flex flex-wrap items-center gap-6 pt-1 text-xs">
                  {!isExemptFromMilitaryBooklet && (
                    <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hasMilitaryBooklet}
                        onChange={(e) =>
                          setHasMilitaryBooklet(e.target.checked)
                        }
                      />
                      <span>¿Cuenta con Libreta Militar?</span>
                    </label>
                  )}

                  <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasOwnVehicle}
                      onChange={(e) => setHasOwnVehicle(e.target.checked)}
                    />
                    <Car className="w-3.5 h-3.5 text-[#005DA4]" />
                    <span>Vehículo propio</span>
                  </label>
                </div>

                {hasOwnVehicle && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-200">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Tipo de vehículo propio
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {VEHICLE_TYPE_OPTIONS.map((vType) => (
                          <button
                            key={vType}
                            type="button"
                            onClick={() => setVehicleType(vType)}
                            className={`py-2 px-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                              vehicleType === vType
                                ? "bg-[#0B3B70] text-white border-[#0B3B70]"
                                : "bg-white text-slate-700 border-slate-300"
                            }`}
                          >
                            {vType}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Clase de licencia de conducción
                      </label>
                      <input
                        type="text"
                        value={driverLicenseClass}
                        onChange={(e) => setDriverLicenseClass(e.target.value)}
                        placeholder="Ej: A2, B1, C1..."
                        className="w-full h-9 bg-white border border-slate-300 rounded-xl px-3 text-xs font-bold text-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditingSection(null)}
                    className="px-4 py-1.5 rounded-full text-xs font-semibold text-slate-600 hover:bg-slate-200"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveMobility}
                    disabled={isSaving}
                    className="px-5 py-1.5 rounded-full bg-[#0B3B70] text-white text-xs font-semibold hover:bg-[#082B54] shadow-sm"
                  >
                    Guardar
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* --------------------------------------------------------------------- */}
          {/* SECCIÓN F: DOCUMENTOS ADJUNTOS (INCLUYE DIPLOMAS MÚLTIPLES)          */}
          {/* --------------------------------------------------------------------- */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 tracking-tight">
                  Documentos adjuntos ({isExemptFromMilitaryBooklet ? "3" : "4"} soportes)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Enlaces directos y actualización sincronizada de Hoja de Vida, Cédula
                  {!isExemptFromMilitaryBooklet ? ", Libreta Militar" : ""} y múltiples Diplomas o Certificados.
                </p>
              </div>
              <Link
                href="/guarda/documentos"
                className="text-xs font-bold text-[#005DA4] hover:underline shrink-0 inline-flex items-center gap-1"
              >
                <span>Ir al asistente de Soportes</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              </Link>
            </div>

            <div className="space-y-3 pt-1">
              {/* DOCUMENTO 1: HOJA DE VIDA */}
              <div className="p-4 rounded-2xl border border-slate-200 bg-[#F2F5F8] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#005DA4] shrink-0" />
                  <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#0B3B70] shrink-0 shadow-sm">
                    <FileText className="w-4 h-4 text-[#005DA4]" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">
                      Hoja de Vida
                    </h4>
                    <span className="text-[11px] font-medium block">
                      {resumeUrl ? (
                        <span className="text-emerald-700 font-semibold flex items-center gap-1">
                          <Check className="w-3 h-3 text-emerald-600" /> Archivo
                          cargado y activo
                        </span>
                      ) : (
                        <span className="text-amber-700 font-semibold">
                          Pendiente por adjuntar
                        </span>
                      )}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                  {resumeUrl && (
                    <button
                      type="button"
                      onClick={() => openSecureDocument(resumeUrl)}
                      className="rounded-full bg-white text-slate-700 hover:text-[#0B3B70] border border-slate-300 text-xs px-3.5 py-1.5 font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Ver</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => resumeInputRef.current?.click()}
                    disabled={uploadingDoc === "resume"}
                    className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs px-4 py-1.5 font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploadingDoc === "resume"
                        ? "Subiendo..."
                        : resumeUrl
                        ? "Reemplazar"
                        : "Subir Hoja de Vida"}
                    </span>
                  </button>
                  <input
                    type="file"
                    ref={resumeInputRef}
                    accept=".pdf,.doc,.docx"
                    onChange={handleUploadResume}
                    className="hidden"
                  />
                </div>
              </div>

              {/* DOCUMENTO 2: CÉDULA */}
              <div className="p-4 rounded-2xl border border-slate-200 bg-[#F2F5F8] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#005DA4] shrink-0" />
                  <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#0B3B70] shrink-0 shadow-sm">
                    <CreditCard className="w-4 h-4 text-[#005DA4]" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">
                      Cédula de Ciudadanía
                    </h4>
                    <span className="text-[11px] font-medium block">
                      {idCardUrl ? (
                        <span className="text-emerald-700 font-semibold flex items-center gap-1">
                          <Check className="w-3 h-3 text-emerald-600" />{" "}
                          Documento cargado
                        </span>
                      ) : (
                        <span className="text-amber-700 font-semibold">
                          Pendiente por adjuntar
                        </span>
                      )}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                  {idCardUrl && (
                    <button
                      type="button"
                      onClick={() => openSecureDocument(idCardUrl)}
                      className="rounded-full bg-white text-slate-700 hover:text-[#0B3B70] border border-slate-300 text-xs px-3.5 py-1.5 font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Ver</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => idCardInputRef.current?.click()}
                    disabled={uploadingDoc === "idCard"}
                    className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs px-4 py-1.5 font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploadingDoc === "idCard"
                        ? "Subiendo..."
                        : idCardUrl
                        ? "Reemplazar"
                        : "Subir Cédula"}
                    </span>
                  </button>
                  <input
                    type="file"
                    ref={idCardInputRef}
                    accept=".pdf,image/*"
                    onChange={handleUploadIdCard}
                    className="hidden"
                  />
                </div>
              </div>

              {/* DOCUMENTO 3: LIBRETA MILITAR */}
              {!isExemptFromMilitaryBooklet && (
                <div className="p-4 rounded-2xl border border-slate-200 bg-[#F2F5F8] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#005DA4] shrink-0" />
                    <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#0B3B70] shrink-0 shadow-sm">
                      <Shield className="w-4 h-4 text-[#005DA4]" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">
                        Libreta Militar
                      </h4>
                      <span className="text-[11px] font-medium block">
                        {libretaUrl ? (
                          <span className="text-emerald-700 font-semibold flex items-center gap-1">
                            <Check className="w-3 h-3 text-emerald-600" />{" "}
                            Libreta cargada
                          </span>
                        ) : (
                          <span className="text-amber-700 font-semibold">
                            Pendiente por adjuntar
                          </span>
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                    {libretaUrl && (
                      <button
                        type="button"
                        onClick={() => openSecureDocument(libretaUrl)}
                        className="rounded-full bg-white text-slate-700 hover:text-[#0B3B70] border border-slate-300 text-xs px-3.5 py-1.5 font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Ver</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => libretaInputRef.current?.click()}
                      disabled={uploadingDoc === "libreta"}
                      className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs px-4 py-1.5 font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingDoc === "libreta"
                          ? "Subiendo..."
                          : libretaUrl
                          ? "Reemplazar"
                          : "Subir Libreta"}
                      </span>
                    </button>
                    <input
                      type="file"
                      ref={libretaInputRef}
                      accept=".pdf,image/*"
                      onChange={handleUploadLibreta}
                      className="hidden"
                    />
                  </div>
                </div>
              )}

              {/* DOCUMENTO 4: DIPLOMAS, CERTIFICADOS O CURSOS (LISTA COMPLETA document_diplomas_list) */}
              <div className="p-4 rounded-2xl border border-slate-200 bg-[#F2F5F8] space-y-3">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#005DA4] shrink-0" />
                    <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#0B3B70] shrink-0 shadow-sm">
                      <FileCheck className="w-4 h-4 text-emerald-600" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">
                        Diplomas y Certificados de Cursos ({diplomasList.length})
                      </h4>
                      <span className="text-[11px] font-medium block">
                        {diplomasList.length > 0 ? (
                          <span className="text-emerald-700 font-semibold flex items-center gap-1">
                            <Check className="w-3 h-3 text-emerald-600" />{" "}
                            {diplomasList.length} archivo(s) disponible(s)
                          </span>
                        ) : (
                          <span className="text-amber-700 font-semibold">
                            Pendiente por adjuntar
                          </span>
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => diplomaInputRef.current?.click()}
                      disabled={uploadingDoc === "diploma"}
                      className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white text-xs px-4 py-1.5 font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
                    >
                      <Plus className="w-4 h-4 text-[#FFE066]" strokeWidth={1.75} />
                      <span>
                        {uploadingDoc === "diploma"
                          ? "Subiendo..."
                          : "Adjuntar diploma"}
                      </span>
                    </button>
                    <input
                      type="file"
                      ref={diplomaInputRef}
                      accept=".pdf,.jpg,.jpeg,.png"
                      multiple
                      onChange={handleUploadDiploma}
                      className="hidden"
                    />
                  </div>
                </div>

                {/* Lista de diplomas registrados */}
                {diplomasList.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-200/80">
                    {diplomasList.map((item, idx) => (
                      <div
                        key={item.id || `${item.url}-${idx}`}
                        className="p-3 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-3 shadow-sm"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                          <div className="min-w-0">
                            <span className="text-xs font-semibold text-slate-800 block truncate">
                              {item.name || `Diploma ${idx + 1}`}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {formatReadableDate(item.uploaded_at)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openSecureDocument(item.url)}
                            className="rounded-full bg-slate-50 hover:bg-[#EAF3FA] text-[#005DA4] border border-slate-200 text-[11px] px-2.5 py-1 font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Ver</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveDiplomaInProfile(idx)}
                            className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                            title="Quitar diploma"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* COLUMNA DERECHA LATERAL (lg:col-span-4) - ESTADO Y DESTACADO CORPORATIVO  */}
        {/* ========================================================================= */}
        <div className="lg:col-span-4 space-y-6 lg:sticky lg:top-24">
          {/* TARJETA 1: ESTADO DE HOJA DE VIDA Y CONFIGURACIÓN */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-sm space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 tracking-tight">
                Estado de tu Hoja de Vida
              </h3>
              <span className="bg-[#FFD15C] text-slate-900 font-bold px-2 py-0.5 rounded-md text-[10px] uppercase tracking-wider">
                Sincronizado
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span className="font-semibold">Nivel de completitud:</span>
                <span className="font-bold text-slate-900 font-mono text-sm">
                  {totalPercentage}%
                </span>
              </div>

              <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden border border-slate-200">
                <div
                  className={`h-full transition-all duration-500 rounded-full ${
                    totalPercentage === 100
                      ? "bg-emerald-500"
                      : totalPercentage >= 70
                      ? "bg-[#0B3B70]"
                      : "bg-amber-500"
                  }`}
                  style={{ width: `${Math.max(totalPercentage, 5)}%` }}
                />
              </div>

              <div className="pt-2 space-y-1.5 text-[11px]">
                {checklist.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between text-slate-600"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      {item.done ? (
                        <Check
                          className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                          strokeWidth={2.5}
                        />
                      ) : (
                        <span className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0" />
                      )}
                      <span
                        className={
                          item.done
                            ? "text-slate-800 font-medium"
                            : "text-slate-400"
                        }
                      >
                        {item.label}
                      </span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      +{item.weight}%
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <Link
              href="/guarda/documentos"
              className="rounded-full bg-[#0B3B70] hover:bg-[#082B54] text-white w-full py-3 text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
            >
              <Shield className="w-4 h-4 text-[#FFE066]" />
              <span>Configuración de HV & Soportes</span>
            </Link>
          </div>

          {/* TARJETA 2: DESTACADO TURQUESA/AZUL ESTILO COMPUTRABAJO */}
          <div className="rounded-3xl bg-gradient-to-br from-[#0B3B70] to-[#005DA4] text-white p-6 shadow-md border border-[#082B54] space-y-4">
            <div className="flex items-center gap-2.5">
              <Award className="w-5 h-5 text-[#FFE066]" strokeWidth={1.75} />
              <h4 className="text-sm font-bold tracking-tight text-white">
                Prioridad de Selección B2B
              </h4>
            </div>

            <p className="text-xs text-blue-100 leading-relaxed">
              Las empresas de seguridad privada autorizadas en Colombia filtran
              automáticamente candidatos con{" "}
              <strong className="text-white">Hoja de Vida al 100%</strong>,
              {isAdministrative
                ? " especialidad administrativa definida, formación y hoja de vida actualizada."
                : " especialidades definidas, cursos vigentes y soportes validados."}
            </p>

            <div className="p-3 rounded-2xl bg-white/10 backdrop-blur-sm border border-white/15 space-y-1">
              <span className="text-[10px] uppercase font-bold tracking-wider text-blue-200 block">
                {isAdministrative
                  ? "Talento Corporativo del Sector"
                  : "Cumplimiento Decreto 356"}
              </span>
              <p className="text-[11px] text-white/90">
                Tu perfil queda habilitado para postulación en 1 clic y citación
                inmediata a entrevista presencial.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
