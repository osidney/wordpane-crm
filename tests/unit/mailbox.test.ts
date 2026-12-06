import { describe, expect, it } from "vitest";
import { composeMail, mailboxSettings } from "@/lib/mailbox";
import { appNavGroups } from "@/lib/nav";

describe("Caixa de e-mail", () => {
  const id = "29302ff2-748f-427a-ac1b-fb4c3f101f61";
  const mail = {id,mailbox:id,subject:"Confirmação",body:"Recebi, obrigado."};

  it("permite rascunho vazio e exige destinatário no envio", () => {
    expect(composeMail.safeParse({...mail,mode:"draft",subject:"",body:""}).success).toBe(true);
    expect(composeMail.safeParse({...mail,mode:"send"}).success).toBe(false);
    expect(composeMail.safeParse({...mail,mode:"send",to:["a@example.com"]}).success).toBe(true);
  });

  it("rejeita quebras de linha no assunto e datas sem fuso", () => {
    expect(composeMail.safeParse({...mail,mode:"draft",subject:"Olá\r\nCc: terceiro@example.com"}).success).toBe(false);
    expect(composeMail.safeParse({...mail,mode:"draft",due:"2026-12-06T08:00:00"}).success).toBe(false);
  });

  it("restringe endpoints às portas IMAP/SMTP com TLS", () => {
    const server={host:"mail.example.com",username:"equipe@example.com",password:"teste"};
    const config={name:"Equipe",email:"equipe@example.com",imap:{...server,port:993},smtp:{...server,port:587}};
    expect(mailboxSettings.safeParse(config).success).toBe(true);
    expect(mailboxSettings.safeParse({...config,smtp:{...server,port:25}}).success).toBe(false);
  });

  it("inclui a nova caixa no menu quando ativada", () => {
    const destinations = (enabled:boolean)=>appNavGroups({mailbox:enabled}).flatMap(group=>group.items.map(item=>item.href));
    expect(destinations(false)).not.toContain("/emails");
    expect(destinations(true)).toContain("/emails");
  });
});
