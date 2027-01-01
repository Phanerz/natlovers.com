"use client";

import {FormEvent, useId, useRef, useState} from "react";
import {createPortal} from "react-dom";
import Image from "next/image";
import {signOut, useSession} from "next-auth/react";
import {usePathname} from "next/navigation";
import {useDialog} from "@/components/consent/use-dialog";
import {PhoneInput} from "@/components/phone-input";
import {useSitePreferences} from "@/components/site-preferences-provider";
import {whatsappNumber} from "@/lib/whatsapp-number";

const copy = {
  en: {
    title: "Welcome to Natlovers",
    hello: (name: string) => `Welcome, ${name}`,
    text: "We just need your name and WhatsApp number, so we can message you about your orders.",
    name: "Full name",
    number: "WhatsApp number",
    noName: "Please enter your name.",
    invalid: "Please check this number. It does not look right for the country you picked.",
    failed: "That did not save. Please try again.",
    save: "Continue",
    saving: "Saving...",
    signOut: "Sign out",
    privacy: "Privacy Policy"
  },
  id: {
    title: "Selamat datang di Natlovers",
    hello: (name: string) => `Selamat datang, ${name}`,
    text: "Kami hanya perlu nama dan nomor WhatsApp Anda, supaya bisa mengabari Anda soal pesanan.",
    name: "Nama lengkap",
    number: "Nomor WhatsApp",
    noName: "Mohon isi nama Anda.",
    invalid: "Mohon periksa nomor ini. Sepertinya tidak cocok dengan negara yang dipilih.",
    failed: "Belum tersimpan. Silakan coba lagi.",
    save: "Lanjutkan",
    saving: "Menyimpan...",
    signOut: "Keluar",
    privacy: "Kebijakan Privasi"
  }
};

// The shop owner's own areas, and the pages a person may want to read before giving their details.
const OPEN_PAGES = ["/mimin", "/stockist", "/privacy", "/terms", "/returns", "/signed-out"];

// True while the person is signed in without a name or a WhatsApp number, on a page that asks for them.
export function useWelcomeNeeded(): boolean {
  const {data: session} = useSession();
  const pathname = usePathname() ?? "/";
  const user = session?.user;
  const missing = Boolean(user) && (user?.whatsapp === null || !user?.name?.trim());
  return missing && !OPEN_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`));
}

// The last step of creating an account, whichever way the person signed in. It has no close button: the
// choices are to fill it in or to sign out. Accounts made before this was required are asked once too.
export function WelcomeGate() {
  const needed = useWelcomeNeeded();
  const {data: session} = useSession();
  // Started again for each person, so nobody sees what the last one typed.
  return needed ? <WelcomeDialog key={session?.user?.id} /> : null;
}

function WelcomeDialog() {
  const {data: session, update} = useSession();
  const {locale, country} = useSitePreferences();
  const t = copy[locale];
  // Google gives us a name. It is filled in, and can be corrected.
  const [known] = useState(() => session?.user?.name?.trim() ?? "");
  const [name, setName] = useState(known);
  const [number, setNumber] = useState(session?.user?.whatsapp ?? "");
  const [errors, setErrors] = useState<{name?: string; number?: string; form?: string}>({});
  const [saving, setSaving] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const id = useId();

  // On a phone nothing is focused, so the keyboard does not cover the window before it has been read.
  useDialog(
    true,
    dialogRef,
    () => undefined,
    () => (window.matchMedia("(pointer: fine)").matches ? document.getElementById(`${id}-${known ? "number" : "name"}`) : null)
  );

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const phone = whatsappNumber(number);
    const fullName = name.trim();
    if (!phone || !fullName) {
      setErrors({name: fullName ? undefined : t.noName, number: phone ? undefined : t.invalid});
      document.getElementById(`${id}-${fullName ? "number" : "name"}`)?.focus();
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      const response = await fetch("/api/account", {method: "PATCH", headers: {"Content-Type": "application/json"}, body: JSON.stringify({name: fullName, phone})});
      if (!response.ok) throw new Error("not saved");
      await update();
    } catch {
      setErrors({form: t.failed});
    }
    setSaving(false);
  }

  return createPortal(
    <div className="nlc-overlay">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`} tabIndex={-1} className="nlc-dialog welcome-dialog">
        <div className="welcome-photo">
          <Image src="/images/natlovers-bags-4.webp" alt="" fill sizes="(max-width: 767px) 100vw, 480px" className="object-cover" priority />
        </div>
        <form onSubmit={save} noValidate className="welcome-body">
          <h2 id={`${id}-title`} className="nlc-title font-display">
            {known ? t.hello(known.split(/\s+/)[0]) : t.title}
          </h2>
          <p id={`${id}-text`} className="nlc-text">
            {t.text}
          </p>
          <label htmlFor={`${id}-name`} className="welcome-label">
            {t.name}
          </label>
          <input
            id={`${id}-name`}
            className="welcome-input"
            autoComplete="name"
            autoCapitalize="words"
            maxLength={120}
            required
            value={name}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? `${id}-name-error` : undefined}
            onChange={(event) => {
              setName(event.target.value);
              setErrors((current) => ({...current, name: undefined}));
            }}
          />
          {errors.name ? (
            <p id={`${id}-name-error`} role="alert" className="nlc-error">
              {errors.name}
            </p>
          ) : null}
          <label htmlFor={`${id}-number`} className="welcome-label">
            {t.number}
          </label>
          <PhoneInput
            id={`${id}-number`}
            value={number}
            country={country}
            onChange={(value) => {
              setNumber(value);
              setErrors((current) => ({...current, number: undefined}));
            }}
            required
          />
          {errors.number || errors.form ? (
            <p role="alert" className="nlc-error">
              {errors.number ?? errors.form}
            </p>
          ) : null}
          <button type="submit" disabled={saving} className="glass-btn-primary mt-6 w-full rounded-full px-6 py-3.5 text-base font-semibold text-sand-50 disabled:cursor-not-allowed disabled:opacity-50">
            {saving ? t.saving : t.save}
          </button>
          <p className="nlc-fine flex items-center justify-between">
            <a href="/privacy" target="_blank" rel="noopener noreferrer" className="nlc-link">
              {t.privacy}
            </a>
            <button type="button" className="nlc-link" onClick={() => signOut({callbackUrl: "/signed-out"})}>
              {t.signOut}
            </button>
          </p>
        </form>
      </div>
    </div>,
    document.body
  );
}
