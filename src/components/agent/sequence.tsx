import { tools, type Output } from "@/lib/agent-team";
export function Sequence({
  plan,
  completed,
}: {
  plan: Output["plan"];
  completed?: number;
}) {
  if (!plan?.length) return null;
  return (
    <div className="grid min-w-0 gap-2 py-1">
      <b>
        {completed == null
          ? plan.length + " ações em sequência"
          : completed + " de " + plan.length + " ações concluídas"}
      </b>
      <ol className="grid gap-2">
        {plan.map(({ action, detail }, i) => (
          <li
            key={i}
            className="flex items-start gap-2 rounded-xl border bg-card p-2.5"
          >
            <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-brand-tint font-semibold text-brand-text">
              {i < (completed ?? 0) ? "✓" : i + 1}
            </span>
            <div className="min-w-0 break-words">
              <strong>{tools[action]}</strong>
              <p className="text-xs leading-5 text-text-2">{detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
