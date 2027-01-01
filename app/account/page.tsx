"use client";

import {FormEvent, Suspense, useEffect, useRef, useState} from "react";
import Image from "next/image";
import Link from "next/link";
import type {Route} from "next";
import {useRouter, useSearchParams} from "next/navigation";
import {signOut, useSession} from "next-auth/react";
import {
  BadgeCheck,
  CircleHelp,
  CreditCard,
  Heart,
  LayoutDashboard,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  Settings,
  User
} from "lucide-react";
import {AddressesManager} from "@/components/addresses-manager";
import {OrderItemDetails} from "@/components/order-item-details";
import {AdminWidgetPicker} from "@/components/admin-widget-picker";
import {KpiCard} from "@/components/admin/kpi-card";
import {DaisyLoader} from "@/components/daisy-loader";
import {PhoneInput} from "@/components/phone-input";
import {useRefreshOnReturn} from "@/components/use-refresh-on-return";
import {useMoney} from "@/components/money";
import {useSitePreferences} from "@/components/site-preferences-provider";
import {useContact} from "@/components/use-contact";
import {phoneForInput} from "@/lib/contact";
import {whatsappLink} from "@/lib/studio-contact";
import {whatsappNumber} from "@/lib/whatsapp-number";
import {ThemeToggle} from "@/components/theme-toggle";
import {formatCurrency} from "@/lib/format";
import {unitPrice} from "@/lib/pricing";
import {DEFAULT_WIDGETS, WIDGET_CATALOG, WidgetKey} from "@/lib/admin-widgets";
import type {CustomerTelemetry} from "@/lib/customers";
import {LiveUpdates, useLiveTick} from "@/components/live-updates";
import type {DashboardStats} from "@/lib/dashboard-stats";
import {orderStatusLabels} from "@/lib/order-status";
import {CurrencyCode, Locale, currencies, currencySymbols, locales} from "@/lib/site";
import type {AdminProduct} from "@/lib/admin-products";
import type {OrderView} from "@/lib/orders";

type TabKey = "profile" | "orders" | "addresses" | "wishlist" | "payment" | "settings" | "help";

const tabs: {key: TabKey; label: string; icon: typeof User}[] = [
  {key: "profile", label: "Profile information", icon: User},
  {key: "orders", label: "Orders & purchases", icon: Package},
  {key: "addresses", label: "Addresses", icon: MapPin},
  {key: "wishlist", label: "Wishlist", icon: Heart},
  {key: "payment", label: "Payment methods", icon: CreditCard},
  {key: "settings", label: "Account settings", icon: Settings},
  {key: "help", label: "Help & support", icon: CircleHelp}
];

function tabFromParam(value: string | null): TabKey {
  return tabs.some((item) => item.key === value) ? (value as TabKey) : "profile";
}

type ProfileForm = {name: string; phone: string};

function EmptyState({title, body}: {title: string; body: string}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
      <h2 className="font-display text-2xl text-forest-900">{title}</h2>
      <p className="max-w-sm text-sm leading-6 text-forest-600">{body}</p>
    </div>
  );
}

// Renders whichever widgets this admin has pinned (see the Pinned overview
// widgets picker in Account settings) via the shared catalog in
// lib/admin-widgets.ts  -  every value is computed from the exact same live
// telemetry/stats queries the Customers CRM and main Dashboard pages use,
// nothing fabricated here. Only ever rendered when the API has already
// confirmed the viewer is an admin (see the isAdmin check in
// app/api/account/route.ts), so a regular customer's own profile never
// requests or sees business-wide numbers. Uses the same KpiCard the main
// admin dashboard's own KPI row uses, not a bespoke card style.
function AdminTelemetryRow({
  widgets,
  telemetry,
  stats
}: {
  widgets: WidgetKey[];
  telemetry: CustomerTelemetry;
  stats: DashboardStats;
}) {
  const {format} = useMoney();
  return (
    <div>
      <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-forest-500">Admin overview</p>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {widgets.map((key) => {
          const meta = WIDGET_CATALOG[key];
          const {value, subtext} = meta.getValue({telemetry, stats, money: format});
          return <KpiCard key={key} icon={meta.icon} iconTone={meta.iconTone} label={meta.label} value={value} subtext={subtext} loading={false} />;
        })}
      </div>
    </div>
  );
}

