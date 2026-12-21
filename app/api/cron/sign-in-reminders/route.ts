import {NextResponse} from "next/server";
import {logFailure} from "@/lib/safe-log";
import {rejectUnlessCron} from "@/lib/cron-auth";
import {sendStaySignedInReminders} from "@/lib/inactivity";

export const dynamic = "force-dynamic";

// Daily: emails everyone whose sign-in ends in about a day because they have not visited for 29 days.
export async function GET(request: Request) {
  const rejected = rejectUnlessCron(request);
  if (rejected) return rejected;
  try {
    return NextResponse.json({ok: true, ...(await sendStaySignedInReminders())});
  } catch (error) {
    logFailure("Sign-in reminder job failed", error);
    return NextResponse.json({error: "Failed."}, {status: 500});
  }
}
