import {
  CandidateProfile,
  CandidateWithCourseStatusView,
  JobPost,
  CourseSemaphore,
  ProfileSegment,
} from "@/types/database";
import { inferProfileSegment } from "@/lib/utils/roleNormalizer";
import {
  calculateCandidateMatchScore,
  MatchScoreBreakdown,
} from "@/lib/utils/matchScore";
import { parseWorkExperienceJson } from "@/lib/utils/workExperienceJson";

export interface MatchResult {
  score: number; // 0 to 100
  passedStrictRequirements: boolean;
  breakdown: {
    roleMatch: boolean;
    cityMatch: boolean;
    courseValid: boolean;
    courseStatus: CourseSemaphore;
    motorcycleOk: boolean;
    militaryBookletOk: boolean;
    experienceOk: boolean;
  };
  scoreBreakdown: MatchScoreBreakdown;
  reasons: string[];
}

export interface CandidateMatchInput {
  city: string;
  department?: string | null;
  primary_role: string;
  profile_segment?: ProfileSegment | null;
  selected_roles?: string[] | null;
  years_experience: number;
  work_experiences?: Array<{
    startDate?: string | null;
    endDate?: string | null;
    start_date?: string | null;
    end_date?: string | null;
    current?: boolean | null;
    currently_working?: boolean | null;
  }> | null;
  has_military_booklet: boolean;
  has_own_motorcycle: boolean;
  has_own_vehicle?: boolean | null;
  vehicle_type?: string | null;
  motorcycle_cc?: number | null;
  has_driving_license?: boolean | null;
  driver_license_class?: string | null;
  license_category?: string | null;
  education_level?: string | null;
  has_simetric_course?: boolean | null;
  security_courses?: unknown[] | null;
  available_immediately?: boolean;
  course_semaphore?: CourseSemaphore;
}

/**
 * Motor unificado de compatibilidad entre vacante y candidato.
 * Comparte la misma función base `calculateCandidateMatchScore` usada en el ATS
 * para garantizar porcentajes 100% consistentes entre candidato y empresa.
 */
