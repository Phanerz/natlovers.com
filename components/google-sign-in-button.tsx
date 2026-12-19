"use client";

import {useEffect, useRef, useState} from "react";
import {signIn} from "next-auth/react";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden>
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3c-1.6 4.6-6 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.1 8 3l6-6C34 5.1 29.3 3 24 3 12.4 3 3 12.4 3 24s9.4 21 21 21 21-9.4 21-21c0-1.4-.1-2.7-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.6 15.6 18.9 13 24 13c3.1 0 5.8 1.1 8 3l6-6C34 5.1 29.3 3 24 3c-7.6 0-14.1 4.3-17.7 10.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 45c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 36.1 26.7 37 24 37c-5.3 0-9.7-3.4-11.3-8l-6.5 5C9.9 40.6 16.4 45 24 45z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4.1 5.6l6.2 5.2C41.4 35.6 44 30.2 44 24c0-1.4-.1-2.7-.4-3.5z"
      />
    </svg>
  );
}

// "Continue with Google" that answers the tap at once.
//
// next-auth's signIn() makes three trips before the browser even starts towards Google (the
// provider list, a CSRF token, then the sign-in POST), and the button showed nothing while they
// ran, so on a phone it looked dead and got tapped again and again. Here the CSRF token is
// fetched as soon as the button is on screen, the button switches to "Opening Google..." on the
// first touch and ignores any further taps, and the click posts a plain form straight to the
// sign-in endpoint, which answers with the redirect to Google: one trip instead of three.
export function GoogleSignInButton({
  provider,
  callbackUrl,
  className
}: {
  provider: "google-admin" | "google-customer";
  callbackUrl: string;
  className?: string;
}) {
  const [pending, setPending] = useState(false);
  const csrfRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/csrf", {credentials: "same-origin"})
      .then((response) => (response.ok ? response.json() : null))
      .then((data: {csrfToken?: string} | null) => {
        if (!cancelled && data?.csrfToken) csrfRef.current = data.csrfToken;
      })
      .catch(() => undefined);
    // Coming back with the browser's Back button restores this page from memory: the button
    // must not still be spinning then.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setPending(false);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      cancelled = true;
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  function start() {
    if (pending) return;
    setPending(true);
    const csrfToken = csrfRef.current;
    if (!csrfToken) {
      signIn(provider, {callbackUrl}).catch(() => setPending(false));
      return;
    }
    const form = document.createElement("form");
    form.method = "POST";
    form.action = `/api/auth/signin/${provider}`;
    form.style.display = "none";
    for (const [name, value] of [
      ["csrfToken", csrfToken],
      ["callbackUrl", callbackUrl]
    ]) {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = name;
      input.value = value;
      form.appendChild(input);
    }
    document.body.appendChild(form);
    form.submit();
  }

  return (
    <button
      type="button"
      onClick={start}
      aria-busy={pending}
      className={`${className ?? ""} transition-[transform,opacity] duration-150 active:scale-[0.98] ${pending ? "cursor-wait opacity-80" : ""}`}
    >
      {pending ? (
        <span aria-hidden className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent opacity-70" />
      ) : (
        <GoogleIcon />
      )}
      {pending ? "Opening Google..." : "Continue with Google"}
    </button>
  );
}
