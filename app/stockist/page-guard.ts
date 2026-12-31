import {cookies} from "next/headers";
import {getSession, isAdminEmail} from "@/lib/auth";
import type {Params} from "@/lib/stockist/read";
import {PAGE_SIZE_COOKIE} from "@/lib/stockist/shared";

// True when nothing may be read. The layout shows the sign-in form in that case.
export async function signedOut(): Promise<boolean> {
  const email = (await getSession())?.user?.email;
  return !email || !isAdminEmail(email);
}

// What a list was asked for, with the number of rows per page this person chose last.
export async function listParams(searchParams: Promise<Params>): Promise<Params> {
  const [params, saved] = await Promise.all([searchParams, cookies()]);
  return {size: saved.get(PAGE_SIZE_COOKIE)?.value, ...params};
}
