import {PageHead} from "@/components/stockist/ui";
import {ManageOrdersPanel} from "@/components/admin/manage-orders-panel";
import {signedOut} from "@/lib/auth";

// Auth is already gated by app/mimin/layout.tsx.
export default async function AdminOrdersPage() {
  if (await signedOut()) return null;
  return (
    <div className="space-y-6">
      <PageHead title="Orders" />

      <ManageOrdersPanel />
    </div>
  );
}
