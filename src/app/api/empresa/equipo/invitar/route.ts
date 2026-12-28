import { NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

type MemberRole = "admin" | "recruiter";

interface InviteRequestBody {
  full_name?: unknown;
  email?: unknown;
  phone?: unknown;
  role?: unknown;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function resolveSafeOrigin(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  const headerOrigin = request.headers.get("origin")?.trim();
  if (headerOrigin && /^https?:\/\//i.test(headerOrigin)) {
    return headerOrigin.replace(/\/+$/, "");
  }
  return new URL(request.url).origin.replace(/\/+$/, "");
}

export async function POST(request: Request) {
  try {
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
      "https://lihghugfobzvglyrnxpp.supabase.co";

    if (!serviceRoleKey) {
      return NextResponse.json(
        {
          error:
            "Configuración incompleta en el servidor: falta la variable de entorno SUPABASE_SERVICE_ROLE_KEY para enviar invitaciones.",
        },
        { status: 503 }
      );
    }

    const supabase = createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Sesión no válida o expirada. Inicia sesión nuevamente." },
        { status: 401 }
      );
    }

    // Verificar contexto empresarial y privilegios de administrador en BD
    const { data: ctxRaw, error: ctxError } = await supabase.rpc(
      "get_my_company_context"
    );

    if (ctxError) {
      console.error("Error obteniendo contexto empresarial:", ctxError);
      return NextResponse.json(
        {
          error:
            "No fue posible verificar los permisos de tu empresa. Verifica que la migración de Mi Equipo haya sido aplicada.",
        },
        { status: 500 }
      );
    }

    const ctx = ctxRaw as {
      company_id?: string;
      member_role?: string;
      status?: string;
    } | null;

    if (!ctx?.company_id || ctx.status === "disabled") {
      return NextResponse.json(
        {
          error:
            "Tu cuenta no cuenta con una empresa activa autorizada para invitar miembros.",
        },
        { status: 403 }
      );
    }

    const { data: isAdmin, error: adminCheckError } = await supabase.rpc(
      "is_company_member",
      {
        p_company_id: ctx.company_id,
        p_require_admin: true,
      }
    );

    if (adminCheckError || isAdmin !== true) {
      return NextResponse.json(
        {
          error:
            "Acceso denegado: solo los administradores activos de la empresa pueden invitar miembros.",
        },
        { status: 403 }
      );
    }

    let body: InviteRequestBody;
    try {
      body = (await request.json()) as InviteRequestBody;
    } catch {
      return NextResponse.json(
        { error: "El cuerpo de la solicitud debe ser JSON válido." },
        { status: 400 }
      );
    }

    const cleanFullName =
      typeof body.full_name === "string" ? body.full_name.trim() : "";
    const cleanEmail =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const cleanPhone =
      typeof body.phone === "string" && body.phone.trim().length > 0
        ? body.phone.trim()
        : null;
    const rawRole = typeof body.role === "string" ? body.role.trim() : "";

    if (cleanFullName.length < 2) {
      return NextResponse.json(
        { error: "Ingresa el nombre completo del miembro (mínimo 2 caracteres)." },
        { status: 400 }
      );
    }

    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      return NextResponse.json(
        { error: "Ingresa un correo electrónico corporativo válido." },
        { status: 400 }
      );
    }

    if (rawRole !== "admin" && rawRole !== "recruiter") {
      return NextResponse.json(
        {
          error:
            "Rol inválido. Solo se permiten los roles 'admin' (Administrador) o 'recruiter' (Reclutador).",
        },
        { status: 400 }
      );
    }

    const memberRole: MemberRole = rawRole;

    const supabaseAdmin = createSupabaseAdmin(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    // 1. Verificar si el correo ya existe en el equipo de esta empresa
    const { data: existingInTeam, error: teamLookupError } = await supabaseAdmin
      .from("company_members")
      .select("id, company_id, status")
      .ilike("email", cleanEmail)
      .maybeSingle();

    if (teamLookupError) {
      console.error("Error consultando company_members:", teamLookupError);
      return NextResponse.json(
        { error: "Error al validar disponibilidad del correo en el equipo." },
        { status: 500 }
      );
    }

    if (existingInTeam) {
      if (existingInTeam.company_id === ctx.company_id) {
        return NextResponse.json(
          {
            error:
              "Este correo electrónico ya forma parte del equipo de tu empresa.",
          },
          { status: 409 }
        );
      }
      return NextResponse.json(
        {
          error:
            "Este correo electrónico ya pertenece al equipo de otra empresa registrada en FuerzaVerificada.",
        },
        { status: 409 }
      );
    }

    // 2. Verificar si el correo ya está registrado en public.profiles
    const { data: existingProfile, error: profileLookupError } =
      await supabaseAdmin
        .from("profiles")
        .select("id, role")
        .ilike("email", cleanEmail)
        .maybeSingle();

    if (profileLookupError) {
      console.error("Error consultando profiles:", profileLookupError);
      return NextResponse.json(
        { error: "Error al validar si el correo ya existe en la plataforma." },
        { status: 500 }
      );
    }

    if (existingProfile) {
      return NextResponse.json(
        {
          error:
            "Este correo electrónico ya está registrado en otra cuenta de FuerzaVerificada. Utiliza un correo electrónico diferente.",
        },
        { status: 409 }
      );
    }

    // 3. Enviar invitación oficial mediante Supabase Auth Admin API
    const redirectTo = `${resolveSafeOrigin(request)}/auth/callback?next=/actualizar-password`;

    const { data: inviteData, error: inviteError } =
      await supabaseAdmin.auth.admin.inviteUserByEmail(cleanEmail, {
        data: {
          full_name: cleanFullName,
          role: "company",
          phone_whatsapp: cleanPhone || "",
          invited_company_id: ctx.company_id,
          member_role: memberRole,
        },
        redirectTo,
      });

    if (inviteError || !inviteData?.user?.id) {
      const errMsg = inviteError?.message || "";
      console.error("Error en inviteUserByEmail:", inviteError);

      if (/already\s+been\s+registered|already\s+exists|duplicate/i.test(errMsg)) {
        return NextResponse.json(
          {
            error:
              "Este correo electrónico ya está registrado en otra cuenta de FuerzaVerificada. Utiliza un correo diferente.",
          },
          { status: 409 }
        );
      }

      return NextResponse.json(
        {
          error:
            errMsg ||
            "No fue posible enviar la invitación por correo electrónico. Intenta nuevamente.",
        },
        { status: 500 }
      );
    }

    const invitedUserId = inviteData.user.id;
    const nowIso = new Date().toISOString();

    // 4. Garantizar fila en public.profiles con rol canónico 'company'
    const { error: upsertProfileError } = await supabaseAdmin
      .from("profiles")
      .upsert(
        {
          id: invitedUserId,
          role: "company",
          full_name: cleanFullName,
          email: cleanEmail,
          phone_whatsapp: cleanPhone || "",
          updated_at: nowIso,
        },
        { onConflict: "id" }
      );

    if (upsertProfileError) {
      console.error(
        "Error haciendo upsert en public.profiles:",
        upsertProfileError
      );
      return NextResponse.json(
        {
          error: `Se envió la invitación, pero falló crear el perfil del usuario: ${upsertProfileError.message}`,
        },
        { status: 500 }
      );
    }

    // 5. Registrar en public.company_members con estado inicial 'pending'
    const { data: createdMember, error: insertMemberError } =
      await supabaseAdmin
        .from("company_members")
        .insert({
          company_id: ctx.company_id,
          user_id: invitedUserId,
          email: cleanEmail,
          full_name: cleanFullName,
          phone: cleanPhone,
          role: memberRole,
          is_owner: false,
          status: "pending",
          invited_by: user.id,
          updated_at: nowIso,
        })
        .select("*")
        .single();

    if (insertMemberError || !createdMember) {
      console.error(
        "Error insertando en public.company_members:",
        insertMemberError
      );
      return NextResponse.json(
        {
          error: `No fue posible registrar al miembro en el equipo: ${
            insertMemberError?.message || "Error interno"
          }`,
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        member: createdMember,
        message:
          "Invitación enviada correctamente. El miembro recibirá un correo para crear su contraseña y activar su acceso.",
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    console.error("Error inesperado en POST /api/empresa/equipo/invitar:", err);
    const msg =
      err instanceof Error && err.message
        ? err.message
        : "Error interno al procesar la invitación del miembro.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
