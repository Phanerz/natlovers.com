"use client";

import {GoogleSignInButton} from "@/components/google-sign-in-button";
import {AuthScreenBackdrop} from "@/components/auth-screen-backdrop";

function CloverIcon() {
  return (
    <svg viewBox="0 0 40 40" className="h-9 w-9 text-forest-700" fill="none" aria-hidden>
      <g fill="currentColor" opacity="0.9">
        <circle cx="20" cy="12" r="6.4" />
        <circle cx="28" cy="20" r="6.4" />
        <circle cx="20" cy="28" r="6.4" />
        <circle cx="12" cy="20" r="6.4" />
      </g>
      <path d="M20 20 L20 34" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function AdminSignIn() {
  return (
    <AuthScreenBackdrop>
      <div className="card motion-card flex aspect-square w-full max-w-sm flex-col items-center justify-center gap-6 p-8 text-center sm:p-10">
        <div className="flex flex-col items-center gap-4">
          <CloverIcon />
          <div>
            <p className="muted text-forest-800">Admin</p>
            <h1 className="mt-3 font-display text-2xl uppercase tracking-wide text-forest-900 sm:text-3xl">
              Administrator Sign In
            </h1>
            <p className="mt-4 text-base leading-7 text-forest-700">
              Only approved Natlovers Google accounts can access this page.
            </p>
          </div>
        </div>
        <GoogleSignInButton
          provider="google-admin"
          callbackUrl="/mimin"
          className="glass-btn-secondary flex w-full items-center justify-center gap-3 rounded-full px-6 py-3.5 text-base font-semibold text-forest-900"
        />
      </div>
    </AuthScreenBackdrop>
  );
}
