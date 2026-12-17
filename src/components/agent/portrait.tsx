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
  // agent-portraits-1.webp
  "cecilia",
  "joana",
  "julia",
  "bianca",
  "camila",
  "leticia",
  "valentina",
  "manuela",
  "luiza",
  "antonella",
  "mel",
  "jade",
  "catarina",
  "elisa",
  "olivia",
  "bella",
  "diana",
  "amanda",
  "gabriela",
  "fernanda",
  // agent-portraits-2.webp
  "paula",
  "patricia",
  "melissa",
  "aline",
  "vanessa",
  "nicole",
  "lorena",
  "carolina",
  "milena",
  "roberta",
  "eliane",
  "natalia",
  "renata",
  "larissa",
  "aurora",
  "yasmin",
  "eva",
  "liz",
  "esther",
  "augusto",
  // agent-portraits-3.webp
  "otavio",
  "andre",
  "vinicius",
  "eduardo",
  "renato",
  "arthur",
  "diego",
  "gustavo",
  "henrique",
  "ravi",
  "bento",
  "leonardo",
  "vicente",
  "pedro",
  "matheus",
  "samuel",
  "ricardo",
  "marcelo",
  "alexandre",
  "rodrigo",
  // agent-portraits-4.webp
  "wagner",
  "cesar",
  "fernando",
  "igor",
  "murilo",
  "vitor",
  "alberto",
  "jonas",
  "alex",
  "danilo",
  "hugo",
  "sergio",
  "benjamin",
  "atlas",
  "icaro",
  "max",
  "noah",
  "gael",
  "oliver",
  "tomas",
];

export function Portrait({
  policy,
  className,
}: {
  policy: Agent["policy"];
  className: string;
}) {
  // Especializações comerciais mantêm o rosto do agente de origem.
  const face = (policy?.template ?? "").replace(/comercial$/, "");
  const index = portraits.indexOf(face === "marina" ? "mariana" : face);
  if (!policy?.photo && (policy?.hidePortrait || index < 0)) return null;
  const sheet = Math.floor(index / 20);
  const i = index % 20;
  return (
    <span
      aria-hidden
      className={"block shrink-0 bg-cover bg-center " + className}
      style={
        policy?.photo
          ? { backgroundImage: "url(" + policy.photo + ")" }
          : {
              backgroundImage:
                "url(/agent-portraits" + (sheet ? "-" + sheet : "") + ".webp)",
              backgroundSize: "500% 400%",
              backgroundPosition:
                (i % 5) * 25 + "% " + (Math.floor(i / 5) * 100) / 3 + "%",
            }
      }
    />
  );
}
