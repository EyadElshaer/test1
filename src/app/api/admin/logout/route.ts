import { NextResponse } from "next/server";
import { destroyAdminSession } from "@/lib/auth";
import { getClientIp } from "@/lib/security";

  export async function POST(req: Request) {
    await destroyAdminSession(getClientIp(req));
    return NextResponse.json({ success: true, message: "Logged out successfully" });
  }
