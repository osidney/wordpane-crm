export type Teammate = { id: string; name: string; photo?: string|null };
export type TeamDirectory = {
  members: Teammate[]; current: string; inboxOperators?: string[]; inboxEmailOperators?: string[];
};
