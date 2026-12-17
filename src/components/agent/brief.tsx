import { splitBrief } from "@/lib/agent-brief";

export function AgentBrief({ summary }: { summary: string }) {
  if (!summary.trim()) return null;
  const parts = splitBrief(summary);
  if (!parts)
    return <p className="whitespace-pre-wrap break-words">{summary}</p>;
  return (
    <dl className="grid min-w-0 gap-2 text-sm">
      {parts.map(({ label, value }) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs font-semibold text-brand-text">{label}</dt>
          <dd className="break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
