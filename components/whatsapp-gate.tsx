"use client";

import {FormEvent, useEffect, useId, useRef, useState} from "react";
import {createPortal} from "react-dom";
import {MessageCircle} from "lucide-react";
import {signOut, useSession} from "next-auth/react";
import {usePathname} from "next/navigation";
import {useDialog} from "@/components/consent/use-dialog";
import {PhoneInput} from "@/components/phone-input";
import {useSitePreferences} from "@/components/site-preferences-provider";
import {whatsappNumber} from "@/lib/whatsapp-number";

const copy = {
  en: {
    title: "Your WhatsApp number",
    text: "A WhatsApp number is required to complete your account and to place an order. We use it to contact you about your orders.",
    label: "WhatsApp number",
    invalid: "Please enter a valid WhatsApp number for the country you have chosen.",
    failed: "Your number was not saved. Please try again.",
    save: "Save and continue",
    saving: "Saving...",
    signOut: "Sign out",
    privacy: "Privacy Policy"
  },
  id: {
    title: "Nomor WhatsApp Anda",
    text: "Nomor WhatsApp wajib diisi untuk melengkapi akun dan membuat pesanan. Kami memakainya untuk menghubungi Anda tentang pesanan Anda.",
    label: "Nomor WhatsApp",
    invalid: "Mohon isi nomor WhatsApp yang benar untuk negara yang Anda pilih.",
    failed: "Nomor Anda belum tersimpan. Silakan coba lagi.",
    save: "Simpan dan lanjutkan",
    saving: "Menyimpan...",
    signOut: "Keluar",
    privacy: "Kebijakan Privasi"
  }
};

// The shop owner's own areas, and the pages a person may want to read before giving a number.
const OPEN_PAGES = ["/mimin", "/stockist", "/privacy", "/terms", "/returns", "/signed-out"];

// True while the person is signed in without a WhatsApp number, on a page that asks for it.
export function useWhatsAppNeeded(): boolean {
  const {data: session} = useSession();
  const pathname = usePathname() ?? "/";
  return session?.user?.whatsapp === null && !OPEN_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`));
}

// The last step of creating an account, whichever way the person signed in. It has no close button: the
// choices are to give a number or to sign out. Accounts made before this was required are asked once too.
export function WhatsAppGate() {
  const needed = useWhatsAppNeeded();
  const {update} = useSession();
  const {locale, country} = useSitePreferences();
  const t = copy[locale];
  const [number, setNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const id = useId();

  useDialog(needed, dialogRef, () => undefined);
  useEffect(() => {
    if (!needed || !window.matchMedia("(pointer: fine)").matches) return;
    const timer = window.setTimeout(() => document.getElementById(`${id}-number`)?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [needed, id]);

  if (!needed) return null;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const phone = whatsappNumber(number);
    if (!phone) {
      setError(t.invalid);
      document.getElementById(`${id}-number`)?.focus();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/account", {method: "PATCH", headers: {"Content-Type": "application/json"}, body: JSON.stringify({phone})});
      if (!response.ok) throw new Error("not saved");
      await update();
    } catch {
      setError(t.failed);
    }
    setSaving(false);
  }

  return createPortal(
    <div className="nlc-overlay">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`} tabIndex={-1} className="nlc-dialog">
        <span className="nlc-icon" aria-hidden>
          <MessageCircle className="h-6 w-6" strokeWidth={1.6} />
        </span>
        <h2 id={`${id}-title`} className="nlc-title font-display">
          {t.title}
        </h2>
        <p id={`${id}-text`} className="nlc-text">
          {t.text}
        </p>
        <form onSubmit={save} noValidate className="mt-5 text-left">
          <label htmlFor={`${id}-number`} className="nlc-label">
            {t.label}
          </label>
          <PhoneInput
            id={`${id}-number`}
            value={number}
            country={country}
            onChange={(value) => {
              setNumber(value);
              setError(null);
            }}
            required
          />
          {error ? (
            <p role="alert" className="nlc-error">
              {error}
            </p>
          ) : null}
          <button type="submit" className="nlc-primary nlc-primary--wide" disabled={saving}>
            {saving ? t.saving : t.save}
          </button>
        </form>
        <p className="nlc-fine flex items-center justify-center gap-5">
          <a href="/privacy" target="_blank" rel="noopener noreferrer" className="nlc-link">
            {t.privacy}
          </a>
          <button type="button" className="nlc-link" onClick={() => signOut({callbackUrl: "/signed-out"})}>
            {t.signOut}
          </button>
        </p>
      </div>
    </div>,
    document.body
  );
}