export function calculateMatchScore(
  job: JobPost,
  candidate:
    | CandidateProfile
    | CandidateWithCourseStatusView
    | CandidateMatchInput,
  courseStatusOverride?: CourseSemaphore
): MatchResult {
  const candAny = candidate as CandidateMatchInput & Record<string, unknown>;

  const courseStatus: CourseSemaphore =
    courseStatusOverride ||
    ("course_semaphore" in candidate && candidate.course_semaphore
      ? candidate.course_semaphore
      : "SIN_CURSO");

  const resolvedJobSegment: ProfileSegment =
    job.profile_segment === "administrativo" ||
    job.profile_segment === "operativo"
      ? job.profile_segment
      : inferProfileSegment(job.role_required);

  const courseNotRequired =
    job.requires_active_course === false ||
    resolvedJobSegment === "administrativo";

  const parsedWorkExperiences = parseWorkExperienceJson(
    candAny.work_experience_json
  ).experiences;
  const workExperiences =
    Array.isArray(candAny.work_experiences) &&
    candAny.work_experiences.length > 0
      ? candAny.work_experiences
      : parsedWorkExperiences.length > 0
      ? parsedWorkExperiences
      : null;

  const baseResult = calculateCandidateMatchScore(
    {
      role_required: job.role_required,
      profile_segment: resolvedJobSegment,
      city: job.city,
      department: job.department,
      min_experience_years: job.min_experience_years,
      min_education_level: job.min_education_level,
      requires_active_course: job.requires_active_course,
      requires_motorcycle: job.requires_motorcycle,
      min_motorcycle_cc: job.min_motorcycle_cc,
      requires_military_booklet: job.requires_military_booklet,
      requires_license: job.requires_license,
      license_class_required: job.license_class_required,
    },
    {
      primary_role: candidate.primary_role,
      profile_segment:
        (candAny.profile_segment as ProfileSegment | null | undefined) ?? null,
      selected_roles: Array.isArray(candAny.selected_roles)
        ? (candAny.selected_roles as string[])
        : null,
      city: candidate.city,
      department: (candAny.department as string | null | undefined) ?? null,
      years_experience: candidate.years_experience,
      work_experiences: workExperiences,
      has_simetric_course:
        typeof candAny.has_simetric_course === "boolean"
          ? candAny.has_simetric_course
          : null,
      security_courses: Array.isArray(candAny.security_courses)
        ? candAny.security_courses
        : null,
      course_semaphore: courseStatus,
      education_level:
        (candAny.education_level as string | null | undefined) ?? null,
      has_own_vehicle:
        typeof candAny.has_own_vehicle === "boolean"
          ? candAny.has_own_vehicle
          : null,
      has_own_motorcycle: candidate.has_own_motorcycle,
      motorcycle_cc: candidate.motorcycle_cc,
      vehicle_type: (candAny.vehicle_type as string | null | undefined) ?? null,
      driver_license_class:
        (candAny.driver_license_class as string | null | undefined) ?? null,
      has_driving_license:
        typeof candAny.has_driving_license === "boolean"
          ? candAny.has_driving_license
          : null,
      license_category:
        (candAny.license_category as string | null | undefined) ?? null,
      has_military_booklet: candidate.has_military_booklet,
      available_immediately: candidate.available_immediately,
    }
  );

  const reasons: string[] = [];
  let passedStrictRequirements = true;

  // 1. Perfil / Especialidad (30 pts)
  const roleMatch = baseResult.breakdown.roleMatch >= 20;
  if (baseResult.breakdown.roleMatch >= 30) {
    reasons.push("Cumple con el cargo requerido (+30%)");
  } else if (baseResult.breakdown.roleMatch > 0) {
    reasons.push(
      `Perfil afín dentro del segmento administrativo (+${baseResult.breakdown.roleMatch}%)`
    );
  } else {
    reasons.push("El cargo principal no coincide exactamente");
    if (job.is_strict_filter) passedStrictRequirements = false;
  }

  // 2. Ubicación (20 pts)
  const cityMatch = baseResult.breakdown.locationMatch >= 10;
  if (baseResult.breakdown.locationMatch >= 20) {
    reasons.push("Ubicado en la misma ciudad (+20%)");
  } else if (baseResult.breakdown.locationMatch >= 10) {
    reasons.push("Ubicado en el mismo departamento (+10%)");
  } else {
    reasons.push("Ciudad diferente a la sede de la vacante");
    if (job.is_strict_filter) passedStrictRequirements = false;
  }

  // 3. Curso SIMETRIC / Acreditación (20 pts)
  const courseValid = courseNotRequired
    ? true
    : baseResult.breakdown.simetricMatch >= 20;
  if (courseNotRequired) {
    reasons.push("No requiere curso SuperVigilancia para este cargo (+20%)");
  } else if (courseValid) {
    reasons.push("Curso de vigilancia / SIMETRIC al día (+20%)");
  } else {
    reasons.push("Curso de vigilancia vencido o no registrado");
    if (job.is_strict_filter) passedStrictRequirements = false;
  }

  // 4. Experiencia (15 pts)
  const candExp = candidate.years_experience || 0;
  const minExp = job.min_experience_years || 0;
  const experienceOk = baseResult.breakdown.experienceMatch >= 15;
  if (experienceOk) {
    reasons.push(
      `Experiencia suficiente (${candExp} años vs ${minExp} req.) (+15%)`
    );
  } else {
    reasons.push(
      `Experiencia menor a la solicitada (${candExp} vs ${minExp} años)`
    );
    if (job.is_strict_filter) passedStrictRequirements = false;
  }

  // 5. Moto / Vehículo
  let motorcycleOk = true;
  if (job.requires_motorcycle) {
    const hasMoto = Boolean(
      candidate.has_own_motorcycle || candAny.has_own_vehicle
    );
    if (!hasMoto) {
      motorcycleOk = false;
      reasons.push("Requiere moto propia y el candidato no cuenta con vehículo");
      if (job.is_strict_filter) passedStrictRequirements = false;
    } else if (
      job.min_motorcycle_cc &&
      candidate.motorcycle_cc &&
      candidate.motorcycle_cc < job.min_motorcycle_cc
    ) {
      motorcycleOk = false;
      reasons.push(
        `Cilindraje de moto insuficiente (Requiere mín. ${job.min_motorcycle_cc}cc)`
      );
      if (job.is_strict_filter) passedStrictRequirements = false;
    }
  }

  // 6. Libreta militar (no penaliza perfiles administrativos)
  let militaryBookletOk = true;
  if (job.requires_military_booklet && resolvedJobSegment !== "administrativo") {
    if (!candidate.has_military_booklet) {
      militaryBookletOk = false;
      reasons.push("Requiere libreta militar");
      if (job.is_strict_filter) passedStrictRequirements = false;
    }
  }

  return {
    score: baseResult.score,
    passedStrictRequirements,
    breakdown: {
      roleMatch,
      cityMatch,
      courseValid,
      courseStatus,
      motorcycleOk,
      militaryBookletOk,
      experienceOk,
    },
    scoreBreakdown: baseResult.breakdown,
    reasons,
  };
}
