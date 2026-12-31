"use client";

import Link from "next/link";
import type {Route} from "next";
import {usePathname, useSearchParams} from "next/navigation";
import {useEffect, useState} from "react";
import {signOut} from "next-auth/react";
import {
  Boxes,
  ChevronDown,
  ClipboardList,
  GalleryHorizontal,
  Gauge,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Mail,
  MapPin,
  Menu,
  Newspaper,
  PawPrint,
  PlusCircle,
  Receipt,
  ShoppingBag,
  Store,
  UserRound,
  Users,
  Warehouse
} from "lucide-react";
import {ActivityFeed} from "./activity-feed";

// Four sections, each opening and closing on its own. Sales starts open because it is used every
// day; the section of the page you are on always opens. What you open or close is remembered on
// this device.
type SectionKey = "sales" | "products" | "website" | "activity";
type OpenSections = Partial<Record<SectionKey, boolean>>;

const STORAGE_KEY = "nl-admin-sections";

function savedSections(): OpenSections {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}");
    return saved && typeof saved === "object" ? (saved as OpenSections) : {};
  } catch {
    return {};
  }
}

function CountBadge({count}: {count: number}) {
  return (
    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#a4402b] px-1.5 text-[11px] font-semibold text-white">
      {count}
    </span>
  );
}

