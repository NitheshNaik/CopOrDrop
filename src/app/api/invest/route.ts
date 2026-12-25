import { NextResponse } from "next/server";
import { noStore } from "@/lib/http/guard";
import { investReport } from "@/lib/invest/load";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await investReport(), { headers: noStore });
}
