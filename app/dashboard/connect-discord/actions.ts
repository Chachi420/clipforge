"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SKIP_COOKIE, SKIP_SECONDS, afterConnect } from "@/lib/discord/connect-gate";

export async function skipConnect(formData: FormData): Promise<void> {
  cookies().set(SKIP_COOKIE, "1", {
    maxAge: SKIP_SECONDS,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/dashboard",
  });
  redirect(afterConnect(String(formData.get("next") ?? "")));
}
