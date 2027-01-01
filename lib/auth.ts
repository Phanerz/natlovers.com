import {cache} from "react";
import type {NextAuthOptions} from "next-auth";
import {getServerSession} from "next-auth/next";
import GoogleProvider from "next-auth/providers/google";
import EmailProvider from "next-auth/providers/email";
import {DrizzleAdapter} from "@auth/drizzle-adapter";
import {Resend} from "resend";
import {db} from "@/lib/db";
import {accounts, sessions, users, verificationTokens} from "@/lib/db/schema";
import {embedImages} from "@/lib/email-embed";
import {emailFrom, emailReplyTo, siteUrl} from "@/lib/email";
import {buildSignIn} from "@/lib/email-templates";
import {getContactSettings} from "@/lib/site-content";
import {INACTIVE_DAYS} from "@/lib/inactivity-rules";
import {whatsappNumber} from "@/lib/whatsapp-number";

function getAdminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email?: string | null) {
  if (!email) {
    return false;
  }
  return getAdminEmails().includes(email.toLowerCase());
}

// Lazy + guarded: Resend throws synchronously if constructed without a key,
// which previously crashed every route importing this file (build-time page
// data collection included) whenever RESEND_API_KEY was unset.
let resendClient: Resend | null = null;
function getResendClient(): Resend | null {
  if (!process.env.RESEND_API_KEY) {
    return null;
  }
  if (!resendClient) {
    resendClient = new Resend(process.env.RESEND_API_KEY);
  }
  return resendClient;
}

export const authOptions: NextAuthOptions = {
  // @auth/drizzle-adapter's own types expect these tables in their
  // pre-`.enableRLS()` shape (its type still requires `enableRLS` to be a
  // callable method it never actually calls)  -  a type-only mismatch from
  // enabling RLS on the NextAuth tables in schema.ts, not a runtime one;
  // the adapter works from the table's columns/name, which are unchanged.
  adapter: DrizzleAdapter(db, {
    usersTable: users,
    accountsTable: accounts,
    sessionsTable: sessions,
    verificationTokensTable: verificationTokens
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any),
  providers: [
    GoogleProvider({
      id: "google-admin",
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? ""
    }),
    // Same Google OAuth app as the admin provider, registered under a
    // second id so the signIn callback can tell them apart and only gate
    // the admin one with ADMIN_EMAILS. allowDangerousEmailAccountLinking
    // is safe here specifically because Google verifies the email itself  - 
    // a customer who signed up via magic link and later hits "Continue
    // with Google" on the same address should land in the same account
    // rather than hit a linking conflict.
    GoogleProvider({
      id: "google-customer",
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      allowDangerousEmailAccountLinking: true
    }),
    EmailProvider({
      from: emailFrom(),
      async sendVerificationRequest({identifier, url}) {
        const resend = getResendClient();
        if (!resend) {
          throw new Error("RESEND_API_KEY is not configured, so the magic-link email cannot be sent.");
        }
        const rendered = buildSignIn(url, {baseUrl: siteUrl(), contact: await getContactSettings()});
        const {html, attachments} = await embedImages(rendered.html, siteUrl());
        const {error} = await resend.emails.send({
          from: emailFrom(),
          to: identifier,
          subject: rendered.subject,
          html,
          attachments,
          text: rendered.text,
          replyTo: emailReplyTo()
        });

        if (error) {
          throw new Error(`Resend failed to send verification email: ${error.message}`);
        }
      }
    })
  ],
  // Signed in for as long as people keep visiting: a visit pushes the end of
  // the sign-in to 30 days later (at most once an hour, to spare the
  // database), so it only ends after 30 days with no visit at all. On the
  // 29th quiet day a reminder email goes out (lib/inactivity.ts). Shared by
  // the Google (admin) and email (customer) providers since they run through
  // the same session store.
  session: {
    strategy: "database",
    maxAge: INACTIVE_DAYS * 24 * 60 * 60,
    updateAge: 60 * 60
  },
  secret: process.env.NEXTAUTH_SECRET,
  pages: {
    signIn: "/mimin"
  },
  callbacks: {
    // google-admin is the admin login  -  the allowlist is what actually
    // gates entry, since proving who you are via Google says nothing about
    // whether you should have admin access. Fails closed if ADMIN_EMAILS
    // isn't configured. google-customer and the email/magic-link provider
    // are the customer login paths and aren't gated  -  any address can
    // complete them.
    async signIn({user, account}) {
      if (account?.provider === "google-admin") {
        return isAdminEmail(user.email);
      }
      return true;
    },
    // Database sessions don't carry the user id onto session.user by
    // default  -  /api/account needs it to know which row to read/update.
    async session({session, user}) {
      if (session.user) {
        session.user.id = user.id;
        // The adapter reads the whole user row, so this costs no extra query.
        session.user.whatsapp = whatsappNumber((user as {phone?: string | null}).phone);
      }
      return session;
    }
  }
};

// Every /mimin/* page calls this once in the shared layout (the auth gate)
// and again in the page itself (to read the email/name for display)  -  two
// separate, uncached getServerSession calls each do their own session+user
// DB round trip. cache() memoizes it per request (React's request-scoped
// cache, not a persistent one), so both calls within the same page render
// share one query instead of two, halving the auth-related load this
// connection pool sees on every single admin page view.
export const getSession = cache(() => getServerSession(authOptions));

// True when an admin page may not read anything. Every page under /mimin and /stockist starts with
// `if (await signedOut()) return null;`. The layout shows the sign-in form, but it does not protect a page:
// Next.js runs the page anyway and sends its data to whoever asks for it directly.
export async function signedOut(): Promise<boolean> {
  return !isAdminEmail((await getSession())?.user?.email);
}