function AccountContent() {
  const contact = useContact();
  const {data: session, status, update: refreshSession} = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const {locale, currency, setLocale, setCurrency} = useSitePreferences();

  const tab = tabFromParam(searchParams.get("tab"));
  const [form, setForm] = useState<ProfileForm>({name: "", phone: ""});
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [orders, setOrders] = useState<OrderView[] | null>(null);
  const [wishlistProducts, setWishlistProducts] = useState<AdminProduct[] | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminTelemetry, setAdminTelemetry] = useState<CustomerTelemetry | null>(null);
  const [adminStats, setAdminStats] = useState<DashboardStats | null>(null);
  const [adminWidgets, setAdminWidgets] = useState<WidgetKey[]>(DEFAULT_WIDGETS);
  const tick = useLiveTick();
  // An admin's figures load again when something changes. The profile being edited below is left alone.
  useEffect(() => {
    if (!tick || !isAdmin) return;
    let cancelled = false;
    fetch("/api/account", {cache: "no-store"})
      .then((response) => (response.ok ? response.json() : null))
      .then((data: {adminTelemetry?: CustomerTelemetry | null; adminStats?: DashboardStats | null} | null) => {
        if (cancelled || !data?.adminTelemetry || !data.adminStats) return;
        setAdminTelemetry(data.adminTelemetry);
        setAdminStats(data.adminStats);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [tick, isAdmin]);
  // Bumps whenever the customer comes back to this tab, so orders and the
  // wishlist refetch and anything deleted or changed meanwhile is gone.
  const refreshTick = useRefreshOnReturn();

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/login");
    }
  }, [status, router]);

  useEffect(() => {
    if (status !== "authenticated") {
      return;
    }
    let cancelled = false;
    fetch("/api/account", {cache: "no-store"})
      .then((response) => (response.ok ? response.json() : null))
      .then(
        (
          data: {
            name: string | null;
            phone: string | null;
            isAdmin?: boolean;
            adminTelemetry?: CustomerTelemetry | null;
            adminStats?: DashboardStats | null;
            adminWidgets?: WidgetKey[] | null;
          } | null
        ) => {
          if (!cancelled && data) {
            setForm({name: data.name ?? "", phone: phoneForInput(data.phone)});
            setIsAdmin(Boolean(data.isAdmin));
            setAdminTelemetry(data.adminTelemetry ?? null);
            setAdminStats(data.adminStats ?? null);
            setAdminWidgets(data.adminWidgets && data.adminWidgets.length ? data.adminWidgets : DEFAULT_WIDGETS);
          }
        }
      )
      .catch(() => {
        // A network failure here just means the profile form starts empty
        //  -  .finally() below still flips `profileLoaded` either way, so
        // this only exists to stop the rejection from going unhandled.
      })
      .finally(() => {
        if (!cancelled) {
          setProfileLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [status]);

  useEffect(() => {
    if (status !== "authenticated" || tab !== "orders") {
      return;
    }
    let cancelled = false;
    fetch("/api/orders", {cache: "no-store"})
      .then((response) => (response.ok ? response.json() : {orders: []}))
      .then((data: {orders: OrderView[]}) => {
        if (!cancelled) {
          setOrders(Array.isArray(data.orders) ? data.orders : []);
        }
      })
      .catch(() => {
        // Keep whatever is already showing if a background refresh fails.
        if (!cancelled) {
          setOrders((current) => current ?? []);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [status, tab, refreshTick]);

  useEffect(() => {
    if (status !== "authenticated" || tab !== "wishlist") {
      return;
    }
    let cancelled = false;
    Promise.all([
      fetch("/api/wishlist", {cache: "no-store"}).then((response) => (response.ok ? response.json() : {slugs: []})),
      fetch("/api/admin/products", {cache: "no-store"}).then((response) => (response.ok ? response.json() : []))
    ])
      .then(([wishlist, allProducts]: [{slugs: string[]}, AdminProduct[]]) => {
        if (cancelled) {
          return;
        }
        const slugs = new Set(Array.isArray(wishlist.slugs) ? wishlist.slugs : []);
        setWishlistProducts(Array.isArray(allProducts) ? allProducts.filter((product) => slugs.has(product.slug)) : []);
      })
      .catch(() => {
        if (!cancelled) {
          setWishlistProducts((current) => current ?? []);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [status, tab, refreshTick]);

  const panel = useRef<HTMLDivElement>(null);
  function selectTab(key: TabKey) {
    router.replace(key === "profile" ? "/account" : `/account?tab=${key}`, {scroll: false});
    // On a phone what you chose is below the menu, so the page moves down to it.
    if (window.innerWidth < 1024) window.setTimeout(() => panel.current?.scrollIntoView({behavior: "smooth", block: "start"}), 60);
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setSaved(false);
    if (!whatsappNumber(form.phone)) {
      setSaveError("Please enter a valid WhatsApp number.");
      document.getElementById("profile-phone")?.focus();
      return;
    }
    setSaveError(null);
    setSaving(true);
    try {
      const response = await fetch("/api/account", {
        method: "PATCH",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(form)
      });
      if (response.ok) {
        setSaved(true);
        window.setTimeout(() => setSaved(false), 2500);
      } else {
        const data = await response.json().catch(() => null);
        setSaveError(data?.error ?? "Your changes were not saved. Please try again.");
      }
    } catch {
      setSaveError("Your changes were not saved. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  if (status === "loading" || (status === "authenticated" && !profileLoaded)) {
    return <DaisyLoader text="Loading your account..." />;
  }

  if (status !== "authenticated" || !session?.user) {
    return null;
  }

  const user = session.user;

  return (
    <main className="shell py-10 sm:py-14">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-forest-700">Account</p>
          <h1 className="mt-2 font-display text-4xl text-forest-900">My Profile</h1>
        </div>
        {isAdmin ? (
          <Link
            href="/mimin"
            className="glass-btn-primary flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-sand-50"
          >
            <LayoutDashboard className="h-4 w-4" />
            Admin Dashboard
          </Link>
        ) : null}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-8">
        <aside className="rounded-xl border border-[#e4d9c1] bg-white/60 p-3 lg:backdrop-blur-xl lg:sticky lg:top-24 lg:self-start">
          <div className="flex items-center gap-3 px-3 py-3">
            <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full bg-forest-900">
              {user.image ? (
                <Image src={user.image} alt="" fill sizes="44px" className="object-cover" />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-sm font-semibold uppercase text-sand-50">
                  {(user.name ?? user.email ?? "?").charAt(0)}
                </span>
              )}
            </div>
            <div className="min-w-0">
              <p className="flex items-center gap-1 truncate text-sm font-semibold text-forest-900">
                <span className="truncate">{user.name ?? "Natlovers collector"}</span>
                {isAdmin ? <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-[#2f5b2b]" aria-label="Verified admin" /> : null}
              </p>
              <p className="truncate text-xs text-forest-500">{user.email}</p>
            </div>
          </div>

          <div className="my-1 h-px bg-[#e4d9c1]" />

          <nav className="py-1">
            {tabs.map((item) => {
              const Icon = item.icon;
              const active = item.key === tab;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => selectTab(item.key)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors duration-150 ${
                    active ? "bg-forest-900 text-sand-50" : "text-forest-700 hover:bg-white"
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? "text-sand-50" : "text-forest-500"}`} />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="my-1 h-px bg-[#e4d9c1]" />

          <button
            type="button"
            onClick={() => signOut({callbackUrl: "/signed-out"})}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-[#a4402b] transition-colors duration-150 hover:bg-[#f7e9e2]"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </aside>

        <div ref={panel} className="scroll-mt-24 rounded-xl border border-[#e4d9c1] bg-white/60 p-4 sm:p-8 lg:backdrop-blur-xl">
          {tab === "profile" ? (
            <div className="space-y-8">
              {isAdmin && adminTelemetry && adminStats ? (
                <div>
                  <AdminTelemetryRow widgets={adminWidgets} telemetry={adminTelemetry} stats={adminStats} />
                  <LiveUpdates />
                </div>
              ) : null}

              <ThemeToggle />

              <div className="grid gap-8 lg:grid-cols-2">
                <form onSubmit={handleSave} noValidate className="space-y-6">
                  <h2 className="font-display text-2xl text-forest-900">Profile information</h2>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="space-y-1.5 text-sm text-forest-700">
                      <span className="text-xs font-medium uppercase tracking-[0.14em] text-forest-500">Full name</span>
                      <input
                        value={form.name}
                        onChange={(event) => setForm((current) => ({...current, name: event.target.value}))}
                        className="w-full rounded-lg border border-[#e4d9c1] bg-white px-4 py-3 text-forest-900 outline-none focus:border-forest-400"
                      />
                    </label>
                    <label className="space-y-1.5 text-sm text-forest-700">
                      <span className="text-xs font-medium uppercase tracking-[0.14em] text-forest-500">Email address</span>
                      <input
                        value={user.email ?? ""}
                        disabled
                        className="w-full cursor-not-allowed rounded-lg border border-[#e4d9c1] bg-[#f3ede0] px-4 py-3 text-forest-500"
                      />
                    </label>
                    <label htmlFor="profile-phone" className="space-y-1.5 text-sm text-forest-700 sm:col-span-2">
                      <span className="text-xs font-medium uppercase tracking-[0.14em] text-forest-500">WhatsApp number (required)</span>
                      <PhoneInput
                        id="profile-phone"
                        value={form.phone}
                        onChange={(value) => setForm((current) => ({...current, phone: value}))}
                        required
                      />
                    </label>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="submit"
                      disabled={saving}
                      className="glass-btn-primary rounded-full px-6 py-3 text-sm font-semibold text-sand-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {saving ? "Saving..." : "Save changes"}
                    </button>
                    {saved ? <span className="text-sm text-forest-600">Saved.</span> : null}
                    {saveError ? <span role="alert" className="text-sm text-[#a4402b]">{saveError}</span> : null}
                  </div>
                </form>

                <AddressesManager />
              </div>

            </div>
          ) : null}

          {tab === "orders" ? (
            orders === null ? (
              <DaisyLoader layout="section" text="Finding your orders..." />
            ) : orders.length === 0 ? (
              <EmptyState
                title="Orders & purchases"
                body="No orders yet. Pieces you order will show up here."
              />
            ) : (
              <div className="space-y-4">
                <h2 className="font-display text-2xl text-forest-900">Orders & purchases</h2>
                {orders.map((order) => (
                  <div key={order.id} className="rounded-xl border border-[#e4d9c1] bg-white/70 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-display text-lg text-forest-900">{order.orderRef}</p>
                      <span className="rounded-full border border-[#e4d9c1] bg-[#eee4cd] px-3 py-1 text-xs font-semibold uppercase tracking-[0.1em] text-forest-700">
                        {orderStatusLabels[order.status] ?? order.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-forest-500">
                      {new Date(order.createdAt).toLocaleDateString(undefined, {dateStyle: "medium"})}
                      {" · "}
                      <Link href={`/account/orders/${encodeURIComponent(order.orderRef)}` as Route} className="underline underline-offset-2">
                        View order
                      </Link>
                    </p>
                    <div className="mt-3 space-y-1.5 border-t border-[#e4d9c1] pt-3">
                      {order.items.map((item) => (
                        <div key={item.slug} className="text-sm text-forest-700">
                          <div className="flex items-center justify-between">
                            <span>
                              {item.name} <span className="text-forest-500">&times;{item.quantity}</span>
                            </span>
                            <span>
                              {order.currency === "USD"
                                ? formatCurrency(((item.priceUsdCents ?? 0) * item.quantity) / 100, "USD")
                                : formatCurrency(item.priceIdr * item.quantity, "IDR")}
                            </span>
                          </div>
                          <OrderItemDetails
                            config={item.config}
                            addons={item.addons}
                            currency={order.currency}
                            // Option amounts were saved in rupiah; a dollar order shows them in step with its own dollar price.
                            formatMoney={(amount) =>
                              order.currency === "USD" && item.priceUsdCents && item.priceIdr
                                ? formatCurrency(Math.max(1, Math.round((amount * item.priceUsdCents) / 100 / item.priceIdr)), "USD")
                                : formatCurrency(amount, "IDR")
                            }
                            className="text-forest-600"
                          />
                        </div>
                      ))}
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-[#e4d9c1] pt-3 text-sm font-semibold text-forest-900">
                      <span>Total</span>
                      <span>{order.currency === "USD" ? formatCurrency((order.totalUsdCents ?? 0) / 100, "USD") : formatCurrency(order.totalIdr, "IDR")}</span>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : null}

          {tab === "addresses" ? <AddressesManager /> : null}

          {tab === "wishlist" ? (
            wishlistProducts === null ? (
              <DaisyLoader layout="section" text="Gathering your wishlist..." />
            ) : wishlistProducts.length === 0 ? (
              <EmptyState
                title="Wishlist"
                body="Your wishlist is empty. Tap the heart on a piece in the catalogue to save it here."
              />
            ) : (
              <div>
                <h2 className="font-display text-2xl text-forest-900">Wishlist</h2>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  {wishlistProducts.map((product) => (
                    <Link
                      key={product.slug}
                      href={`/catalogue/${product.slug}`}
                      className="flex items-center gap-3 rounded-xl border border-[#e4d9c1] bg-white/70 p-3 transition-colors duration-150 hover:bg-white"
                    >
                      <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-[#eee4cd]">
                        {product.imageUrl ? (
                          <Image src={product.imageUrl} alt="" fill sizes="64px" className="object-cover" />
                        ) : null}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-display text-base text-forest-900">{product.name}</p>
                        <p className="text-sm text-forest-600">{formatCurrency(unitPrice(product, currency), currency)}</p>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )
          ) : null}

          {tab === "payment" ? (
            <EmptyState
              title="Payment methods"
              body="Natlovers doesn't store payment details. Every order is confirmed by bank transfer directly with the studio."
            />
          ) : null}

          {tab === "settings" ? (
            <div>
              <h2 className="font-display text-2xl text-forest-900">Account settings</h2>
              <p className="mt-3 max-w-lg text-sm leading-6 text-forest-600">
                Sign-in is passwordless. A one-time link is emailed to you, so there&rsquo;s no password to manage.
                Set your preferred language and currency below; they apply across the whole site.
              </p>
              <div className="mt-5 grid gap-4 sm:max-w-md sm:grid-cols-2">
                <label className="space-y-1.5 text-sm text-forest-700">
                  <span className="text-xs font-medium uppercase tracking-[0.14em] text-forest-500">Language</span>
                  <select
                    value={locale}
                    onChange={(event) => setLocale(event.target.value as Locale)}
                    className="w-full rounded-lg border border-[#e4d9c1] bg-white px-4 py-3 text-forest-900 outline-none focus:border-forest-400"
                  >
                    {locales.map((option) => (
                      <option key={option} value={option}>
                        {option === "en" ? "English" : "Bahasa"}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1.5 text-sm text-forest-700">
                  <span className="text-xs font-medium uppercase tracking-[0.14em] text-forest-500">Currency</span>
                  <select
                    value={currency}
                    onChange={(event) => setCurrency(event.target.value as CurrencyCode)}
                    className="w-full rounded-lg border border-[#e4d9c1] bg-white px-4 py-3 text-forest-900 outline-none focus:border-forest-400"
                  >
                    {currencies.map((option) => (
                      <option key={option} value={option}>
                        {option} ({currencySymbols[option].trim()})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="mt-8 border-t border-[#e4d9c1] pt-8">
                <ThemeToggle />
              </div>

              {isAdmin ? (
                <div className="mt-8 border-t border-[#e4d9c1] pt-8">
                  <AdminWidgetPicker initialWidgets={adminWidgets} onSaved={setAdminWidgets} />
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === "help" ? (
            <div>
              <h2 className="font-display text-2xl text-forest-900">Help & support</h2>
              <div className="mt-5 space-y-3 text-sm text-forest-700">
                <Link href={`mailto:${contact.email}` as Route} className="flex items-center gap-2 hover:text-forest-900">
                  <Mail className="h-4 w-4" /> {contact.email}
                </Link>
                {contact.whatsapp.map((entry) => (
                  <Link key={entry.number} href={whatsappLink(entry.number) as Route} className="flex items-center gap-2 hover:text-forest-900">
                    <MessageCircle className="h-4 w-4" /> {entry.name}: {entry.number}
                  </Link>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </main>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<DaisyLoader text="Loading your account..." />}>
      <AccountContent />
    </Suspense>
  );
}
