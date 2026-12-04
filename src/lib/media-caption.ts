/** O mesmo arquivo de campanha pode ter uma legenda personalizada por destinatário. */
export function mediaCaption(asset: { caption: string | null; payload: unknown }, text: string | null) {
  const payload = asset.payload;
  return payload && typeof payload === "object" && "source" in payload && payload.source === "campaign-upload"
    ? text : asset.caption;
}
