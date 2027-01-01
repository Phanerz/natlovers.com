import {PageHead} from "@/components/stockist/ui";
import {AddonsAdmin} from "@/components/admin/addons-admin";

// Auth is already gated by app/mimin/layout.tsx.
export default function AddonsPage() {
  return (
    <div className="space-y-6">
      <PageHead title="Add-ons" intro="The felted animals customers can attach to a bag. Each product has its own switch for them, under Customer choices." />
      <AddonsAdmin />
    </div>
  );
}
