import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ADMIN_COOKIE,
  ADMIN_SESSION_SECONDS,
  adminConfigured,
  passwordMatches,
  sessionValue,
} from "@/lib/shop/admin-auth";

const LoginBody = z.object({ password: z.string().min(1).max(200) });

const cookieOptions = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

// Nino (N3): POST { password } logs in to the price editor; DELETE logs out.
export async function POST(request: Request) {
  if (!adminConfigured()) {
    return NextResponse.json({ error: "SHOP_ADMIN_PASSWORD is not set" }, { status: 503 });
  }
  const parsed = LoginBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !passwordMatches(parsed.data.password)) {
    return NextResponse.json({ error: "wrong password" }, { status: 401 });
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_COOKIE, sessionValue()!, { ...cookieOptions, maxAge: ADMIN_SESSION_SECONDS });
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_COOKIE, "", { ...cookieOptions, maxAge: 0 });
  return response;
}
