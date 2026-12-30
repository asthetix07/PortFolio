import { hasAdminSession } from "@/lib/admin-session";
import { supabase } from "@/lib/supabase";

type Validator = (value: unknown) => boolean;
const text: Validator = (value) => typeof value === "string" && value.trim().length > 0;
const optionalText: Validator = (value) => value === null || typeof value === "string";
const list: Validator = (value) => Array.isArray(value) && value.every(text);

const forms: Record<string, Record<string, Validator>> = {
  blogs: {
    title: text, slug: text, description: text, content: text,
    cover_url: optionalText, published: (value) => value === true,
  },
  projects: {
    title: text, description: text, image_url: optionalText,
    github_url: optionalText, live_url: optionalText, tags: list,
  },
  work_experiences: {
    company: text, role: text, timeframe: text, achievements: list,
    image_url: optionalText, sort_order: Number.isInteger,
  },
  technical_skills: {
    title: text, description: optionalText, tags: list,
    image_url: optionalText, sort_order: Number.isInteger,
  },
  gallery: {
    src: text, alt: text, orientation: (value) => value === "horizontal" || value === "vertical",
  },
};

function validTable(table: unknown): table is string {
  return typeof table === "string" && Object.hasOwn(forms, table);
}

function validId(id: unknown) {
  return Number.isSafeInteger(id) || (typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id));
}

function failure(error: string, status: number) {
  return Response.json({ error }, { status });
}

export async function GET(request: Request) {
  if (!(await hasAdminSession())) return failure("Please sign in again.", 401);

  const params = new URL(request.url).searchParams;
  const table = params.get("table");
  const offset = Number(params.get("offset") ?? 0);
  const limit = 10;
  if (!validTable(table) || !Number.isSafeInteger(offset) || offset < 0) {
    return failure("Invalid content request.", 400);
  }

  const sorted = Object.hasOwn(forms[table], "sort_order");
  const { data, error } = await supabase.from(table)
    .select(["id", ...Object.keys(forms[table])].join(","))
    .order(sorted ? "sort_order" : "created_at", { ascending: sorted })
    .order("id")
    .range(offset, offset + limit);

  if (error) {
    console.error("Failed to load portfolio content", table, error.code);
    return failure("Unable to load entries.", 500);
  }
  return Response.json({
    entries: data.slice(0, limit),
    nextOffset: data.length > limit ? offset + limit : null,
  }, { headers: { "Cache-Control": "private, no-store" } });
}

async function save(request: Request, editing: boolean) {
  if (!(await hasAdminSession())) return failure("Please sign in again.", 401);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return failure("Expected JSON.", 415);
  }

  const { table, row, id } = (await request.json().catch(() => null)) ?? {};
  if (!validTable(table) || !row || typeof row !== "object" || Array.isArray(row) ||
      (editing ? !validId(id) : id !== undefined)) {
    return failure("Invalid form data.", 400);
  }

  // Update only changed fields. A title edit must never republish a draft or break its URL.
  const fields = forms[table];
  const keys = Object.keys(row);
  if (!keys.length || (!editing && keys.length !== Object.keys(fields).length) ||
      keys.some(key => !Object.hasOwn(fields, key) || !fields[key](row[key]) ||
        (editing && (key === "slug" || key === "published")))) {
    return failure("Invalid form data.", 400);
  }

  const result = editing
    ? await supabase.from(table).update(row).eq("id", id).select("id").maybeSingle()
    : await supabase.from(table).insert(row);
  if (result.error) {
    console.error("Failed to save portfolio content", table, result.error.code);
    if (result.error.code === "23505") return failure("An entry with these details already exists.", 409);
    return failure("Unable to save this entry.", 500);
  }
  if (editing && !result.data) return failure("This entry no longer exists.", 404);
  return Response.json({ success: true }, { status: editing ? 200 : 201 });
}

export function POST(request: Request) {
  return save(request, false);
}

export function PATCH(request: Request) {
  return save(request, true);
}
