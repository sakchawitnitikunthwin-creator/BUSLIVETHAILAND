import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const env = {
  ENVIRONMENT: "development",
  SUPABASE_URL: "https://project.supabase.test",
  SUPABASE_ANON_KEY: "anon-key-anon-key-anon-key",
  ALLOWED_ORIGINS: "https://app.example",
};
const OPERATOR = "11111111-1111-4111-8111-111111111111";
const USER = "33333333-3333-4333-8333-333333333333";
const APP = "44444444-4444-4444-8444-444444444444";

type Handler = (url: URL, body: unknown, request: Request) => unknown;
const one = (value: unknown) =>
  new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });

function fakeSupabase(handlers: Record<string, Handler>) {
  const calls: { url: URL; method: string; headers: Headers; body: unknown }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const request = new Request(input as RequestInfo, init);
    const url = new URL(request.url);
    const text = await request.text();
    const body: unknown = text ? JSON.parse(text) : undefined;
    calls.push({ url, method: request.method, headers: request.headers, body });
    if (url.pathname === "/auth/v1/user") return Response.json({ id: USER, aud: "authenticated" });
    const handler = handlers[url.pathname];
    if (!handler) return Response.json({ message: "not mocked" }, { status: 500 });
    const result = handler(url, body, request);
    return result instanceof Response ? result : Response.json(result);
  };
  return { fetchImpl, calls };
}
const dbError = (message: string, code = "P0001", status = 400) =>
  Response.json({ message, code, details: null, hint: null }, { status });

