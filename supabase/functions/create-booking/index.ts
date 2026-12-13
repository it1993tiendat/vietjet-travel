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

const SENDER_EMAIL = "it93tiendat@gmail.com";
const VALID_EMAIL_STATUSES = new Set(["sent", "simulated", "failed"]);

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") || "";
  const allowedOrigin = ALLOWED_ORIGINS.has(origin)
    ? origin
    : "https://it1993tiendat.github.io";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, PATCH, OPTIONS",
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

function generateSecureBookingCode(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let suffix = "";
  for (let i = 0; i < bytes.length; i += 1) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `VJ-${y}${m}${d}-${suffix}`;
}

async function signReceiptToken(secret: string, bookingId: number, bookingCode: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(`${bookingId}:${bookingCode}`));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: buildCorsHeaders(req) });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(req, { error: "Thiếu biến môi trường máy chủ Supabase." }, 500);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // PATCH: Update email_status right after EmailJS finishes (verified via HMAC receipt_token)
    if (req.method === "PATCH") {
      const body = await req.json().catch(() => null);
      const bookingId = Number(body?.id);
      const bookingCode = cleanSingleLine(body?.booking_code, 40);
      const receiptToken = cleanSingleLine(body?.receipt_token, 128);
      const emailStatus = cleanSingleLine(body?.email_status, 20);

      if (!Number.isInteger(bookingId) || bookingId <= 0 || !bookingCode || !receiptToken) {
        return jsonResponse(req, { error: "Thiếu thông tin xác thực cập nhật email." }, 400);
      }
      if (!VALID_EMAIL_STATUSES.has(emailStatus)) {
        return jsonResponse(req, { error: "Trạng thái email không hợp lệ." }, 400);
      }

      const expected = await signReceiptToken(serviceRoleKey, bookingId, bookingCode);
      if (!timingSafeEqualHex(expected, receiptToken)) {
        return jsonResponse(req, { error: "Token xác thực đơn hàng không hợp lệ." }, 403);
      }

      const { error } = await supabaseAdmin
        .from("bookings")
        .update({ email_status: emailStatus })
        .eq("id", bookingId)
        .eq("booking_code", bookingCode);

      if (error) return jsonResponse(req, { error: error.message }, 400);
      return jsonResponse(req, { ok: true, email_status: emailStatus });
    }

    // POST: Create verified booking with 100% server-computed authoritative prices
    if (req.method !== "POST") {
      return jsonResponse(req, { error: "Method not allowed" }, 405);
    }

    const body = await req.json().catch(() => null);
    if (!body) {
      return jsonResponse(req, { error: "Dữ liệu đơn hàng không hợp lệ." }, 400);
    }

    const customerName = cleanSingleLine(body.customer_name, 100);
    const customerEmail = cleanSingleLine(body.customer_email, 150).toLowerCase();
    const customerPhone = cleanSingleLine(body.customer_phone, 24).replace(/[\s.-]/g, "");
    const customerIdNumber = cleanSingleLine(body.customer_id_number, 32);
    const notes = String(body.notes ?? "").trim().slice(0, 500);
    const rawItems = Array.isArray(body.items) ? body.items : [];

    if (customerName.length < 2) {
      return jsonResponse(req, { error: "Họ và tên không hợp lệ." }, 400);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
      return jsonResponse(req, { error: "Địa chỉ email khách hàng không hợp lệ." }, 400);
    }
    if (!/^(0|\+84)[0-9]{8,10}$/.test(customerPhone)) {
      return jsonResponse(req, { error: "Số điện thoại không hợp lệ." }, 400);
    }
    if (!/^[A-Za-z0-9]{6,20}$/.test(customerIdNumber)) {
      return jsonResponse(req, { error: "Số CCCD / Hộ chiếu phải gồm 6–20 ký tự chữ hoặc số." }, 400);
    }
    if (rawItems.length === 0 || rawItems.length > 10) {
      return jsonResponse(req, { error: "Giỏ hàng phải có từ 1 đến 10 dịch vụ." }, 400);
    }

    // Look up authoritative flights, tours, and airlines directly from Postgres
    const flightIds = [...new Set(
      rawItems
        .filter((i: Record<string, unknown>) => i.item_type === "flight")
        .map((i: Record<string, unknown>) => Number(i.item_id))
        .filter((n: number) => Number.isInteger(n) && n > 0)
    )];
    const tourIds = [...new Set(
      rawItems
        .filter((i: Record<string, unknown>) => i.item_type === "tour")
        .map((i: Record<string, unknown>) => Number(i.item_id))
        .filter((n: number) => Number.isInteger(n) && n > 0)
    )];

    const [airlinesRes, flightsRes, toursRes] = await Promise.all([
      supabaseAdmin.from("airlines").select("id, name"),
      flightIds.length > 0
        ? supabaseAdmin.from("flights").select("*").in("id", flightIds)
        : Promise.resolve({ data: [], error: null }),
      tourIds.length > 0
        ? supabaseAdmin.from("tours").select("*").in("id", tourIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (airlinesRes.error || flightsRes.error || toursRes.error) {
      return jsonResponse(req, { error: "Không thể xác minh giá dịch vụ từ cơ sở dữ liệu." }, 500);
    }

    const airlineNameById = new Map<number, string>();
    for (const a of airlinesRes.data || []) {
      airlineNameById.set(Number(a.id), String(a.name));
    }

    const flightById = new Map<number, Record<string, unknown>>();
    for (const f of flightsRes.data || []) {
      flightById.set(Number(f.id), f);
    }

    const tourById = new Map<number, Record<string, unknown>>();
    for (const t of toursRes.data || []) {
      tourById.set(Number(t.id), t);
    }

    const verifiedItems: Array<{
      item_type: "flight" | "tour";
      item_id: number;
      title_snapshot: string;
      fare_class: "economy" | "business" | null;
      quantity: number;
      unit_price: number;
    }> = [];

    let serverTotalAmount = 0;

    for (const raw of rawItems as Array<Record<string, unknown>>) {
      const itemType = raw.item_type;
      const itemId = Number(raw.item_id);
      const quantity = Number(raw.quantity);

      if (!Number.isInteger(itemId) || itemId <= 0 || !Number.isInteger(quantity)) {
        return jsonResponse(req, { error: "Dữ liệu dịch vụ trong giỏ hàng không hợp lệ." }, 400);
      }

      if (itemType === "flight") {
        if (quantity < 1 || quantity > 9) {
          return jsonResponse(req, { error: "Số hành khách chuyến bay phải từ 1 đến 9." }, 400);
        }
        const f = flightById.get(itemId);
        if (!f) {
          return jsonResponse(req, { error: `Chuyến bay #${itemId} không tồn tại hoặc đã bị xóa.` }, 400);
        }

        const fareClass = raw.fare_class === "business" ? "business" : "economy";
        if (fareClass === "business" && !f.has_business) {
          return jsonResponse(req, { error: `Chuyến bay ${f.flight_number} không mở bán Hạng Thương Gia.` }, 400);
        }
        if (fareClass === "economy" && !f.has_economy) {
          return jsonResponse(req, { error: `Chuyến bay ${f.flight_number} không mở bán Hạng Phổ Thông.` }, 400);
        }

        const unitPrice = Number(fareClass === "business" ? f.price_business : f.price_economy);
        const airlineName = airlineNameById.get(Number(f.airline_id)) || "Vietjet";
        const titleSnapshot = `${airlineName} ${f.flight_number}: ${f.origin_city} (${f.origin_code}) → ${f.destination_city} (${f.destination_code})`;

        verifiedItems.push({
          item_type: "flight",
          item_id: itemId,
          title_snapshot: titleSnapshot,
          fare_class: fareClass,
          quantity,
          unit_price: unitPrice,
        });
        serverTotalAmount += unitPrice * quantity;
      } else if (itemType === "tour") {
        if (quantity < 1 || quantity > 15) {
          return jsonResponse(req, { error: "Số lượng khách mỗi tour phải từ 1 đến 15." }, 400);
        }
        const t = tourById.get(itemId);
        if (!t) {
          return jsonResponse(req, { error: `Tour #${itemId} không tồn tại hoặc đã bị xóa.` }, 400);
        }

        const unitPrice = Number(t.price);
        verifiedItems.push({
          item_type: "tour",
          item_id: itemId,
          title_snapshot: String(t.title),
          fare_class: null,
          quantity,
          unit_price: unitPrice,
        });
        serverTotalAmount += unitPrice * quantity;
      } else {
        return jsonResponse(req, { error: "Loại dịch vụ không hợp lệ." }, 400);
      }
    }

    // Optionally verify signed-in customer JWT so booking links to their "My Bookings" account
    let verifiedUserId: string | null = null;
    const authHeader = req.headers.get("Authorization") || "";
    if (authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim();
      if (token.length > 20) {
        const { data: userData } = await supabaseAdmin.auth.getUser(token);
        const u = userData?.user;
        const isBanned = Boolean(u?.banned_until && new Date(u.banned_until).getTime() > Date.now());
        if (u && !isBanned) {
          verifiedUserId = u.id;
        }
      }
    }

    // Mandatory server-side login enforcement for any tour booking
    const hasTourItem = verifiedItems.some((it) => it.item_type === "tour");
    if (hasTourItem && !verifiedUserId) {
      return jsonResponse(
        req,
        { error: "Vui lòng đăng nhập tài khoản khách hàng để đặt Tour du lịch." },
        401
      );
    }

    // Generate unique booking code and insert booking header
    let insertedBooking: { id: number; booking_code: string; created_at: string } | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const bookingCode = generateSecureBookingCode();
      const { data, error } = await supabaseAdmin
        .from("bookings")
        .insert({
          booking_code: bookingCode,
          customer_name: customerName,
          customer_email: customerEmail,
          customer_phone: customerPhone,
          customer_id_number: customerIdNumber,
          notes,
          total_amount: serverTotalAmount,
          sender_email: SENDER_EMAIL,
          email_status: "pending",
          user_id: verifiedUserId,
        })
        .select("id, booking_code, created_at")
        .single();

      if (!error && data) {
        insertedBooking = data;
        break;
      }
      if (error && !String(error.message).toLowerCase().includes("duplicate")) {
        return jsonResponse(req, { error: error.message }, 400);
      }
    }

    if (!insertedBooking) {
      return jsonResponse(req, { error: "Không thể tạo mã đặt chỗ duy nhất, vui lòng thử lại." }, 500);
    }

    const { error: itemsErr } = await supabaseAdmin.from("booking_items").insert(
      verifiedItems.map((it) => ({
        booking_id: insertedBooking!.id,
        item_type: it.item_type,
        item_id: it.item_id,
        title_snapshot: it.title_snapshot,
        fare_class: it.fare_class,
        quantity: it.quantity,
        unit_price: it.unit_price,
      }))
    );

    if (itemsErr) {
      // Roll back booking header if item insertion fails
      await supabaseAdmin.from("bookings").delete().eq("id", insertedBooking.id);
      return jsonResponse(req, { error: "Không thể lưu chi tiết dịch vụ đơn hàng." }, 500);
    }

    const receiptToken = await signReceiptToken(
      serviceRoleKey,
      insertedBooking.id,
      insertedBooking.booking_code
    );

    return jsonResponse(
      req,
      {
        id: insertedBooking.id,
        booking_code: insertedBooking.booking_code,
        total_amount: serverTotalAmount,
        sender_email: SENDER_EMAIL,
        created_at: insertedBooking.created_at,
        items: verifiedItems,
        receipt_token: receiptToken,
      },
      201
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal server error";
    return jsonResponse(req, { error: message }, 500);
  }
});
