import {cookies} from "next/headers";
import type {Params} from "@/lib/stockist/read";
import {PAGE_SIZE_COOKIE} from "@/lib/stockist/shared";

export {signedOut} from "@/lib/auth";

// What a list was asked for, with the number of rows per page this person chose last.
export async function listParams(searchParams: Promise<Params>): Promise<Params> {
  const [params, saved] = await Promise.all([searchParams, cookies()]);
  return {size: saved.get(PAGE_SIZE_COOKIE)?.value, ...params};
}
