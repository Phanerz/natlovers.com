import {Figures} from "@/components/stockist/ui";
import type {CustomerTelemetry} from "@/lib/customers";

export function CustomerTelemetryRow({telemetry}: {telemetry: CustomerTelemetry}) {
  const {adminAccounts, buyers} = telemetry;
  return (
    <Figures
      items={[
        {label: "Customers", value: telemetry.totalCustomers, note: adminAccounts ? `${adminAccounts} admin ${adminAccounts === 1 ? "account" : "accounts"} not counted` : undefined},
        {label: "New this month", value: telemetry.newThisMonth},
        {label: "Have bought", value: buyers},
        {label: "Bought more than once", value: telemetry.returningCustomers, note: buyers ? `${telemetry.repeatPurchaseRate}% of those who have bought` : undefined}
      ]}
    />
  );
}
