import {PageHead} from "@/components/stockist/ui";
import {ManageOrdersPanel} from "@/components/admin/manage-orders-panel";

// Auth is already gated by app/mimin/layout.tsx.
export default function AdminOrdersPage() {
  return (
    <div className="space-y-6">
      <PageHead title="Orders" />

      <ManageOrdersPanel />
    </div>
  );
}
