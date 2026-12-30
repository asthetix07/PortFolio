import { NextResponse } from "next/server";
import { createAdminSession, sessionMaxAge } from "@/lib/admin-session";

export async function POST(request: Request) {
  try {
    const { email, password } = await request.json();

    const correctEmail = process.env.ADMIN_EMAIL;
    const correctPassword = process.env.ADMIN_PASSWORD;

    if (!correctEmail || !correctPassword) {
      return NextResponse.json(
        { error: "Admin credentials not configured on server." },
        { status: 500 }
      );
    }

    if (email !== correctEmail || password !== correctPassword) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    // Create a signed session token (simple HMAC-based approach)
    const sessionSecret = process.env.ADMIN_SESSION_SECRET;
    if (!sessionSecret) {
      return NextResponse.json(
        { error: "Session secret not configured on server." },
        { status: 500 }
      );
    }
    const token = createAdminSession(sessionSecret);

    const response = NextResponse.json({ success: true });

    // Set httpOnly cookie — cannot be read by JavaScript (DevTools safe)
    response.cookies.set("admin_session", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: sessionMaxAge,
    });

    return response;
  } catch {
    return NextResponse.json(
      { error: "Invalid request." },
      { status: 400 }
    );
  }
}
