import {NextResponse} from "next/server";
import {getSession, isAdminEmail} from "@/lib/auth";
import {logFailure} from "@/lib/safe-log";
import {SaleInputError, SaleNotFoundError} from "@/lib/sales";

// Every sales route runs through this: admins only, and only messages written for the admin are shown.
export async function asAdmin(label: string, work: (adminEmail: string) => Promise<Response>): Promise<Response> {
  const session = await getSession();
  const email = session?.user?.email;
  if (!email || !isAdminEmail(email)) {
    return NextResponse.json({error: "Unauthorized."}, {status: 401});
  }
  try {
    return await work(email);
  } catch (error) {
    if (error instanceof SaleInputError) {
      return NextResponse.json({error: error.message}, {status: error instanceof SaleNotFoundError ? 404 : 400});
    }
    logFailure(label, error);
    return NextResponse.json({error: "Something went wrong and nothing was saved. Please try again."}, {status: 500});
  }
}
