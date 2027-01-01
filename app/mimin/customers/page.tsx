import {PageHead} from "@/components/stockist/ui";
import {CustomerTelemetryRow} from "@/components/admin/customer-telemetry-row";
import {CustomersByCountryCard} from "@/components/admin/customers-by-country-card";
import {CustomersDirectory} from "@/components/admin/customers-directory";
import {customersByCountry, getCustomers, telemetryOf} from "@/lib/customers";
import {signedOut} from "@/lib/auth";

// Auth is already gated by app/mimin/layout.tsx.
export default async function CustomersPage() {
  if (await signedOut()) return null;
  const customers = await getCustomers();

  return (
    <div className="space-y-6">
      <PageHead title="Customers" />

      <CustomerTelemetryRow telemetry={telemetryOf(customers)} />
      <CustomersDirectory customers={customers} />
      <CustomersByCountryCard rows={customersByCountry(customers)} />
    </div>
  );
}
