import {Suspense} from "react";
import {AdminDashboard} from "@/components/admin/admin-dashboard";
import {DaisyLoader} from "@/components/daisy-loader";
import {getSession, signedOut} from "@/lib/auth";

// Auth is already gated by app/mimin/layout.tsx  -  this only re-reads the
// session for the name in the greeting. AdminDashboard reads ?tab= via
// useSearchParams, which Next requires a Suspense boundary for.
export default async function AdminPage() {
  if (await signedOut()) return null;
  const session = await getSession();
  const name = session?.user?.name ?? null;

  return (
    <Suspense fallback={<DaisyLoader variant="admin" text="Loading dashboard..." />}>
      <AdminDashboard userName={name} />
    </Suspense>
  );
}
