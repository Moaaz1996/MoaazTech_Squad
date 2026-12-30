/** RULE-167 (CR-033): what visitors may know of a plan; `app.public_plans()` gives nothing else (SEC-100). */
export interface PublicPlan {
  kind: 'trial' | 'paid';
  accountType: 'individual' | 'organization';
  nameEn: string;
  nameAr: string;
  trialDays: number | null;
  seatLimit: number;
  /** How many agents the customer chooses, of `agents`. */
  agentLimit: number;
  searchLimit: number;
  taskLimit: number;
  storageBytes: number;
  agents: { en: string; ar: string }[];
  /** Without a price: "Price on request" (EC-339). */
  prices: {
    period: 'month' | 'year';
    listPriceMinor: number;
    discountPercent: number;
    priceMinor: number;
    discountEndsOn: string | null;
  }[];
}
