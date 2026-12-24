export type Subscription = {
  plan: string;
  price: number;
  currency: string;
  billingPeriod: "monthly" | "yearly";
  status: "trial" | "active" | "cancelled";
  startedOn: string;
  renewsOn: string;
  /** Counted by the server in the company timezone; negative once overdue. */
  daysUntilRenewal: number;
};

const WARNING_DAYS = 14;

export function subscriptionState(subscription: Subscription): {
  label: string;
  attention: boolean;
} {
  const { status, daysUntilRenewal: days } = subscription;
  if (status === "cancelled") return { label: "Cancelled", attention: false };
  const count = `${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"}`;
  const trial = status === "trial";
  if (days < 0)
    return {
      label: trial ? `Trial ended ${count} ago` : `Overdue by ${count}`,
      attention: true,
    };
  if (days <= WARNING_DAYS)
    return {
      label:
        (trial ? "Trial ends " : "Renews ") + (days ? `in ${count}` : "today"),
      attention: true,
    };
  return { label: trial ? "Trial" : "Active", attention: false };
}

/** One billing period later; month ends stay month ends (31 Jan, 28 Feb, 31 Mar). */
export function nextRenewal({
  startedOn,
  renewsOn,
  billingPeriod,
}: Subscription) {
  const [year, month, day] = renewsOn.split("-").map(Number);
  const lastDay = (monthIndex: number) =>
    new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const target = month - 1 + (billingPeriod === "yearly" ? 12 : 1);
  const anchor =
    day === lastDay(month - 1)
      ? Math.max(day, Number(startedOn.slice(8)))
      : day;
  return new Date(Date.UTC(year, target, Math.min(anchor, lastDay(target))))
    .toISOString()
    .slice(0, 10);
}

export function subscriptionPrice({
  price,
  currency,
  billingPeriod,
}: Subscription) {
  return `${price.toLocaleString(undefined, { minimumFractionDigits: price % 1 ? 2 : 0, maximumFractionDigits: 2 })} ${currency} / ${billingPeriod === "yearly" ? "year" : "month"}`;
}

/** Calendar dates have no timezone, so format them in UTC. */
export function calendarDate(value: string) {
  return new Date(value + "T00:00:00Z").toLocaleDateString(undefined, {
    timeZone: "UTC",
  });
}
