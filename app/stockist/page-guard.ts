import {getSession, isAdminEmail} from "@/lib/auth";

// True when nothing may be read. The layout shows the sign-in form in that case.
export async function signedOut(): Promise<boolean> {
  const email = (await getSession())?.user?.email;
  return !email || !isAdminEmail(email);
}
