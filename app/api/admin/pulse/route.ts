import {NextResponse} from "next/server";
import {getSession, isAdminEmail} from "@/lib/auth";
import {changeStamp} from "@/lib/change-stamp";

export const dynamic = "force-dynamic";

// Asked every few seconds by open admin pages (components/live-updates.tsx), which reload their figures
// only when this answer is a new one.
export async function GET() {
  const session = await getSession();
  if (!isAdminEmail(session?.user?.email)) return NextResponse.json({error: "Unauthorized."}, {status: 401});
  try {
    return NextResponse.json({stamp: await changeStamp()}, {headers: {"Cache-Control": "no-store"}});
  } catch {
    return NextResponse.json({error: "Unavailable."}, {status: 503});
  }
}