function Section({
  id,
  label,
  open,
  onToggle,
  badge = null,
  children
}: {
  id: SectionKey;
  label: string;
  open: boolean;
  onToggle: (id: SectionKey) => void;
  badge?: number | null;
  children: React.ReactNode;
}) {
  return (
    <div className="border-b border-[#d9cfc0] py-1.5">
      <button
        type="button"
        onClick={() => onToggle(id)}
        aria-expanded={open}
        aria-controls={`admin-section-${id}`}
        className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left transition-colors duration-150 hover:bg-[#eee7d8] active:opacity-70"
      >
        <span className="flex-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#2e2e28]">{label}</span>
        {!open && badge ? <CountBadge count={badge} /> : null}
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[#5c5c50] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${open ? "rotate-180" : ""}`}
        />
      </button>
      {/* inert: links in a closed section can't be reached with the keyboard. */}
      <div
        id={`admin-section-${id}`}
        inert={!open}
        className={`grid transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="space-y-0.5 pb-1.5 pt-1">{children}</div>
        </div>
      </div>
    </div>
  );
}

// Active state uses a flat solid dark fill (.flat-nav-active) rather than
// the site's glass treatment  -  per DESIGN.md, glass is reserved for primary
// buttons/CTAs and explicitly-marked featured cards, and admin nav doesn't
// qualify as either.
function NavLink({
  href,
  active,
  icon: Icon,
  badge = null,
  children
}: {
  href: Route;
  active: boolean;
  icon: typeof LayoutDashboard;
  badge?: number | null;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={`button-lift flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13.5px] font-medium transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        active
          ? "flat-nav-active text-sand-50"
          : "text-[#3c3c34] hover:-translate-y-px hover:bg-[#eee7d8] hover:text-[#344332] hover:shadow-[0_4px_12px_rgba(0,0,0,0.06)]"
      }`}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1">{children}</span>
      {badge ? <CountBadge count={badge} /> : null}
    </Link>
  );
}

function AddLink({href, active, label}: {href: Route; active: boolean; label: string}) {
  return (
    <Link
      href={href}
      aria-label={label}
      className={`icon-button button-lift flex aspect-square h-8 w-8 shrink-0 items-center justify-center rounded-full transition-transform duration-200 active:scale-90 ${
        active
          ? "flat-nav-active text-sand-50"
          : "border border-[#d4c5ab] bg-[#fffaf1] text-[#5c5c50] hover:text-[#344332]"
      }`}
    >
      <PlusCircle className="h-4 w-4" />
    </Link>
  );
}

// A page with a plus beside it, for adding a new one.
function NavLinkWithAdd({add, ...link}: React.ComponentProps<typeof NavLink> & {add: React.ComponentProps<typeof AddLink>}) {
  return (
    <div className="flex items-center gap-1">
      <div className="min-w-0 flex-1">
        <NavLink {...link} />
      </div>
      <AddLink {...add} />
    </div>
  );
}

export function AdminSidebar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [ordersAwaiting, setOrdersAwaiting] = useState<number | null>(null);
  // Phones and tablets: the menu folds into one bar above the page, so the page itself is
  // what you see first. It closes again whenever you move to another page.
  const [menuOpen, setMenuOpen] = useState(false);
  const navKey = `${pathname}?${searchParams.toString()}`;
  useEffect(() => {
    setMenuOpen(false);
  }, [navKey]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/sidebar-badges", {cache: "no-store"})
      .then((response) => (response.ok ? response.json() : null))
      .then((data: {ordersAwaitingTransfer?: number} | null) => {
        if (!cancelled && data) {
          setOrdersAwaiting(data.ordersAwaitingTransfer ?? null);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const tab = searchParams.get("tab");
  const selectedType = searchParams.get("type");
  const onDashboardRoute = pathname === "/mimin";
  const isDashboardHome = onDashboardRoute && !tab;
  const isManage = onDashboardRoute && tab === "manage";
  const isEdit = onDashboardRoute && tab === "edit";
  const isAdd = onDashboardRoute && tab === "add";
  const isManageHero = onDashboardRoute && tab === "manage-hero-cards";
  const isAddHero = onDashboardRoute && tab === "add-hero-card";
  const isBanners = onDashboardRoute && tab === "banners";
  const isHeroPhotos = onDashboardRoute && tab === "hero-photos";
  const isDesignerCard = onDashboardRoute && tab === "designer-card";
  const isContact = onDashboardRoute && tab === "contact";
  const isManageBodyShapes = onDashboardRoute && (tab === "manage-body-shapes" || tab === "edit-body-shape");
  const isAddBodyShape = onDashboardRoute && tab === "add-body-shape";

  const currentSection: SectionKey | null = !onDashboardRoute
    ? pathname === "/mimin/activity"
      ? "activity"
      : pathname === "/mimin/orders" || pathname === "/mimin/sales" || pathname?.startsWith("/mimin/customers")
        ? "sales"
        : pathname === "/mimin/outlets"
          ? "website"
          : "products"
    : isManage || isEdit || isAdd || isManageBodyShapes || isAddBodyShape
      ? "products"
      : isManageHero || isAddHero || isHeroPhotos || isDesignerCard || isBanners || isContact
        ? "website"
        : null;

  const [open, setOpen] = useState<OpenSections>({sales: true});
  useEffect(() => {
    setOpen((now) => ({...now, ...savedSections()}));
  }, []);
  useEffect(() => {
    if (currentSection) setOpen((now) => ({...now, [currentSection]: true}));
  }, [currentSection]);

  function toggleSection(id: SectionKey) {
    const next = !open[id];
    setOpen((now) => ({...now, [id]: next}));
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({...savedSections(), [id]: next}));
    } catch {
      // Private browsing: it still opens and closes, it just isn't remembered.
    }
  }

  const currentLabel = (() => {
    if (isDashboardHome) return "Dashboard";
    if (isAdd) return "Add product";
    if (isManage) return selectedType ? `Products · ${selectedType.charAt(0).toUpperCase()}${selectedType.slice(1)}` : "All products";
    if (isEdit) return "Edit product";
    if (isManageHero) return "Hero cards";
    if (isAddHero) return "Add hero card";
    if (isHeroPhotos) return "Home photographs";
    if (isDesignerCard) return "Anita Yan card";
    if (isContact) return "Contact details";
    if (isBanners) return "Editorial banners";
    if (isManageBodyShapes) return "Body shapes";
    if (isAddBodyShape) return "Add body shape";
    if (pathname === "/mimin/atelier") return "Atelier";
    if (pathname === "/mimin/stock") return "Stock & inventory";
    if (pathname === "/mimin/outlets") return "Outlets";
    if (pathname === "/mimin/add-ons") return "Add-ons";
    if (pathname === "/mimin/orders") return "Orders";
    if (pathname === "/mimin/sales") return "Sales";
    if (pathname?.startsWith("/mimin/customers")) return "Customers";
    if (pathname === "/mimin/activity") return "Activity";
    return "Admin";
  })();

  return (
    <aside className="admin-nav w-full shrink-0 rounded-2xl border border-[#d4c5ab] bg-[#fffaf1] lg:w-64 lg:rounded-xl lg:p-4">
      <button
        type="button"
        onClick={() => setMenuOpen((value) => !value)}
        aria-expanded={menuOpen}
        aria-controls="admin-nav-body"
        className="flex w-full items-center gap-3 px-4 py-3 text-left active:opacity-70 lg:hidden"
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#eee7d8] text-[#344332]">
          <Menu className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[10px] font-semibold uppercase tracking-[0.2em] text-[#6b6b5f]">Admin</span>
          <span className="block truncate text-[15px] font-medium text-[#2e2e28]">{currentLabel}</span>
        </span>
        {ordersAwaiting ? <CountBadge count={ordersAwaiting} /> : null}
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[#5c5c50] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${menuOpen ? "rotate-180" : ""}`}
        />
      </button>
      <div
        id="admin-nav-body"
        className={`admin-nav__body grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] lg:grid-rows-[1fr] ${
          menuOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        }`}
      >
      <div className={`min-h-0 overflow-hidden px-4 transition-opacity duration-200 lg:overflow-visible lg:px-0 lg:opacity-100 ${menuOpen ? "pb-4 opacity-100" : "opacity-0"}`}>
      <div className="border-b border-[#d9cfc0] pb-3 pt-1 lg:pt-0">
        <NavLink href="/mimin" active={isDashboardHome} icon={LayoutDashboard}>
          Dashboard
        </NavLink>
      </div>

      <Section id="sales" label="Sales" open={Boolean(open.sales)} onToggle={toggleSection} badge={ordersAwaiting}>
        <NavLink href="/mimin/orders" active={pathname === "/mimin/orders"} icon={Receipt} badge={ordersAwaiting}>
          Orders
        </NavLink>
        <NavLink href={"/mimin/sales" as Route} active={pathname === "/mimin/sales"} icon={ClipboardList}>
          Sales
        </NavLink>
        <NavLink href={"/stockist" as Route} active={false} icon={Store}>
          Stockist Portal
        </NavLink>
        <NavLink href="/mimin/customers" active={pathname?.startsWith("/mimin/customers") ?? false} icon={Users}>
          Customers
        </NavLink>
      </Section>

      <Section id="products" label="Products" open={Boolean(open.products)} onToggle={toggleSection}>
        <NavLinkWithAdd href="/mimin?tab=manage" active={isManage || isEdit} icon={ShoppingBag} add={{href: "/mimin?tab=add", active: isAdd, label: "Add product"}}>
          All Products
        </NavLinkWithAdd>
        <NavLink href="/mimin/stock" active={pathname === "/mimin/stock"} icon={Warehouse}>
          Stock &amp; Inventory
        </NavLink>
        <NavLink href="/mimin/add-ons" active={pathname === "/mimin/add-ons"} icon={PawPrint}>
          Add-ons
        </NavLink>
        <NavLinkWithAdd
          href="/mimin?tab=manage-body-shapes"
          active={isManageBodyShapes}
          icon={Boxes}
          add={{href: "/mimin?tab=add-body-shape", active: isAddBodyShape, label: "Add body shape"}}
        >
          Body Shapes
        </NavLinkWithAdd>
        <NavLink href={"/mimin/atelier" as Route} active={pathname === "/mimin/atelier"} icon={Gauge}>
          Atelier
        </NavLink>
      </Section>

      <Section id="website" label="Website" open={Boolean(open.website)} onToggle={toggleSection}>
        <NavLinkWithAdd
          href="/mimin?tab=manage-hero-cards"
          active={isManageHero}
          icon={GalleryHorizontal}
          add={{href: "/mimin?tab=add-hero-card", active: isAddHero, label: "Add hero card"}}
        >
          Hero Cards
        </NavLinkWithAdd>
        <NavLink href="/mimin?tab=hero-photos" active={isHeroPhotos} icon={ImageIcon}>
          Home Photographs
        </NavLink>
        <NavLink href="/mimin?tab=banners" active={isBanners} icon={Newspaper}>
          Editorial Banners
        </NavLink>
        <NavLink href="/mimin?tab=designer-card" active={isDesignerCard} icon={UserRound}>
          Anita Yan Card
        </NavLink>
        <NavLink href="/mimin/outlets" active={pathname === "/mimin/outlets"} icon={MapPin}>
          Outlets
        </NavLink>
        <NavLink href="/mimin?tab=contact" active={isContact} icon={Mail}>
          Contact Details
        </NavLink>
      </Section>

      <Section id="activity" label="Live activity" open={Boolean(open.activity)} onToggle={toggleSection}>
        {open.activity ? <ActivityFeed variant="compact" limit={6} /> : null}
        <Link
          href={"/mimin/activity" as Route}
          className="flex min-h-10 items-center justify-center text-[12px] font-medium text-[#6b6b5f] underline underline-offset-2 hover:text-[#344332]"
        >
          See all activity
        </Link>
      </Section>

      <div className="pt-3">
        <button
          type="button"
          onClick={() => signOut({callbackUrl: "/mimin"})}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13.5px] font-medium text-[#8a4a3a] transition-colors duration-150 hover:bg-[#f7e9e2]"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          Sign out
        </button>
      </div>
      </div>
      </div>
    </aside>
  );
}
