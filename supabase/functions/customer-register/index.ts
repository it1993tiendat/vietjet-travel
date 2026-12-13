import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set([
  "https://it1993tiendat.github.io",
  "http://localhost:8088",
  "http://127.0.0.1:8088",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
]);

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") || "";
  const allowedOrigin = ALLOWED_ORIGINS.has(origin)
    ? origin
    : "https://it1993tiendat.github.io";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function jsonResponse(req: Request, data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

function cleanSingleLine(val: unknown, maxLen: number): string {
  return String(val ?? "")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, maxLen);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: buildCorsHeaders(req) });
  }

  if (req.method !== "POST") {
    return jsonResponse(req, { error: "Phương thức không được hỗ trợ." }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(req, { error: "Hệ thống tạm thời gián đoạn." }, 500);
    }

    const body = await req.json().catch(() => null);
    if (!body) {
      return jsonResponse(req, { error: "Dữ liệu đăng ký không hợp lệ." }, 400);
    }

    const email = cleanSingleLine(body.email, 150).toLowerCase();
    const password = String(body.password ?? "");
    const fullName = cleanSingleLine(body.full_name, 100);
    const phone = cleanSingleLine(body.phone, 24).replace(/[\s.-]/g, "");
    const idNumber = cleanSingleLine(body.id_number, 24);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse(req, { error: "Địa chỉ email không hợp lệ." }, 400);
    }
    if (password.length < 8 || password.length > 72) {
      return jsonResponse(req, { error: "Mật khẩu phải từ 8 đến 72 ký tự." }, 400);
    }
    if (fullName.length < 2) {
      return jsonResponse(req, { error: "Vui lòng nhập họ và tên hợp lệ." }, 400);
    }
    if (phone && !/^(0|\+84)[0-9]{8,10}$/.test(phone)) {
      return jsonResponse(req, { error: "Số điện thoại không đúng định dạng Việt Nam." }, 400);
    }
    if (idNumber && !/^[A-Za-z0-9]{6,20}$/.test(idNumber)) {
      return jsonResponse(req, { error: "Số CCCD / Hộ chiếu phải gồm 6–20 ký tự chữ hoặc số." }, 400);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Always force app_metadata.role = "customer" server-side (anti privilege escalation)
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { role: "customer" },
      user_metadata: {
        full_name: fullName,
        phone,
        id_number: idNumber,
      },
    });

    if (error) {
      const msg = String(error.message || "").toLowerCase();
      if (msg.includes("already been registered") || msg.includes("already exists") || msg.includes("duplicate")) {
        return jsonResponse(
          req,
          { error: "Email này đã được đăng ký tài khoản. Vui lòng đăng nhập hoặc dùng email khác." },
          409
        );
      }
      return jsonResponse(req, { error: "Không thể tạo tài khoản lúc này. Vui lòng thử lại." }, 400);
    }

    return jsonResponse(
      req,
      {
        ok: true,
        user: {
          id: data.user.id,
          email: data.user.email,
          full_name: fullName,
          phone,
          role: "customer",
        },
      },
      201
    );
  } catch {
    return jsonResponse(req, { error: "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau." }, 500);
  }
});
