export interface KbAgentChoice {
  id: string;
  nameEn: string;
  nameAr: string;
  /** RULE-158: false for an agent that this person cannot use any more. */
  available?: boolean;
  /** For the colour of its label (RULE-187). */
  slug?: string | null;
  colour?: string | null;
}
