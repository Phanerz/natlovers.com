import {PageHead} from "@/components/stockist/ui";
import {AddonsAdmin} from "@/components/admin/addons-admin";
import {signedOut} from "@/lib/auth";

// Auth is already gated by app/mimin/layout.tsx.
export default async function AddonsPage() {
  if (await signedOut()) return null;
  return (
    <div className="space-y-6">
      <PageHead title="Add-ons" intro="The felted animals customers can attach to a bag. Each product has its own switch for them, under Customer choices." />
      <AddonsAdmin />
    </div>
  );
}
