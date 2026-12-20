import type { Json } from "@/types/database";

export interface UniformSizesData {
  shirt?: string;
  pants?: string;
  shoes?: string;
  booklet?: string;
}

export interface WorkExperienceJsonEntry {
  id?: string;
  company: string;
  role?: string;
  startDate?: string;
  endDate?: string | null;
  currentlyWorking?: boolean;
  current?: boolean;
  functions?: string;
  description?: string;
}

export interface NormalizedWorkExperienceJson {
  experiences: WorkExperienceJsonEntry[];
  uniform_sizes?: UniformSizesData;
  skills?: string[];
  shift_availability?: string;
  [key: string]: unknown;
}

export interface WorkExperienceJsonPatch {
  experiences?: WorkExperienceJsonEntry[];
  uniform_sizes?: UniformSizesData;
  skills?: string[];
  shift_availability?: string;
  [key: string]: unknown;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeExperienceEntry(
  item: unknown,
  index: number
): WorkExperienceJsonEntry | null {
  if (!isPlainRecord(item)) return null;

  const company =
    typeof item.company === "string" ? item.company : String(item.company ?? "");
  const startDate =
    typeof item.startDate === "string"
      ? item.startDate
      : typeof item.start_date === "string"
      ? item.start_date
      : "";
  const endDateRaw =
    item.endDate !== undefined ? item.endDate : item.end_date ?? null;
  const endDate =
    typeof endDateRaw === "string" && endDateRaw.trim().length > 0
      ? endDateRaw
      : null;
  const currentlyWorking = Boolean(
    item.currentlyWorking ?? item.current ?? false
  );
  const functionsText =
    typeof item.functions === "string"
      ? item.functions
      : typeof item.description === "string"
      ? item.description
      : typeof item.role === "string"
      ? item.role
      : "";
  const roleText =
    typeof item.role === "string" && item.role.trim().length > 0
      ? item.role
      : functionsText;

  return {
    ...item,
    id:
      typeof item.id === "string" && item.id.trim().length > 0
        ? item.id
        : `exp-${index}`,
    company,
    role: roleText,
    startDate,
    endDate: currentlyWorking ? null : endDate,
    currentlyWorking,
    current: currentlyWorking,
    functions: functionsText,
    description:
      typeof item.description === "string" && item.description.trim().length > 0
        ? item.description
        : functionsText,
  };
}

function normalizeExperiencesArray(rawList: unknown[]): WorkExperienceJsonEntry[] {
  const result: WorkExperienceJsonEntry[] = [];
  rawList.forEach((item, index) => {
    const normalized = normalizeExperienceEntry(item, index);
    if (normalized) {
      result.push(normalized);
    }
  });
  return result;
}

/**
 * Lee y normaliza `candidate_profiles.work_experience_json` desde cualquier formato
 * histórico (null, string JSON, array plano legacy o estructurado como objeto),
 * devolviendo siempre un objeto con `experiences` como array y preservando
 * `uniform_sizes`, `skills`, `shift_availability` y cualquier otra clave existente.
 */
export function parseWorkExperienceJson(
  raw: unknown
): NormalizedWorkExperienceJson {
  if (raw === null || raw === undefined) {
    return { experiences: [] };
  }

  let parsed: unknown = raw;

  if (typeof parsed === "string") {
    const trimmed = parsed.trim();
    if (!trimmed) {
      return { experiences: [] };
    }
    try {
      parsed = JSON.parse(trimmed);
      // Manejar caso extremo de JSON doblemente serializado
      if (typeof parsed === "string") {
        parsed = JSON.parse(parsed);
      }
    } catch {
      return { experiences: [] };
    }
  }

  // Formato legacy: array plano de experiencias [...]
  if (Array.isArray(parsed)) {
    return {
      experiences: normalizeExperiencesArray(parsed),
    };
  }

  // Formato estructurado: objeto { uniform_sizes, skills, shift_availability, experiences, ... }
  if (isPlainRecord(parsed)) {
    const {
      experiences: rawExperiences,
      uniform_sizes: rawUniformSizes,
      skills: rawSkills,
      shift_availability: rawShiftAvailability,
      ...restKeys
    } = parsed;

    const normalized: NormalizedWorkExperienceJson = {
      ...restKeys,
      experiences: Array.isArray(rawExperiences)
        ? normalizeExperiencesArray(rawExperiences)
        : [],
    };

    if (isPlainRecord(rawUniformSizes)) {
      normalized.uniform_sizes = { ...rawUniformSizes };
    }

    if (Array.isArray(rawSkills)) {
      normalized.skills = rawSkills.filter(
        (s): s is string => typeof s === "string" && s.trim().length > 0
      );
    }

    if (typeof rawShiftAvailability === "string") {
      normalized.shift_availability = rawShiftAvailability;
    }

    return normalized;
  }

  return { experiences: [] };
}

/**
 * Fusiona un parche parcial sobre el valor existente de `work_experience_json`
 * sin eliminar ni corromper nunca las claves hermanas (ej. actualizar `experiences`
 * desde Documentos conserva intactos `uniform_sizes`, `skills` y `shift_availability`
 * guardados desde Perfil, y viceversa).
 */
export function mergeWorkExperienceJson(
  existingRaw: unknown,
  patch: WorkExperienceJsonPatch
): NormalizedWorkExperienceJson & Json {
  const current = parseWorkExperienceJson(existingRaw);
  const next: NormalizedWorkExperienceJson = {
    ...current,
  };

  if (patch.experiences !== undefined) {
    next.experiences = Array.isArray(patch.experiences)
      ? normalizeExperiencesArray(patch.experiences)
      : current.experiences;
  }

  if (patch.uniform_sizes !== undefined) {
    next.uniform_sizes = isPlainRecord(patch.uniform_sizes)
      ? {
          ...(current.uniform_sizes || {}),
          ...patch.uniform_sizes,
        }
      : current.uniform_sizes;
  }

  if (patch.skills !== undefined) {
    next.skills = Array.isArray(patch.skills)
      ? patch.skills.filter(
          (s): s is string => typeof s === "string" && s.trim().length > 0
        )
      : current.skills;
  }

  if (patch.shift_availability !== undefined) {
    next.shift_availability = patch.shift_availability;
  }

  // Preservar cualquier otra clave adicional proporcionada en el parche
  Object.keys(patch).forEach((key) => {
    if (
      key === "experiences" ||
      key === "uniform_sizes" ||
      key === "skills" ||
      key === "shift_availability"
    ) {
      return;
    }
    const val = patch[key];
    if (val !== undefined) {
      next[key] = val;
    }
  });

  return next as NormalizedWorkExperienceJson & Json;
}
