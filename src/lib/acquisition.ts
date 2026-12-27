export type Acquisition = {
  kind: "ad" | "post" | "manual" | "prospect";
  label: string;
  detail: string;
  evidence: string;
  prospect: boolean;
};
export function acquisitionText(a?: Acquisition) {
  return a
    ? [a.label, a.detail, a.evidence, a.prospect ? "Prospecção" : ""]
        .filter(Boolean)
        .join(" · ")
    : "";
}
