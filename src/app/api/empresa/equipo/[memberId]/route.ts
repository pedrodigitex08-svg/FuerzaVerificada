import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

type MemberRole = "admin" | "recruiter";
type MemberStatus = "active" | "disabled";

interface PatchMemberBody {
  role?: unknown;
  status?: unknown;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(
  request: Request,
  context: { params: { memberId: string } }
) {
  try {
    const memberId = context.params?.memberId?.trim() || "";
    if (!UUID_REGEX.test(memberId)) {
      return NextResponse.json(
        { error: "Identificador de miembro inválido." },
        { status: 400 }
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

    const { data: ctxRaw, error: ctxError } = await supabase.rpc(
      "get_my_company_context"
    );

    if (ctxError) {
      console.error("Error obteniendo contexto empresarial:", ctxError);
      return NextResponse.json(
        { error: "No fue posible verificar los permisos de tu empresa." },
        { status: 500 }
      );
    }

    const ctx = ctxRaw as {
      company_id?: string;
      status?: string;
    } | null;

    if (!ctx?.company_id || ctx.status === "disabled") {
      return NextResponse.json(
        { error: "Tu cuenta no cuenta con permisos activos en la empresa." },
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
            "Acceso denegado: solo los administradores de la empresa pueden modificar miembros.",
        },
        { status: 403 }
      );
    }

    let body: PatchMemberBody;
    try {
      body = (await request.json()) as PatchMemberBody;
    } catch {
      return NextResponse.json(
        { error: "El cuerpo de la solicitud debe ser JSON válido." },
        { status: 400 }
      );
    }

    const updates: {
      role?: MemberRole;
      status?: MemberStatus;
      updated_at: string;
    } = {
      updated_at: new Date().toISOString(),
    };

    if (body.role !== undefined) {
      if (body.role !== "admin" && body.role !== "recruiter") {
        return NextResponse.json(
          {
            error:
              "Rol inválido. Solo se permiten 'admin' (Administrador) o 'recruiter' (Reclutador).",
          },
          { status: 400 }
        );
      }
      updates.role = body.role;
    }

    if (body.status !== undefined) {
      if (body.status !== "active" && body.status !== "disabled") {
        return NextResponse.json(
          {
            error:
              "Estado inválido. Solo se permiten 'active' (Activo) o 'disabled' (Desactivado).",
          },
          { status: 400 }
        );
      }
      updates.status = body.status;
    }

    if (!updates.role && !updates.status) {
      return NextResponse.json(
        { error: "Debes indicar al menos un cambio de rol o estado." },
        { status: 400 }
      );
    }

    // Consultar miembro objetivo asegurando que pertenece a la misma empresa
    const { data: targetMember, error: lookupError } = await supabase
      .from("company_members")
      .select("id, company_id, user_id, role, is_owner, status, full_name, email")
      .eq("id", memberId)
      .eq("company_id", ctx.company_id)
      .maybeSingle();

    if (lookupError) {
      console.error("Error consultando miembro objetivo:", lookupError);
      return NextResponse.json(
        { error: "Error al consultar el miembro seleccionado." },
        { status: 500 }
      );
    }

    if (!targetMember) {
      return NextResponse.json(
        { error: "El miembro solicitado no pertenece a tu empresa." },
        { status: 404 }
      );
    }

    if (targetMember.is_owner) {
      return NextResponse.json(
        {
          error:
            "El propietario principal de la empresa está protegido y no puede cambiar de rol ni ser desactivado.",
        },
        { status: 403 }
      );
    }

    if (targetMember.user_id === user.id && updates.status === "disabled") {
      return NextResponse.json(
        {
          error: "No puedes desactivar tu propia cuenta de administrador.",
        },
        { status: 400 }
      );
    }

    if (targetMember.user_id === user.id && updates.role === "recruiter") {
      return NextResponse.json(
        {
          error:
            "No puedes degradar tu propio rol de Administrador a Reclutador.",
        },
        { status: 400 }
      );
    }

    const { data: updatedMember, error: updateError } = await supabase
      .from("company_members")
      .update(updates)
      .eq("id", memberId)
      .eq("company_id", ctx.company_id)
      .eq("is_owner", false)
      .select("*")
      .single();

    if (updateError || !updatedMember) {
      console.error("Error actualizando miembro en company_members:", updateError);
      return NextResponse.json(
        {
          error:
            updateError?.message ||
            "No fue posible actualizar los permisos del miembro.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      member: updatedMember,
    });
  } catch (err: unknown) {
    console.error("Error inesperado en PATCH /api/empresa/equipo/[memberId]:", err);
    const msg =
      err instanceof Error && err.message
        ? err.message
        : "Error interno al actualizar el miembro del equipo.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
