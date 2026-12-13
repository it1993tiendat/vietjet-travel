import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ROLES = new Set(["admin", "staff", "customer"]);

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

function mapUser(u: {
  id: string;
  email?: string;
  phone?: string;
  created_at?: string;
  last_sign_in_at?: string;
  email_confirmed_at?: string;
  banned_until?: string;
  app_metadata?: Record<string, unknown>;
  user_metadata?: Record<string, unknown>;
}) {
  const roleRaw = String(u.app_metadata?.role || "customer");
  const role = ALLOWED_ROLES.has(roleRaw) ? roleRaw : "customer";
  const isBanned = Boolean(u.banned_until && new Date(u.banned_until).getTime() > Date.now());

  return {
    id: u.id,
    email: u.email || "",
    full_name: String(u.user_metadata?.full_name || ""),
    phone: String(u.user_metadata?.phone || u.phone || ""),
    role,
    is_banned: isBanned,
    banned_until: u.banned_until || null,
    email_confirmed: Boolean(u.email_confirmed_at),
    created_at: u.created_at || null,
    last_sign_in_at: u.last_sign_in_at || null,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: "Thiếu biến môi trường Supabase trên Edge Function." }, 500);
    }

    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return jsonResponse({ error: "Thiếu JWT Authorization header." }, 401);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Verify caller live against Supabase Auth and require app_metadata.role === 'admin'
    const { data: callerData, error: callerErr } = await supabaseAdmin.auth.getUser(token);
    if (callerErr || !callerData?.user) {
      return jsonResponse({ error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." }, 401);
    }

    const caller = callerData.user;
    if (caller.app_metadata?.role !== "admin") {
      return jsonResponse(
        { error: "Chỉ tài khoản Quản trị viên (Admin) mới có quyền quản lý người dùng." },
        403
      );
    }

    // GET: List all users
    if (req.method === "GET") {
      const { data, error } = await supabaseAdmin.auth.admin.listUsers({
        page: 1,
        perPage: 200,
      });
      if (error) return jsonResponse({ error: error.message }, 400);

      const users = (data?.users || [])
        .map(mapUser)
        .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));

      return jsonResponse({ users });
    }

    // POST: Create a new user (admin / staff / customer)
    if (req.method === "POST") {
      const body = await req.json().catch(() => null);
      if (!body) return jsonResponse({ error: "Dữ liệu JSON không hợp lệ." }, 400);

      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const fullName = String(body.full_name || "").trim();
      const phone = String(body.phone || "").trim();
      const role = String(body.role || "customer").trim().toLowerCase();

      if (!email || !email.includes("@")) {
        return jsonResponse({ error: "Email không hợp lệ." }, 400);
      }
      if (password.length < 8) {
        return jsonResponse({ error: "Mật khẩu phải có tối thiểu 8 ký tự." }, 400);
      }
      if (!ALLOWED_ROLES.has(role)) {
        return jsonResponse({ error: "Vai trò không hợp lệ (chỉ chấp nhận admin, staff, customer)." }, 400);
      }

      const { data, error } = await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        app_metadata: { role },
        user_metadata: { full_name: fullName, phone },
      });

      if (error) return jsonResponse({ error: error.message }, 400);
      return jsonResponse({ user: mapUser(data.user) }, 201);
    }

    // PATCH: Update role, profile metadata, password reset, or lock/unlock status
    if (req.method === "PATCH") {
      const body = await req.json().catch(() => null);
      if (!body || !body.id) {
        return jsonResponse({ error: "Thiếu ID tài khoản cần cập nhật." }, 400);
      }

      const targetId = String(body.id);
      const isSelf = targetId === caller.id;

      const { data: existingData, error: fetchErr } =
        await supabaseAdmin.auth.admin.getUserById(targetId);
      if (fetchErr || !existingData?.user) {
        return jsonResponse({ error: "Không tìm thấy tài khoản người dùng." }, 404);
      }

      const existing = existingData.user;
      const updatePayload: Record<string, unknown> = {};

      if (body.role !== undefined) {
        const nextRole = String(body.role).trim().toLowerCase();
        if (!ALLOWED_ROLES.has(nextRole)) {
          return jsonResponse({ error: "Vai trò không hợp lệ." }, 400);
        }
        if (isSelf && nextRole !== "admin") {
          return jsonResponse({ error: "Không thể tự hạ quyền Admin của chính bạn." }, 400);
        }
        updatePayload.app_metadata = {
          ...(existing.app_metadata || {}),
          role: nextRole,
        };
      }

      if (body.full_name !== undefined || body.phone !== undefined) {
        updatePayload.user_metadata = {
          ...(existing.user_metadata || {}),
          ...(body.full_name !== undefined ? { full_name: String(body.full_name).trim() } : {}),
          ...(body.phone !== undefined ? { phone: String(body.phone).trim() } : {}),
        };
      }

      if (body.password !== undefined && String(body.password).length > 0) {
        const nextPass = String(body.password);
        if (nextPass.length < 8) {
          return jsonResponse({ error: "Mật khẩu mới phải có tối thiểu 8 ký tự." }, 400);
        }
        updatePayload.password = nextPass;
      }

      if (body.is_banned !== undefined) {
        if (isSelf && body.is_banned === true) {
          return jsonResponse({ error: "Không thể tự khóa tài khoản của chính bạn." }, 400);
        }
        updatePayload.ban_duration = body.is_banned ? "876000h" : "none";
      }

      const { data, error } = await supabaseAdmin.auth.admin.updateUserById(
        targetId,
        updatePayload
      );
      if (error) return jsonResponse({ error: error.message }, 400);
      return jsonResponse({ user: mapUser(data.user) });
    }

    // DELETE: Delete a user account
    if (req.method === "DELETE") {
      const url = new URL(req.url);
      let targetId = url.searchParams.get("id") || "";
      if (!targetId) {
        const body = await req.json().catch(() => null);
        targetId = String(body?.id || "");
      }
      if (!targetId) {
        return jsonResponse({ error: "Thiếu ID tài khoản cần xóa." }, 400);
      }
      if (targetId === caller.id) {
        return jsonResponse({ error: "Không thể tự xóa tài khoản Admin đang đăng nhập." }, 400);
      }

      const { error } = await supabaseAdmin.auth.admin.deleteUser(targetId);
      if (error) return jsonResponse({ error: error.message }, 400);
      return jsonResponse({ deleted: true, id: targetId });
    }

    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal server error";
    return jsonResponse({ error: message }, 500);
  }
});
