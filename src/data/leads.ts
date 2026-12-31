import { api } from "./api";

export const stages = ["new", "contacted", "quoted", "won", "lost"] as const;
export type Stage = typeof stages[number];
export const industries = ["church", "school", "food", "lodging", "auto", "health", "trades", "professional", "personal", "nonprofit", "retail", "other"] as const;
export type Industry = typeof industries[number];
export const channels = ["call", "visit", "email", "text", "dm", "mail", "other"] as const;
export type Channel = typeof channels[number];
export const outcomes = ["no_answer", "left_message", "sent", "talked", "interested", "not_interested", "stop"] as const;
export type Outcome = typeof outcomes[number];

export type Lead = {
  id: number; name: string; contact_person: string | null; email: string | null; phone: string | null; address: string | null; town: string | null; website: string | null;
  category: string | null; industry: Industry; source: string | null; notes: string | null; stage: Stage; value: number | null; follow_up_on: string | null;
  lost_reason: string | null; do_not_contact: boolean; user_id: number | null; customer_id: number | null; customer_name: string | null; created_at: string;
  last_reachout_at: string | null; last_channel: Channel | null; last_outcome: Outcome | null; reachout_count: number;
};
export type Reachout = { id: number; lead_id: number | null; customer_id: number | null; channel: Channel; outcome: Outcome; note: string | null; at: string; user_id: number | null; user_name: string | null };
export type LeadInput = Partial<Record<"name" | "contact_person" | "email" | "phone" | "address" | "town" | "website" | "category" | "source" | "notes" | "value" | "lost_reason", string>>
  & { industry?: Industry | ""; stage?: Stage; follow_up_on?: string | null; do_not_contact?: boolean };
export type ImportResult = { dry_run: boolean; added: number; skipped: { row: number; name: string; reason: string }[]; industries: Partial<Record<Industry, number>> };

const send = <T>(path: string, method: string, body?: unknown) => api<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

export const listLeads = () => api<Lead[]>("/leads");
export const dueLeads = (today: string) => api<{ count: number }>(`/leads/due?today=${today}`);
export const getLead = (id: number) => api<Lead & { reachouts: Reachout[] }>(`/leads/${id}`);
export const createLead = (input: LeadInput) => send<Lead>("/leads", "POST", input);
export const updateLead = (id: number, input: LeadInput) => send<Lead>(`/leads/${id}`, "PATCH", input);
export const deleteLead = (id: number) => send<void>(`/leads/${id}`, "DELETE");
export const winLead = (id: number) => send<{ customer_id: number }>(`/leads/${id}/win`, "POST");
export const importLeads = (csv: string, source: string, dry_run: boolean) => send<ImportResult>("/leads/import", "POST", { csv, source, dry_run });
export const customerReachouts = (customerId: number) => api<Reachout[]>(`/reachouts?customerId=${customerId}`);
export const addReachout = (input: { lead_id?: number; customer_id?: number; channel: Channel; outcome: Outcome; note: string; follow_up_on?: string | null }) => send<Reachout>("/reachouts", "POST", input);
export const deleteReachout = (id: number) => send<void>(`/reachouts/${id}`, "DELETE");