const call = (
  fetchImpl: typeof fetch,
  method: string,
  path: string,
  body?: unknown,
  token: string | null = "good-token",
) =>
  createApp({ fetch: fetchImpl }).request(
    `/api/v1${path}`,
    {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env,
  );
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = (res: Response): Promise<any> => res.json();

const registration = {
  display_name: "  บริษัท ทดสอบ  ",
  legal_name: "Test Legal Co",
  contact_name: "Somchai",
  contact_email: "Contact@Example.com",
  contact_phone: "0800000000",
};

describe("operator registration", () => {
  it("requires sign-in", async () => {
    const { fetchImpl } = fakeSupabase({});
    const res = await call(fetchImpl, "POST", "/operator/applications", registration, null);
    expect(res.status).toBe(401);
  });

  it("validates input before touching the database", async () => {
    const { fetchImpl, calls } = fakeSupabase({});
    const res = await call(fetchImpl, "POST", "/operator/applications", {
      ...registration,
      contact_email: "nope",
    });
    expect(res.status).toBe(400);
    expect(calls.some((c) => c.url.pathname.startsWith("/rest/"))).toBe(false);
  });

  it("calls the workflow function as the user, with normalised input and no status field", async () => {
    const { fetchImpl, calls } = fakeSupabase({
      "/rest/v1/rpc/register_operator": () => one(OPERATOR),
    });
    const res = await call(fetchImpl, "POST", "/operator/applications", {
      ...registration,
      status: "APPROVED", // ignored: clients cannot choose their approval status
    });
    expect(res.status).toBe(201);
    expect(await json(res)).toEqual({ operator_id: OPERATOR });
    const rpc = calls.find((c) => c.url.pathname.endsWith("register_operator"))!;
    expect(rpc.headers.get("authorization")).toBe("Bearer good-token");
    expect(rpc.body).toEqual({
      p_display_name: "บริษัท ทดสอบ",
      p_legal_name: "Test Legal Co",
      p_business_registration_number: null,
      p_contact_name: "Somchai",
      p_contact_email: "contact@example.com",
      p_contact_phone: "0800000000",
      p_address: null,
      p_description: null,
    });
  });

  it("maps business-rule errors to a status and stable key, hiding everything else", async () => {
    const throttled = fakeSupabase({
      "/rest/v1/rpc/register_operator": () => dbError("BLT:too_many_pending"),
    });
    const res = await call(throttled.fetchImpl, "POST", "/operator/applications", registration);
    expect(res.status).toBe(409);
    expect((await json(res)).error).toMatchObject({ code: "CONFLICT", key: "too_many_pending" });

    const broken = fakeSupabase({
      "/rest/v1/rpc/register_operator": () =>
        dbError('relation "public.secret_table" does not exist', "42P01", 404),
    });
    const res2 = await call(broken.fetchImpl, "POST", "/operator/applications", registration);
    expect(res2.status).toBe(502);
    expect(await res2.text()).not.toContain("secret_table");
  });
});

describe("operator portal", () => {
  it("404s for an operator the caller is not an active member of, even if it is public", async () => {
    const { fetchImpl } = fakeSupabase({
      "/rest/v1/operators": () =>
        one({
          id: OPERATOR,
          slug: "op",
          display_name: "Op",
          description: null,
          website_url: null,
          public_contact_phone: null,
          status: "APPROVED",
          public_tracking_enabled: true,
          is_demo: false,
          created_at: "2026-01-01T00:00:00Z",
          status_changed_at: null,
        }),
      "/rest/v1/operator_members": () => one(null),
      "/rest/v1/operator_private_details": () => one(null),
    });
    const res = await call(fetchImpl, "GET", `/operators/${OPERATOR}`);
    expect(res.status).toBe(404);
  });

  it("invites by e-mail through the workflow function and never grants OWNER", async () => {
    const { fetchImpl, calls } = fakeSupabase({
      "/rest/v1/rpc/invite_operator_member": () => dbError("BLT:user_not_found"),
    });
    const owner = await call(fetchImpl, "POST", `/operators/${OPERATOR}/members`, {
      email: "a@b.co",
      role: "OWNER",
    });
    expect(owner.status).toBe(400);
    expect(calls.some((c) => c.url.pathname.includes("/rpc/"))).toBe(false);

    const res = await call(fetchImpl, "POST", `/operators/${OPERATOR}/members`, {
      email: " A@B.co ",
      role: "VIEWER",
    });
    expect(res.status).toBe(409);
    expect((await json(res)).error.key).toBe("user_not_found");
    const rpc = calls.find((c) => c.url.pathname.includes("/rpc/"))!;
    expect(rpc.body).toEqual({ p_operator_id: OPERATOR, p_email: "a@b.co", p_role: "VIEWER" });
  });

  it("creates a route application as DRAFT for the URL's operator and the verified user", async () => {
    const stored = {
      id: APP,
      operator_id: OPERATOR,
      status: "DRAFT",
      route_code: "8",
      route_name: "Test",
      transport_mode: "BUS",
      province_codes: ["TH-10"],
      proposal: {},
      evidence_notes: null,
      review_note: null,
      submitted_at: null,
      reviewed_at: null,
      resulting_route_id: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };
    const { fetchImpl, calls } = fakeSupabase({ "/rest/v1/route_applications": () => one(stored) });
    const res = await call(fetchImpl, "POST", `/operators/${OPERATOR}/route-applications`, {
      route_code: "8",
      route_name: "Test",
      transport_mode: "BUS",
      province_codes: ["TH-10"],
      proposal: {
        origin_name: "A",
        directions: [{ direction_type: "OUTBOUND", name: "Out", stops: [{ name: "S1" }] }],
      },
      // Attempts to smuggle review fields are dropped by the schema.
      status: "APPROVED",
      reviewer_id: USER,
      operator_id: "99999999-9999-4999-8999-999999999999",
    });
    expect(res.status).toBe(201);
    const insert = calls.find((c) => c.url.pathname.endsWith("route_applications"))!;
    expect(insert.body).toMatchObject({
      operator_id: OPERATOR,
      submitted_by: USER,
      status: "DRAFT",
    });
    expect(insert.body).not.toHaveProperty("reviewer_id");
  });

  it("rejects a route application with an invalid province code or unknown direction type", async () => {
    const { fetchImpl } = fakeSupabase({});
    const base = { route_code: "8", route_name: "T", transport_mode: "BUS", proposal: {} };
    const bad1 = await call(fetchImpl, "POST", `/operators/${OPERATOR}/route-applications`, {
      ...base,
      province_codes: ["Bangkok"],
    });
    expect(bad1.status).toBe(400);
    const bad2 = await call(fetchImpl, "POST", `/operators/${OPERATOR}/route-applications`, {
      ...base,
      proposal: { directions: [{ direction_type: "SIDEWAYS", name: "x" }] },
    });
    expect(bad2.status).toBe(400);
  });

  it("reports a non-editable application as a conflict when RLS hides it from the update", async () => {
    const { fetchImpl } = fakeSupabase({ "/rest/v1/route_applications": () => [] });
    const res = await call(
      fetchImpl,
      "POST",
      `/operators/${OPERATOR}/route-applications/${APP}/submit`,
    );
    expect(res.status).toBe(409);
    expect((await json(res)).error.key).toBe("not_editable");
  });
});

describe("platform admin area", () => {
  it("is forbidden for signed-in users who are not platform admins", async () => {
    const { fetchImpl, calls } = fakeSupabase({ "/rest/v1/platform_admins": () => one(null) });
    for (const [method, path, body] of [
      ["GET", "/admin/operators", undefined],
      ["POST", `/admin/operators/${OPERATOR}/decision`, { decision: "APPROVE" }],
      ["GET", "/admin/route-applications", undefined],
      ["POST", `/admin/route-applications/${APP}/decision`, { decision: "APPROVE" }],
      ["GET", "/admin/audit-logs", undefined],
    ] as const) {
      const res = await call(fetchImpl, method, path, body);
      expect(res.status, path).toBe(403);
    }
    expect(calls.some((c) => c.url.pathname.includes("/rpc/"))).toBe(false);
  });

  it("sends decisions through the audited workflow function with the admin's own token", async () => {
    const { fetchImpl, calls } = fakeSupabase({
      "/rest/v1/platform_admins": () => one({ user_id: USER }),
      "/rest/v1/rpc/decide_operator": () => one("REJECTED"),
    });
    const res = await call(fetchImpl, "POST", `/admin/operators/${OPERATOR}/decision`, {
      decision: "REJECT",
      note: " incomplete ",
    });
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ status: "REJECTED" });
    const rpc = calls.find((c) => c.url.pathname.endsWith("decide_operator"))!;
    expect(rpc.headers.get("authorization")).toBe("Bearer good-token");
    expect(rpc.body).toEqual({
      p_operator_id: OPERATOR,
      p_decision: "REJECT",
      p_note: "incomplete",
    });
  });

  it("rejects unknown decisions", async () => {
    const { fetchImpl } = fakeSupabase({
      "/rest/v1/platform_admins": () => one({ user_id: USER }),
    });
    const res = await call(fetchImpl, "POST", `/admin/operators/${OPERATOR}/decision`, {
      decision: "DELETE",
    });
    expect(res.status).toBe(400);
  });
});
