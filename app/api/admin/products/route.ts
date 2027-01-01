import {NextRequest, NextResponse} from "next/server";
import {
  createProduct,
  deleteProductPermanently,
  getAllProducts,
  getAllProductsForAdmin,
  saveDraftProduct,
  setProductActive,
  setProductAvailability,
  updateProduct
} from "@/lib/admin-products";
import {getSession, isAdminEmail} from "@/lib/auth";

// Serves live product/price data to the storefront  -  must never be served
// from Next's Full Route Cache.
export const dynamic = "force-dynamic";

async function requireAdmin() {
  const session = await getSession();
  return isAdminEmail(session?.user?.email);
}

// Public: the catalogue page fetches this on every visit. It's now the
// single source for the whole product catalogue (no static array merge),
// so admin edits/deactivations show up immediately without a redeploy.
// Passing ?scope=all opts into also seeing deactivated products, but only
// once the caller is confirmed admin, so the storefront never gets that.
export async function GET(request: NextRequest) {
  try {
    const scope = new URL(request.url).searchParams.get("scope");
    const wantsAll = scope === "all" && (await requireAdmin());
    // What a piece costs to make is for the admin only.
    const products = wantsAll ? await getAllProductsForAdmin() : (await getAllProducts()).map((product) => ({...product, costPriceIdr: null}));
    // The public list is served from the edge for a few seconds, so a catalogue visit rarely waits on the
    // database. An admin edit shows within about fifteen seconds; the admin's own view is never cached.
    return NextResponse.json(products, {headers: {"Cache-Control": wantsAll ? "no-store" : "public, s-maxage=15, stale-while-revalidate=120"}});
  } catch (error) {
    console.error("Failed to read products:", error);
    return NextResponse.json([]);
  }
}

export async function POST(request: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({error: "Unauthorized."}, {status: 401});
  }

  try {
    const formData = await request.formData();
    const product = await createProduct(formData);
    return NextResponse.json(product, {status: 201});
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save product.";
    return NextResponse.json({error: message}, {status: 400});
  }
}

export async function PATCH(request: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({error: "Unauthorized."}, {status: 401});
  }

  const url = new URL(request.url);
  const slug = url.searchParams.get("slug");
  if (!slug) {
    return NextResponse.json({error: "Missing slug."}, {status: 400});
  }

  const action = url.searchParams.get("action");

  try {
    if (action === "activate" || action === "deactivate") {
      const product = await setProductActive(slug, action === "activate");
      return NextResponse.json(product);
    }

    // The Ready Stock / Open Order switch in the product list.
    if (action === "availability") {
      const body = await request.json().catch(() => null);
      return NextResponse.json(await setProductAvailability(slug, body));
    }

    const formData = await request.formData();

    // Stages the edit form's current state for /catalogue/[slug]?preview=1
    // without publishing it  -  a real publish is any PATCH without
    // ?action=draft, which still goes through updateProduct below.
    if (action === "draft") {
      await saveDraftProduct(slug, formData);
      return NextResponse.json({ok: true});
    }

    const product = await updateProduct(slug, formData);
    return NextResponse.json(product);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not update product.";
    return NextResponse.json({error: message}, {status: 400});
  }
}

// Hard delete  -  permanently removes the row. Safe even for a product with
// order history, since order_items snapshots name/price rather than
// referencing products by foreign key (see the comment on
// deleteProductPermanently). Hiding a product without deleting it is the
// deactivate/activate pair above (PATCH ?action=deactivate|activate).
export async function DELETE(request: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({error: "Unauthorized."}, {status: 401});
  }

  const slug = new URL(request.url).searchParams.get("slug");
  if (!slug) {
    return NextResponse.json({error: "Missing slug."}, {status: 400});
  }

  const deleted = await deleteProductPermanently(slug);
  if (!deleted) {
    return NextResponse.json({error: "Product not found."}, {status: 404});
  }
  return NextResponse.json({ok: true});
}
