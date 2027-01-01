"use client";

import {createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState} from "react";
import {usePathname, useRouter} from "next/navigation";
import {useSession} from "next-auth/react";
import {choosablePhotos, selectionExtras} from "@/lib/product-options";
import type {ProductCard as ProductCardType} from "@/lib/data";
import {CurrencyCode, Locale} from "@/lib/site";
import {lineUnitPrice} from "@/lib/pricing";
import type {AdminProduct} from "@/lib/admin-products";
import type {CartConfig} from "@/lib/cart";
import {checkPerOrder, checkStock, isReadyToShip, productMaxPerOrder, readyAvailable, type LimitLine, type LimitViolation} from "@/lib/atelier-limits";

// What the storefront may know about the atelier limits: never a count, only whether the month is full.
export type Availability = {
  piecesMonthFull: boolean;
  nextMonth: number;
  piecesMaxPerOrder: number;
  extrasMaxPerOrder: number;
  wholesaleContactUrl: string | null;
};

export type LimitHit = {violation: LimitViolation; nextMonth: number};

type CartItem = {
  slug: string;
  quantity: number;
  config: CartConfig | null;
};

type CheckoutDraft = {
  items: CartItem[];
  direct?: boolean;
} | null;

type StorefrontContextValue = {
  products: ProductCardType[];
  cartItems: CartItem[];
  cabinetOpen: boolean;
  previewSlug: string | null;
  checkoutDraft: CheckoutDraft;
  getProducts: (locale?: Locale) => ProductCardType[];
  resolveProduct: (slug: string, locale?: Locale) => ProductCardType | undefined;
  addToCart: (slug: string, quantity?: number, config?: CartConfig | null) => void;
  removeFromCart: (slug: string) => void;
  updateQuantity: (slug: string, quantity: number) => void;
  clearCart: () => void;
  openCabinet: () => void;
  closeCabinet: () => void;
  openPreview: (slug: string) => void;
  closePreview: () => void;
  startBankTransferForProduct: (slug: string) => void;
  startBankTransferForCart: () => void;
  clearCheckoutDraft: () => void;
  getCartSubtotal: (currency: CurrencyCode) => number;
  availability: Availability | null;
  // The last limit the customer ran into, in the bag or on a product page. Quiet and factual.
  limitHit: LimitHit | null;
  dismissLimitHit: () => void;
  // The most of this product one order can hold, as far as the browser knows. The server decides.
  maxFor: (slug: string) => number | null;
};

const StorefrontContext = createContext<StorefrontContextValue | null>(null);

// The real catalogue (from /api/admin/products) is mapped onto the same
// shape the cart drawer, search modal, and quick-preview panel already
// render (title/story/imageUrl/materials as string[]) so none of that JSX
// needed to change  -  only where the data comes from did.
function toProductCard(product: AdminProduct): ProductCardType {
  return {
    slug: product.slug,
    title: product.name,
    description: product.shortDescription ?? "",
    priceIdr: product.priceIdr,
    priceUsdCents: product.priceUsdCents,
    imageUrl: product.images[0] ?? product.imageUrl,
    story: product.shortDescription ?? "",
    materials: product.materials,
    collection: "bags",
    customisation: product.customisation ?? null,
    images: product.images,
    capGroup: product.capGroup,
    maxPerOrder: product.maxPerOrder,
    leadTimeWeeksMin: product.leadTimeWeeksMin,
    leadTimeWeeksMax: product.leadTimeWeeksMax,
    fulfilmentType: product.fulfilmentType,
    stock: product.stock,
    dispatchNote: product.dispatchNote
  };
}

