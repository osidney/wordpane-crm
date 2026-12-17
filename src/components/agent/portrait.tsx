import type { Agent } from "@/lib/agent-team";

// Ordem fixa da folha de retratos, independente da ordenação do catálogo.
const portraits = [
  "lia",
  "caio",
  "rafael",
  "isabela",
  "gabriel",
  "sofia",
  "nina",
  "lucas",
  "mariana",
  "bruno",
  "clara",
  "theo",
  "helena",
  "daniel",
  "laura",
  "felipe",
  "beatriz",
  "maya",
  "enzo",
  "alice",
];

export function Portrait({
  policy,
  className,
}: {
  policy: Agent["policy"];
  className: string;
}) {
  const i = portraits.indexOf(policy?.template ?? "");
  if (!policy?.photo && (policy?.hidePortrait || i < 0)) return null;
  return (
    <span
      aria-hidden
      className={"block shrink-0 bg-cover bg-center " + className}
      style={
        policy?.photo
          ? { backgroundImage: "url(" + policy.photo + ")" }
          : {
              backgroundImage: "url(/agent-portraits.webp)",
              backgroundSize: "500% 400%",
              backgroundPosition:
                (i % 5) * 25 + "% " + (Math.floor(i / 5) * 100) / 3 + "%",
            }
      }
    />
  );
}
