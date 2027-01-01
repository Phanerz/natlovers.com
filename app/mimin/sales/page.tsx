import {SalesAdmin} from "@/components/admin/sales-admin";
import {signedOut} from "@/lib/auth";

// Auth is already gated by app/mimin/layout.tsx.
export default async function AdminSalesPage({searchParams}: {searchParams: Promise<{q?: string | string[]}>}) {
  if (await signedOut()) return null;
  const {q} = await searchParams;
  return <SalesAdmin startSearch={typeof q === "string" ? q.slice(0, 200) : ""} />;
}
