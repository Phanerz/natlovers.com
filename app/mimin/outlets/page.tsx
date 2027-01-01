import {OutletsAdmin} from "@/components/admin/outlets-admin";
import {signedOut} from "@/lib/auth";

// Auth is already gated by app/mimin/layout.tsx.
export default async function AdminOutletsPage() {
  if (await signedOut()) return null;
  return <OutletsAdmin />;
}
