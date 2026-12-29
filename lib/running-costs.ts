// What it costs to run itsfootball.club, shown on /running-costs.
// Update by hand from the invoices each month (UPDATED, the items, the money in and PAID_SO_FAR).

export const UPDATED = '29 December 2026';
// US dollar bills shown in Australian dollars at this rate
export const AUD_PER_USD = 1.55;
// shortcut: placeholder until the real Buy Me a Coffee page is set; swap in the club's own page link
export const DONATE_URL = 'https://buymeacoffee.com';

export type CostItem = {
  name: string;
  service: string;
  what: string;
  usdMonthly?: number;
  audMonthly?: number;
};

export const COST_ITEMS: CostItem[] = [
  { name: 'Database and sign-in', service: 'Supabase Pro plan, US$25 a month', what: 'Keeps every club, player, match and score, with daily backups, and runs sign-in.', usdMonthly: 25 },
  { name: 'Website hosting and photos', service: 'Cloudflare Workers paid plan, US$5 a month', what: 'Serves every page, stores club crests and photos, and runs the live score updates.', usdMonthly: 5 },
  { name: 'Business name', service: 'ASIC registration, A$47 a year', what: 'The registered business name behind itsfootball.club.', audMonthly: 47 / 12 },
  { name: 'Web address', service: 'itsfootball.club domain, US$15.20 a year', what: 'The itsfootball.club name itself.', usdMonthly: 15.2 / 12 },
  { name: 'Email', service: 'Resend, free plan', what: 'Match reminders, sign-in links and receipts.' },
  { name: 'Phone alerts, bot checks, score bot and match write-ups', service: 'Free plans', what: 'Push notifications, sign-in bot checks, the Telegram score bot and AI match write-ups.' },
  { name: 'Building and supporting it', service: 'Volunteer time', what: 'New features, fixes and helping clubs get set up.' },
];

// Money in this month toward the bills, in A$
export const MONEY_IN = { supporters: 0, bookingFees: 0 };

// Bills paid each month since launch, in A$ (US$ bills converted at AUD_PER_USD)
export const PAID_SO_FAR: { month: string; aud: number; what: string }[] = [
  { month: 'Sep 2026', aud: 15.2 * AUD_PER_USD, what: 'Domain' },
  { month: 'Oct 2026', aud: 0, what: 'Nothing billed' },
  { month: 'Nov 2026', aud: (3.71 + 5) * AUD_PER_USD + 47, what: 'Hosting and business name' },
  { month: 'Dec 2026', aud: 5 * AUD_PER_USD, what: 'Hosting (database plan started 28 Dec)' },
];

export function audMonthly(item: CostItem): number {
  return item.audMonthly ?? (item.usdMonthly ?? 0) * AUD_PER_USD;
}

export function monthlyTotal(items: CostItem[] = COST_ITEMS): number {
  return items.reduce((sum, i) => sum + audMonthly(i), 0);
}

export function aud(n: number): string {
  return n > 0 && n < 10 ? `A$${n.toFixed(2)}` : `A$${Math.round(n)}`;
}
