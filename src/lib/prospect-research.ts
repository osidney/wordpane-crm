export type ResearchSource = {
  id: number;
  url: string;
  title: string;
  kind: "official" | "public";
  capture: "page" | "result";
  publishedOn?: string;
};

export type ResearchBrief = {
  sources: ResearchSource[];
  facts: { type: "activity" | "offer" | "news"; quote: string; sourceId: number }[];
  questions: string[];
  hypotheses: string[];
};

export type ResearchStatus = "queued" | "starting" | "running" | "summarizing" | "completed" | "inconclusive" | "failed";

export type ResearchHistory = {
  companyId: string;
  companyName: string;
  canStart: boolean;
  configuration: { apify: boolean; maxChargeUsd: number; remainingUsd: number };
  items: {
    id: string;
    service: string;
    status: ResearchStatus;
    createdAt: string;
    completedAt: string | null;
    budgetUsd: number;
    costUsd: number | null;
    brief: ResearchBrief | null;
    message: string | null;
  }[];
};
