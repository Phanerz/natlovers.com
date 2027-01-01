"use client";

import {useLiveTick} from "@/components/live-updates";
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
  Plus,
  Receipt,
  ShoppingBag,
  Store,
  UserRound,
  Users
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
    <div className="mt-3">
      <button
        type="button"
        onClick={() => onToggle(id)}
        aria-expanded={open}
        aria-controls={`admin-section-${id}`}
        className="admin-group"
      >
        <span className="flex-1">{label}</span>
        {!open && badge ? <CountBadge count={badge} /> : null}
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${open ? "rotate-180" : ""}`}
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

// The page you are on is a raised drop of glass, the same as in the stockist portal's menu.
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
      aria-current={active ? "page" : undefined}
      className={`admin-link ${active ? "glass-chosen" : ""}`}
    >
      <Icon aria-hidden />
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
      title={label}
      className={`admin-plus glass-icon-btn ${active ? "glass-chosen" : ""}`}
    >
      <Plus className="h-[1.125rem] w-[1.125rem]" strokeWidth={2.25} aria-hidden />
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
  const tick = useLiveTick();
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
  }, [tick]);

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
    if (isManage) return selectedType ? `Products · ${selectedType.charAt(0).toUpperCase()}${selectedType.slice(1)}` : "Products";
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
    if (pathname === "/mimin/outlets") return "Outlets";
    if (pathname === "/mimin/add-ons") return "Add-ons";
    if (pathname === "/mimin/orders") return "Orders";
    if (pathname === "/mimin/sales") return "Sales";
    if (pathname?.startsWith("/mimin/customers")) return "Customers";
    if (pathname === "/mimin/activity") return "Activity";
    return "Admin";
  })();

  return (
    <aside className="admin-side">
      <button
        type="button"
        onClick={() => setMenuOpen((value) => !value)}
        aria-expanded={menuOpen}
        aria-controls="admin-nav-body"
        className="flex w-full items-center gap-3 px-4 py-3 text-left active:opacity-70 lg:hidden"
      >
        <Menu className="h-5 w-5 shrink-0 text-forest-700" aria-hidden />
        <span className="min-w-0 flex-1">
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
      <div>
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
          Stockist portal
        </NavLink>
        <NavLink href="/mimin/customers" active={pathname?.startsWith("/mimin/customers") ?? false} icon={Users}>
          Customers
        </NavLink>
      </Section>

      <Section id="products" label="Products" open={Boolean(open.products)} onToggle={toggleSection}>
        <NavLinkWithAdd href="/mimin?tab=manage" active={isManage || isEdit} icon={ShoppingBag} add={{href: "/mimin?tab=add", active: isAdd, label: "Add product"}}>
          Products
        </NavLinkWithAdd>
        <NavLink href="/mimin/add-ons" active={pathname === "/mimin/add-ons"} icon={PawPrint}>
          Add-ons
        </NavLink>
        <NavLinkWithAdd
          href="/mimin?tab=manage-body-shapes"
          active={isManageBodyShapes}
          icon={Boxes}
          add={{href: "/mimin?tab=add-body-shape", active: isAddBodyShape, label: "Add body shape"}}
        >
          Body shapes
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
          Hero cards
        </NavLinkWithAdd>
        <NavLink href="/mimin?tab=hero-photos" active={isHeroPhotos} icon={ImageIcon}>
          Home photographs
        </NavLink>
        <NavLink href="/mimin?tab=banners" active={isBanners} icon={Newspaper}>
          Editorial banners
        </NavLink>
        <NavLink href="/mimin?tab=designer-card" active={isDesignerCard} icon={UserRound}>
          Anita Yan card
        </NavLink>
        <NavLink href="/mimin/outlets" active={pathname === "/mimin/outlets"} icon={MapPin}>
          Outlets
        </NavLink>
        <NavLink href="/mimin?tab=contact" active={isContact} icon={Mail}>
          Contact details
        </NavLink>
      </Section>

      <Section id="activity" label="Live activity" open={Boolean(open.activity)} onToggle={toggleSection}>
        {open.activity ? <ActivityFeed variant="compact" limit={6} /> : null}
        <Link
          href={"/mimin/activity" as Route}
          className="flex min-h-10 items-center px-3 text-[13px] font-medium text-forest-600 hover:text-forest-900"
        >
          See all activity
        </Link>
      </Section>

      <div className="mt-4 border-t border-[#d9cfc0] pt-4">
        <button type="button" onClick={() => signOut({callbackUrl: "/mimin"})} className="admin-link text-left">
          <LogOut aria-hidden />
          Sign out
        </button>
      </div>
      </div>
      </div>
    </aside>
  );
}
