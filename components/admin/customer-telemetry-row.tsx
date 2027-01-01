import {Figures} from "@/components/stockist/ui";
import type {CustomerTelemetry} from "@/lib/customers";

export function CustomerTelemetryRow({telemetry}: {telemetry: CustomerTelemetry}) {
  return (
    <Figures
      items={[
        {label: "Customers", value: telemetry.totalCustomers},
        {label: "New this month", value: telemetry.newThisMonth},
        {label: "Ordered more than once", value: telemetry.returningCustomers, note: `${telemetry.repeatPurchaseRate}% of customers`}
      ]}
    />
  );
}
