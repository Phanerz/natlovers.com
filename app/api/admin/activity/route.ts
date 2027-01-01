import {NextRequest, NextResponse} from "next/server";
import {getActivity} from "@/lib/activity";
import {activityRange, isActivityPeriod} from "@/lib/activity-period";
import {getSession, isAdminEmail} from "@/lib/auth";

export const dynamic = "force-dynamic";

// Orders, bags and likes: for one product (?product=slug) or across the whole shop, in one period
// (?period=, and ?from= and ?to= for chosen dates).
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!isAdminEmail(session?.user?.email)) {
    return NextResponse.json({error: "Unauthorized."}, {status: 401});
  }
  const params = new URL(request.url).searchParams;
  const product = params.get("product")?.trim() || undefined;
  const limit = Number(params.get("limit")) || 20;
  const period = params.get("period");
  const range = activityRange(isActivityPeriod(period) ? period : "all", params.get("from"), params.get("to"));
  try {
    return NextResponse.json(await getActivity({productSlug: product, limit, ...range}));
  } catch (error) {
    console.error("Activity load failed", error);
    return NextResponse.json({error: "Could not load activity."}, {status: 500});
  }
}
