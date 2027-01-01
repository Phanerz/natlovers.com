import {NextRequest, NextResponse} from "next/server";
import {getBestSellingProducts, getDashboardStats, getRecentOrders, getSalesSeries} from "@/lib/dashboard-stats";
import {isSalesPeriod} from "@/lib/sales-periods";
import {getSession, isAdminEmail} from "@/lib/auth";

// Three parts, because the chart and the best sellers each have a period of their own.
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!isAdminEmail(session?.user?.email)) {
    return NextResponse.json({error: "Unauthorized."}, {status: 401});
  }

  const asked = request.nextUrl.searchParams.get("range");
  const range = isSalesPeriod(asked) ? asked : "all";
  const part = request.nextUrl.searchParams.get("part");

  try {
    if (part === "chart") return NextResponse.json({series: await getSalesSeries(range)});
    if (part === "best") return NextResponse.json({products: await getBestSellingProducts(5, range)});
    // One after the other, so that one dashboard never takes every database connection at once.
    const stats = await getDashboardStats(range);
    const recentOrders = await getRecentOrders(5);
    return NextResponse.json({...stats, recentOrders});
  } catch (error) {
    console.error("Failed to load dashboard stats:", error);
    return NextResponse.json({error: "Could not load dashboard stats."}, {status: 500});
  }
}
