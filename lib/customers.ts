import {and, asc, desc, eq, inArray, sql} from "drizzle-orm";
import {addAmounts, orderAmount, type Amount} from "@/lib/format";
import {rateAt, rateOn} from "@/lib/rates";
import {AddressView, getDefaultAddress} from "@/lib/addresses";
import {isAdminEmail} from "@/lib/auth";
import {phoneForInput} from "@/lib/contact";
import {countryOfPhone, tidyCountry} from "@/lib/customer-country";
import {addresses, db, orderItems, orders, saleItems, sales, users} from "@/lib/db";
import {jakartaDate} from "@/lib/sale-shared";

// Orders in these statuses represent money actually received  -  same
// convention as lib/dashboard-stats.ts's revenue math, so "Total Spent"
// here means the same thing "Total Revenue" means on the dashboard.
const PAID_STATUSES = new Set(["paid", "fulfilled", "direct"]);

// Everyone who has an account or has bought directly, worked out from the saved records every time it is
// asked for. Every customer figure in the admin pages comes from this one list, so they always agree.
export type CustomerListRow = {
  // The account, or "direct:..." for someone who bought directly and has no account.
  id: string;
  hasAccount: boolean;
  // The shop's own team. They are listed, but not counted as customers unless they have bought.
  isAdmin: boolean;
  name: string | null;
  email: string | null;
  phone: string | null;
  image: string | null;
  // The day the account was made, or of the first direct purchase. Unknown for an account older than 2027.
  joinedOn: string | null;
  // Paid website orders and direct sales. A cancelled, expired or unpaid order is not a purchase.
  firstPurchaseOn: string | null;
  purchases: number;
  city: string | null;
  // From the address, or else from the country code of the phone number.
  country: string | null;
};

export async function getCustomers(): Promise<CustomerListRow[]> {
  const [userRows, addressRows, saleRows] = await Promise.all([
    db.select({id: users.id, name: users.name, email: users.email, phone: users.phone, image: users.image, createdAt: users.createdAt}).from(users),
    db.select({userId: addresses.userId, city: addresses.city, country: addresses.country, phone: addresses.phone}).from(addresses).orderBy(desc(addresses.isDefault), desc(addresses.updatedAt)),
    db
      .select({userId: orders.userId, name: sales.buyerName, email: sales.buyerEmail, phone: sales.buyerPhone, country: orders.shippingCountry, soldOn: sales.soldOn})
      .from(sales)
      .leftJoin(orders, eq(orders.id, sales.orderId))
      .where(and(eq(sales.status, "confirmed"), inArray(sales.channel, ["website", "direct"])))
      .orderBy(asc(sales.soldOn), asc(sales.createdAt))
  ]);
  const addressOf = new Map<string, (typeof addressRows)[number]>();
  for (const row of addressRows) if (!addressOf.has(row.userId)) addressOf.set(row.userId, row);

  const list = new Map<string, CustomerListRow>();
  const byEmail = new Map<string, string>();
  const byPhone = new Map<string, string>();
  for (const user of userRows) {
    const address = addressOf.get(user.id);
    const phone = user.phone ?? address?.phone ?? null;
    list.set(user.id, {
      id: user.id, hasAccount: true, isAdmin: isAdminEmail(user.email), name: user.name, email: user.email, phone, image: user.image,
      joinedOn: user.createdAt ? jakartaDate(user.createdAt) : null, firstPurchaseOn: null, purchases: 0,
      city: address?.city ?? null, country: tidyCountry(address?.country) ?? countryOfPhone(phone)
    });
    if (user.email) byEmail.set(user.email.toLowerCase(), user.id);
    if (phone) byPhone.set(phoneForInput(phone), user.id);
  }
  for (const sale of saleRows) {
    const email = sale.email?.toLowerCase() ?? "";
    const phone = phoneForInput(sale.phone);
    const name = sale.name?.trim() ?? "";
    // The account it was bought with, or the one with the same email or phone number. Without any of
    // those, a direct buyer is recognised by phone number, or by name when none was written down.
    const known = sale.userId ?? (email && byEmail.get(email)) ?? null;
    const id = known || (phone && byPhone.get(phone)) || `direct:${phone || name.toLowerCase()}`;
    const row = list.get(id) ?? {
      id, hasAccount: false, isAdmin: false, name: name || null, email: sale.email, phone: phone || null, image: null,
      joinedOn: sale.soldOn, firstPurchaseOn: null, purchases: 0, city: null, country: null
    };
    row.firstPurchaseOn ??= sale.soldOn;
    row.purchases += 1;
    row.country ??= tidyCountry(sale.country) ?? countryOfPhone(phone);
    list.set(id, row);
  }
  return [...list.values()].sort((a, b) => b.purchases - a.purchases || (a.name ?? a.email ?? "").localeCompare(b.name ?? b.email ?? ""));
}

const counted = (people: CustomerListRow[]) => people.filter((person) => !person.isAdmin || person.purchases > 0);
const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

export async function getCustomerCount(): Promise<number> {
  return counted(await getCustomers()).length;
}

export type CustomersByCountryRow = {country: string | null; count: number; percentage: number};

