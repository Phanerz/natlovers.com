import {PageHead} from "@/components/stockist/ui";
import {CustomerTelemetryRow} from "@/components/admin/customer-telemetry-row";
import {CustomersByCountryCard} from "@/components/admin/customers-by-country-card";
import {CustomersDirectory} from "@/components/admin/customers-directory";
import {getCustomerListView, getCustomerTelemetry, getCustomersByCountry} from "@/lib/customers";
import {signedOut} from "@/lib/auth";

// Auth is already gated by app/mimin/layout.tsx.
export default async function CustomersPage() {
  if (await signedOut()) return null;
  const [telemetry, customers, byCountry] = await Promise.all([
    getCustomerTelemetry(),
    getCustomerListView(),
    getCustomersByCountry()
  ]);

  return (
    <div className="space-y-6">
      <PageHead title="Customers" />

      <CustomerTelemetryRow telemetry={telemetry} />
      <CustomersDirectory customers={customers} />
      <CustomersByCountryCard rows={byCountry} />
    </div>
  );
}