export function StorefrontProvider({children}: {children: ReactNode}) {
  const {status} = useSession();
  const router = useRouter();
  const pathname = usePathname();

  const [products, setProducts] = useState<ProductCardType[]>([]);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [cabinetOpen, setCabinetOpen] = useState(false);
  const [previewSlug, setPreviewSlug] = useState<string | null>(null);
  const [checkoutDraft, setCheckoutDraft] = useState<CheckoutDraft>(null);
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [limitHit, setLimitHit] = useState<LimitHit | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/atelier/status", {cache: "no-store"})
      .then((response) => (response.ok ? response.json() : null))
      .then((data: Availability | null) => {
        if (!cancelled && data) setAvailability(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [cabinetOpen]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/products")
      .then((response) => (response.ok ? response.json() : []))
      .then((data: unknown) => {
        if (!cancelled && Array.isArray(data)) {
          setProducts((data as AdminProduct[]).map(toProductCard));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Cart lives in Postgres per account, not localStorage  -  it's hydrated
  // here whenever sign-in state changes, and cleared locally on sign-out so
  // the drawer doesn't keep showing the previous account's items.
  useEffect(() => {
    if (status !== "authenticated") {
      if (status === "unauthenticated") {
        setCartItems([]);
      }
      return;
    }
    let cancelled = false;
    fetch("/api/cart", {cache: "no-store"})
      .then((response) => (response.ok ? response.json() : {items: []}))
      .then((data: {items: CartItem[]}) => {
        if (!cancelled) {
          setCartItems(Array.isArray(data.items) ? data.items : []);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [status]);

  // config is omitted from the request entirely (not sent as null) unless
  // the caller explicitly passes one  -  the API route treats "field absent"
  // as "leave whatever's already stored," which is what a plain quantity
  // bump from the cart drawer needs.
  const persistQuantity = useCallback((slug: string, quantity: number, config?: CartConfig | null) => {
    fetch("/api/cart", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify(config !== undefined ? {slug, quantity, config} : {slug, quantity})
    })
      .then(async (response) => {
        if (response.status !== 409) return;
        // The server refused: put the bag back as the server has it, and say which rule was hit.
        const payload = (await response.json().catch(() => null)) as {error?: string; violation?: LimitViolation; nextMonth?: number; items?: CartItem[]} | null;
        if (payload?.error === "limit" && payload.violation) {
          if (Array.isArray(payload.items)) setCartItems(payload.items);
          setLimitHit({violation: payload.violation, nextMonth: payload.nextMonth ?? 1});
        }
      })
      .catch(() => undefined);
  }, []);

  // The browser early check, so the bag answers at once. It mirrors the server rules and is never
  // the last word: the server checks every change again.
  function checkLocally(nextItems: CartItem[]): LimitHit | null {
    if (!availability) return null;
    const limits = {
      piecesMonthlyCap: 0,
      piecesMaxPerOrder: availability.piecesMaxPerOrder,
      extrasMaxPerOrder: availability.extrasMaxPerOrder,
      extrasMonthlyCap: null
    };
    const lines: LimitLine[] = [];
    for (const item of nextItems) {
      const product = products.find((entry) => entry.slug === item.slug);
      if (!product) continue;
      const group = product.capGroup ?? "PIECES";
      lines.push({
        slug: item.slug,
        quantity: item.quantity,
        group,
        maxPerOrder: productMaxPerOrder({maxPerOrder: product.maxPerOrder}, group, limits),
        addonCount: item.config?.addons?.length ?? 0,
        ...(isReadyToShip(product.fulfilmentType) ? {ready: true, available: readyAvailable(product.stock)} : {})
      });
    }
    const violation = checkPerOrder(lines, limits) ?? checkStock(lines);
    return violation ? {violation, nextMonth: availability.nextMonth} : null;
  }

  function maxFor(slug: string): number | null {
    const product = products.find((entry) => entry.slug === slug);
    if (!product || !availability) return null;
    const group = product.capGroup ?? "PIECES";
    return productMaxPerOrder({maxPerOrder: product.maxPerOrder}, group, {
      piecesMonthlyCap: 0,
      piecesMaxPerOrder: availability.piecesMaxPerOrder,
      extrasMaxPerOrder: availability.extrasMaxPerOrder,
      extrasMonthlyCap: null
    });
  }

  function getProducts() {
    return products;
  }

  function resolveProduct(slug: string) {
    return products.find((product) => product.slug === slug);
  }

  // A product whose photo has to be chosen goes to its own page for that, whatever button was pressed.
  function sendToChoosePhoto(slug: string, config: CartConfig | null | undefined): boolean {
    const product = products.find((entry) => entry.slug === slug);
    const photos = choosablePhotos(product?.customisation, product?.images ?? []);
    if (!photos || (config?.photo && photos.includes(config.photo.url))) return false;
    setCheckoutDraft(null);
    setCabinetOpen(false);
    router.push(`/catalogue/${slug}#choose-photo`);
    return true;
  }

  function addToCart(slug: string, quantity = 1, config?: CartConfig | null) {
    if (status !== "authenticated") {
      router.push(`/login?callbackUrl=${encodeURIComponent(pathname || "/")}`);
      return;
    }

    const existing = cartItems.find((item) => item.slug === slug);
    const nextQuantity = (existing?.quantity ?? 0) + quantity;
    // A config passed explicitly (adding from the product page) replaces
    // whatever the line already had; re-adding with none leaves it as-is.
    const nextConfig = config !== undefined ? config : (existing?.config ?? null);
    if (sendToChoosePhoto(slug, nextConfig)) return;

    const nextItems = existing
      ? cartItems.map((item) => (item.slug === slug ? {...item, quantity: nextQuantity, config: nextConfig} : item))
      : [...cartItems, {slug, quantity: nextQuantity, config: nextConfig}];
    const product = products.find((entry) => entry.slug === slug);
    if (availability?.piecesMonthFull && (product?.capGroup ?? "PIECES") === "PIECES" && !isReadyToShip(product?.fulfilmentType)) {
      setLimitHit({violation: {code: "month_full", group: "PIECES", remaining: 0}, nextMonth: availability.nextMonth});
      return;
    }
    const hit = checkLocally(nextItems);
    if (hit) {
      setLimitHit(hit);
      setCabinetOpen(true);
      return;
    }
    setLimitHit(null);

    setCartItems((current) =>
      existing
        ? current.map((item) => (item.slug === slug ? {...item, quantity: nextQuantity, config: nextConfig} : item))
        : [...current, {slug, quantity: nextQuantity, config: nextConfig}]
    );
    setCabinetOpen(true);
    persistQuantity(slug, nextQuantity, config !== undefined ? config : undefined);
  }

  function updateQuantity(slug: string, quantity: number) {
    if (quantity <= 0) {
      removeFromCart(slug);
      return;
    }

    const current = cartItems.find((item) => item.slug === slug);
    if (current && quantity > current.quantity) {
      const hit = checkLocally(cartItems.map((item) => (item.slug === slug ? {...item, quantity} : item)));
      if (hit) {
        setLimitHit(hit);
        return;
      }
    }
    setLimitHit(null);
    setCartItems((items) => items.map((item) => (item.slug === slug ? {...item, quantity} : item)));
    persistQuantity(slug, quantity);
  }

  function removeFromCart(slug: string) {
    setCartItems((current) => current.filter((item) => item.slug !== slug));
    persistQuantity(slug, 0);
  }

  function clearCart() {
    const slugs = cartItems.map((item) => item.slug);
    setCartItems([]);
    slugs.forEach((slug) => persistQuantity(slug, 0));
  }

  function openCabinet() {
    setCabinetOpen(true);
  }

  function closeCabinet() {
    setCabinetOpen(false);
  }

  function openPreview(slug: string) {
    setPreviewSlug(slug);
    setCabinetOpen(true);
  }

  function closePreview() {
    setPreviewSlug(null);
  }

  function startBankTransferForProduct(slug: string) {
    if (sendToChoosePhoto(slug, null)) return;
    setCheckoutDraft({items: [{slug, quantity: 1, config: null}], direct: true});
    setCabinetOpen(true);
  }

  function startBankTransferForCart() {
    if (!cartItems.length || cartItems.some((item) => sendToChoosePhoto(item.slug, item.config))) {
      return;
    }

    setCheckoutDraft({items: cartItems});
    setCabinetOpen(true);
  }

  function clearCheckoutDraft() {
    setCheckoutDraft(null);
  }

  function getCartSubtotal(currency: CurrencyCode) {
    // Each line is priced in the chosen currency from the product's own fixed price.
    return cartItems.reduce((sum, item) => {
      const product = resolveProduct(item.slug);
      return product ? sum + lineUnitPrice(product, selectionExtras(product.customisation, item.config).lines, currency) * item.quantity : sum;
    }, 0);
  }

  const value = useMemo(
    () => ({
      products,
      cartItems,
      cabinetOpen,
      previewSlug,
      checkoutDraft,
      getProducts,
      resolveProduct,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      openCabinet,
      closeCabinet,
      openPreview,
      closePreview,
      startBankTransferForProduct,
      startBankTransferForCart,
      clearCheckoutDraft,
      getCartSubtotal,
      availability,
      limitHit,
      dismissLimitHit: () => setLimitHit(null),
      maxFor
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [products, cartItems, cabinetOpen, previewSlug, checkoutDraft, status, availability, limitHit]
  );

  return <StorefrontContext.Provider value={value}>{children}</StorefrontContext.Provider>;
}

export function useStorefront() {
  const context = useContext(StorefrontContext);

  if (!context) {
    throw new Error("useStorefront must be used within StorefrontProvider");
  }

  return context;
}