// Largest first; people with neither an address nor a phone number come last.
export function customersByCountry(people: CustomerListRow[]): CustomersByCountryRow[] {
  const customers = counted(people);
  const counts = new Map<string | null, number>();
  for (const person of customers) counts.set(person.country, (counts.get(person.country) ?? 0) + 1);
  return [...counts]
    .map(([country, number]) => ({country, count: number, percentage: percent(number, customers.length)}))
    .sort((a, b) => Number(a.country === null) - Number(b.country === null) || b.count - a.count || (a.country ?? "").localeCompare(b.country ?? ""));
}

export type CustomerTelemetry = {
  totalCustomers: number;
  newThisMonth: number;
  // Everyone with at least one purchase, and with at least two.
  buyers: number;
  returningCustomers: number;
  // Of everyone who has bought, how many bought again.
  repeatPurchaseRate: number;
  // Accounts of the shop's own team, left out of the count.
  adminAccounts: number;
};

export function telemetryOf(people: CustomerListRow[], today: string = jakartaDate()): CustomerTelemetry {
  const customers = counted(people);
  const buyers = customers.filter((person) => person.purchases > 0).length;
  const returningCustomers = customers.filter((person) => person.purchases > 1).length;
  return {
    totalCustomers: customers.length,
    newThisMonth: customers.filter((person) => person.joinedOn?.startsWith(today.slice(0, 7))).length,
    buyers,
    returningCustomers,
    repeatPurchaseRate: percent(returningCustomers, buyers),
    adminAccounts: people.length - customers.length
  };
}

export async function getCustomerTelemetry(): Promise<CustomerTelemetry> {
  return telemetryOf(await getCustomers());
}

export type CustomerOrderRow = {
  id: string;
  orderRef: string;
  status: string;
  totalIdr: number;
  currency: string;
  totalUsdCents: number | null;
  // Rupiah for one dollar on the day it was placed.
  rate: number | null;
  itemCount: number;
  createdAt: string;
};

export type CustomerDetail = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  image: string | null;
  totalOrders: number;
  // Every paid order, each converted at the rate of the day it was placed.
  totalSpent: Amount;
  firstOrderAt: string | null;
  lastOrderAt: string | null;
  // When the account was made; null for one older than 2027.
  joinedAt: string | null;
  orders: CustomerOrderRow[];
  address: AddressView | null;
};

export async function getCustomerDetail(userId: string): Promise<CustomerDetail | null> {
  const [row] = await db
    .select({id: users.id, name: users.name, email: users.email, phone: users.phone, image: users.image, createdAt: users.createdAt})
    .from(users)
    .where(eq(users.id, userId));

  if (!row) {
    return null;
  }
  const {createdAt, ...found} = row;
  const address = await getDefaultAddress(userId);
  const customer = {...found, joinedAt: createdAt?.toISOString() ?? null};

  const orderRows = await db
    .select({
      id: orders.id,
      orderRef: orders.orderRef,
      status: orders.status,
      totalIdr: orders.totalIdr,
      currency: orders.currency,
      totalUsdCents: orders.totalUsdCents,
      rate: rateAt(orders.createdAt),
      createdAt: orders.createdAt
    })
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.createdAt));

  // What the same person bought directly, recognised by phone number.
  const digits = phoneForInput(customer.phone ?? address?.phone).slice(1);
  const directRows = digits
    ? await db
        .select({
          id: sales.id, number: sales.number, soldOn: sales.soldOn, totalIdr: sales.totalIdr, createdAt: sales.createdAt, rate: rateOn(sales.soldOn),
          itemCount: sql<number>`(select coalesce(sum(i.quantity), 0)::int from ${saleItems} i where i.sale_id = ${sales.id})`
        })
        .from(sales)
        .where(and(eq(sales.channel, "direct"), eq(sales.status, "confirmed"), sql`regexp_replace(${sales.buyerPhone}, '\\D', '', 'g') = ${digits}`))
        .orderBy(desc(sales.soldOn), desc(sales.createdAt))
    : [];

  if (!orderRows.length && !directRows.length) {
    return {...customer, totalOrders: 0, totalSpent: {idr: 0, usd: 0}, firstOrderAt: null, lastOrderAt: null, orders: [], address};
  }

  const itemCountRows = !orderRows.length ? [] : await db
    .select({orderId: orderItems.orderId, itemCount: sql<number>`coalesce(sum(${orderItems.quantity}), 0)::int`})
    .from(orderItems)
    .where(
      inArray(
        orderItems.orderId,
        orderRows.map((order) => order.id)
      )
    )
    .groupBy(orderItems.orderId);
  const itemCountByOrder = new Map(itemCountRows.map((row) => [row.orderId, row.itemCount]));

  const bought: CustomerOrderRow[] = [
    ...orderRows.map((order) => ({...order, itemCount: itemCountByOrder.get(order.id) ?? 0, createdAt: order.createdAt.toISOString()})),
    ...directRows.map((sale) => ({
      id: sale.id, orderRef: sale.number ?? "-", status: "direct", totalIdr: sale.totalIdr, currency: "IDR", totalUsdCents: null, rate: sale.rate, itemCount: sale.itemCount,
      createdAt: `${sale.soldOn}T05:00:00.000Z`
    }))
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const totalSpent = bought.filter((order) => PAID_STATUSES.has(order.status)).reduce<Amount>((sum, order) => addAmounts(sum, orderAmount(order)), {idr: 0, usd: 0});

  return {
    ...customer,
    totalOrders: bought.length,
    totalSpent,
    firstOrderAt: bought[bought.length - 1].createdAt,
    lastOrderAt: bought[0].createdAt,
    orders: bought,
    address
  };
}
