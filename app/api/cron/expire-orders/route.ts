import {NextResponse} from "next/server";
import {logFailure} from "@/lib/safe-log";
import {rejectUnlessCron} from "@/lib/cron-auth";
import {expireOverdueOrders} from "@/lib/orders";
import {updateRates} from "@/lib/rates";

export const dynamic = "force-dynamic";

// Marks overdue Awaiting transfer orders as Expired. Running it twice does nothing the second time,
// and it never touches any other status.
export async function GET(request: Request) {
  const rejected = rejectUnlessCron(request);
  if (rejected) return rejected;
  try {
    const expired = await expireOverdueOrders();
    // The same daily run adds the newest exchange rate. It never fails the job.
    return NextResponse.json({ok: true, ...expired, ratesAdded: await updateRates()});
  } catch (error) {
    logFailure("Expire job failed", error);
    return NextResponse.json({error: "Failed."}, {status: 500});
  }
}
