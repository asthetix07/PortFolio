import { readBody } from "@/lib/read-body";

// EmailJS limits sends to one per second. This guard is per server instance.
let nextSendAt = 0;

export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return new Response(null, { status: 415 });
  }

  const body = await readBody(request, 32 * 1024);
  if (!body) return new Response(null, { status: 413 });

  let form;
  try {
    form = JSON.parse(body.toString("utf8"));
  } catch {
    return new Response(null, { status: 400 });
  }

  const { name, email, message } = form ?? {};
  if (
    typeof name !== "string" || !name.trim() || name.length > 120 || /[\r\n]/.test(name) ||
    typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    typeof message !== "string" || !message.trim() || message.length > 5000
  ) {
    return new Response(null, { status: 400 });
  }

  const { EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, EMAILJS_PUBLIC_KEY, EMAILJS_PRIVATE_KEY } = process.env;
  if (!EMAILJS_SERVICE_ID || !EMAILJS_TEMPLATE_ID || !EMAILJS_PUBLIC_KEY) {
    return new Response(null, { status: 503 });
  }
  if (Date.now() < nextSendAt) return new Response(null, { status: 429 });
  nextSendAt = Date.now() + 1000;

  try {
    const response = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        service_id: EMAILJS_SERVICE_ID,
        template_id: EMAILJS_TEMPLATE_ID,
        user_id: EMAILJS_PUBLIC_KEY,
        accessToken: EMAILJS_PRIVATE_KEY || undefined,
        template_params: { from_name: name.trim(), from_email: email, message: message.trim() },
      }),
    });
    if (response.ok) return new Response(null, { status: 204 });
    console.error("EmailJS rejected contact submission", response.status);
    return new Response(null, { status: response.status === 429 ? 429 : 502 });
  } catch {
    return new Response(null, { status: 502 });
  }
}
