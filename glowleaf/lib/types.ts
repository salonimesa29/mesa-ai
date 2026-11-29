export type Status = "INVITED" | "CLARIFYING" | "COUNTERED" | "CONFIRMED" | "DECLINED" | "NO_RESPONSE" | "ESCALATED";
export const TERMINAL: Status[] = ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"];
export const OPEN: Status[] = ["INVITED", "CLARIFYING", "COUNTERED"];

export type Creator = { creator_id: string; name: string; email: string; niche: string; standard_fee: number; max_fee: number };
export type InviteRow = { invite_id: string; creator_id: string; campaign: string; deliverables: string; post_deadline: string; manager_email: string };

export type Invitation = {
  id: string;
  campaign_id: string;
  invite_id: string;
  creator_id: string;
  creator_name: string;
  creator_email: string;
  niche: string;
  campaign: string;
  deliverables: string;
  post_deadline: string;
  manager_email: string;
  standard_fee: number;
  max_fee: number;
  status: Status;
  agreed_fee: number | null;
  asked_fee: number | null;
  current_offer: number | null;
  reminder_sent: boolean;
  clarification_asked: boolean;
  max_offered: boolean;
  opted_out: boolean;
  awaiting_since: string | null;
  outcome_note: string | null;
  escalation_reason: string | null;
  updated_at: string;
};

export type Campaign = {
  id: string;
  name: string;
  file_name: string | null;
  manager_emails: string[];
  status: "running" | "complete" | "rejected";
  errors: { level: string; where: string; message: string }[];
  time_shift_min: number;
  summary_sent_at: string | null;
  summary_text: string | null;
  created_at: string;
};

export type Message = {
  id: string;
  campaign_id: string;
  invitation_id: string | null;
  direction: "out" | "in";
  kind: string;
  to_addr: string | null;
  from_addr: string | null;
  subject: string;
  body: string;
  delivered: boolean | null;
  delivery_note: string | null;
  created_at: string;
};

export type Ev = { id: number; campaign_id: string; invitation_id: string | null; actor: string; type: string; detail: any; at: string };

// What the reader (LLM or fallback) extracts from a creator's reply. It never decides anything:
// the policy engine turns this into an action.
export type Reading = {
  intent: "accept" | "counter" | "decline" | "unclear" | "opt_out" | "question";
  accepts_fee: number | null; // a specific fee the creator says yes to
  asked_fee: number | null; // a fee the creator asks for
  extra_asks: ("exclusivity" | "usage_rights" | "other_terms")[];
  extra_detail: string;
  pressure: boolean; // mentions audience size / other offers to push the fee
  summary: string;
  source: "llm" | "rules";
  model?: string;
};
