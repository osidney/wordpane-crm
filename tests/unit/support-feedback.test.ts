import { describe, expect, it } from "vitest";
import { defaultFeedbackSettings, feedbackOptions, feedbackScore, feedbackSettingsSchema, parseFeedbackOption } from "@/lib/support-feedback";
import { inboundUaz } from "@/server/uazapi/webhook";

const survey = "8da32345-ff70-420f-9a21-fda4d4d89712";
describe("avaliações de atendimento", () => {
  it("gera cinco opções numeradas a partir do identificador da avaliação", () => {
    const options = feedbackOptions(survey);
    expect(options.map(option => parseFeedbackOption(option.id)?.score)).toEqual([1, 2, 3, 4, 5]);
    expect(options.every(option => parseFeedbackOption(option.id)?.id === survey)).toBe(true);
    expect(parseFeedbackOption(`wp-csat-${survey}-6`)).toBeNull();
    expect(parseFeedbackOption("5 · Excelente")).toBeNull();
    expect(feedbackScore.safeParse("2.5").success).toBe(false);
  });

  it("começa em modo manual e limita configurações de envio", () => {
    expect(feedbackSettingsSchema.parse(defaultFeedbackSettings).automatic).toBe(false);
    expect(feedbackSettingsSchema.safeParse({...defaultFeedbackSettings,cooldownHours:0}).success).toBe(false);
    expect(feedbackSettingsSchema.safeParse({...defaultFeedbackSettings,automaticConnections:["email:principal"]}).success).toBe(false);
  });

  it("usa o identificador da opção interativa sem tratar texto livre como voto", () => {
    const id = `wp-csat-${survey}-4`;
    const message = { messageid:"demo",chatid:"5511900000000@s.whatsapp.net",fromMe:false,messageTimestamp:1 };
    expect(inboundUaz("org", {...message,messageType:"ListResponseMessage",buttonOrListid:id})?.interactiveReplyId).toBe(id);
    expect(inboundUaz("org", {...message,messageType:"ListResponseMessage",
      content:{singleSelectReply:{selectedRowID:id}}})?.interactiveReplyId).toBe(id);
    expect(inboundUaz("org", {...message,messageType:"text",text:id})?.interactiveReplyId).toBeUndefined();
  });
});
