import {SalesAdmin} from "@/components/admin/sales-admin";
import {signedOut} from "@/lib/auth";

// Auth is already gated by app/mimin/layout.tsx.
export default async function AdminSalesPage() {
  if (await signedOut()) return null;
  return <SalesAdmin />;
}
