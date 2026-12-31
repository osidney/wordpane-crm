"use client";
import { WhatsAppTextarea } from "@/components/ui/whatsapp-textarea";
import panel from "@/components/customer-panel.module.css";
import { chatTool } from "./chat-layout";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ConversationDialog } from "./conversation-dialog";
import { PopupChoice } from "./popup-choice";
import { MessageCircle, Video, CalendarClock, Link2, Mic, MousePointerClick, GalleryHorizontalEnd } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SalesTools } from "@/components/pipeline/sales-tools";
import { ScheduledAudioInput, type AudioDraft } from "./scheduled-audio-input";
import { interactiveSchema, type UazInteractive } from "@/lib/uazapi-interactive";
import { blankButton, blankCard, InteractiveFields } from "./interactive-fields";

const messageFormats = [
  { key: "text", label: "Texto", icon: MessageCircle },
  { key: "audio", label: "Áudio", icon: Mic },
  { key: "buttons", label: "Botões", icon: MousePointerClick },
  { key: "carousel", label: "Carrossel", icon: GalleryHorizontalEnd },
] as const;
type MessageFormat = (typeof messageFormats)[number]["key"];
const newInteractive = {
  buttons: (): UazInteractive => ({ type: "buttons", text: "", buttons: [blankButton()] }),
  carousel: (): UazInteractive => ({ type: "carousel", text: "", cards: [blankCard(), blankCard()] }),
};

type Target = { conversationId:string } | { accountId:string; thread:string; proof:string; parent:string };
type Config = { timezone:string; connector:string; delivery?: { chat:boolean; email:boolean; buttons:boolean } };
type Slot = { startUtc:string; dayIso:string; time:string };
class RequestError extends Error { constructor(message:string, readonly code?:string){ super(message); } }
async function request(url:string, data?:unknown, signal?:AbortSignal) {
  const response = await fetch(url, data instanceof FormData ? { method: "POST", body: data }
    : data ? {method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(data)} : {cache:"no-store",signal});
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new RequestError(result?.error?.message ?? "Não foi possível concluir.",result?.error?.code);
  return result;
}
type BookingContext = { lead?: { id: string } | null; stage?: { id: string } | null };

function ConversationBookingLinks({ contactId, conversationId, googleReady, onSent }: {
  contactId: string;
  conversationId: string;
  googleReady: boolean;
  onSent: () => void;
}) {
  const [context, setContext] = useState<BookingContext>();
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void fetch("/api/contacts/" + encodeURIComponent(contactId), { signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw Error();
        const data: BookingContext = await response.json();
        if (!signal.aborted) setContext(data);
      })
      .catch(() => {
        if (!signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [contactId]);

  return <section className="space-y-3 rounded-xl border bg-card p-4 text-sm" aria-label="Link de agendamento">
    {error ? <p role="alert">Não foi possível carregar o negócio desta conversa.</p>
      : !context ? <p role="status">Carregando…</p>
      : context.lead && context.stage ? (
        <SalesTools
          lead={context.lead.id}
          stage={context.stage.id}
          conversation={conversationId}
          fixed="booking"
          embedded
          bookingAvailable={googleReady}
          onSent={onSent}
        />
      ) : <p>Adicione o contato a um funil para gerar links de agendamento.</p>}
  </section>;
}

export function ChatAgenda({group=false,noticeOrigin,shortcut,target,contactId,leadId,canLinkDeal=false,name,onSent,uazapi=false,whatsapp=false,allowAudio=false,meetingOnly=false,onBooked,sidebar=false,renderTrigger}:{
  noticeOrigin?: "agenda" | "inbox";
  renderTrigger?: (open: () => void) => ReactNode;
  group?:boolean;shortcut?:{mode:"meet"|"message";className?:string};contactId?: string; leadId?: string | null; canLinkDeal?: boolean; meetingOnly?:boolean;sidebar?:boolean;onBooked?:(booking:{id:string;meetingLink?:string|null})=>void;target:Target;uazapi?:boolean;whatsapp?:boolean;allowAudio?:boolean;name:string;onSent:()=>void}) {
  const [mounted,setMounted]=useState(false);
  useEffect(()=>setMounted(true),[]);
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode,setMode] = useState<"message"|"meet"|"booking">(shortcut?.mode ?? (meetingOnly?"meet":"message"));
  const [config,setConfig] = useState<Config>();
  const [slots,setSlots] = useState<Slot[]>([]);
  const [date,setDate] = useState(""), [time,setTime] = useState(""), [body,setBody] = useState("");
  const [content,setContent]=useState<MessageFormat>("text");
  const [interactiveDrafts,setInteractiveDrafts]=useState(() => ({
    buttons: newInteractive.buttons(),
    carousel: newInteractive.carousel(),
  }));
  const [audio,setAudio]=useState<AudioDraft|null>(null);
  const [dialogOpen,setDialogOpen]=useState(false);
  const [title,setTitle]=useState(""), [host,setHost]=useState("");
  const [customerReminders,setCustomerReminders]=useState(!meetingOnly && !shortcut);
  const [notifyCustomer, setNotifyCustomer] = useState(false);
  const [meetingLink,setMeetingLink]=useState("");
  const [slot,setSlot] = useState(""), [invite,setInvite] = useState("");
  const [booked,setBooked] = useState(false), [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState(""), [error,setError] = useState("");
  const key = useRef("");
  const inviteKey = useRef("");
  const [loading, setLoading] = useState(false);
  const pendingLoad = useRef<AbortController | null>(null);
  useEffect(() => () => pendingLoad.current?.abort(), []);

  const open = useCallback(async () => {
    pendingLoad.current?.abort();
    const controller = new AbortController();
    pendingLoad.current = controller;
    const {signal} = controller;
    const timeout = window.setTimeout(() => controller.abort(new DOMException("Timeout", "TimeoutError")), 20000);
    dialog.current?.showModal();
    setDialogOpen(true);
    setNotifyCustomer(false);
    setLoading(true);
    setError("");
    setConfig(undefined);
    setSlots([]);
    setSlot("");
    try {
      const {settings, delivery} = await request("/api/calendar/settings?include=delivery", undefined, signal);
      signal.throwIfAborted();
      setConfig({ ...settings, delivery });
      const now = new Intl.DateTimeFormat("sv-SE",{timeZone:settings.timezone}).format(new Date());
      setDate(previous=>previous || now);
      if (shortcut?.mode !== "message" && settings.connector === "google") {
        const data = await request("/api/calendar/availability", undefined, signal);
        signal.throwIfAborted();
        setSlots(data.slots);
      }
    } catch (e) {
      if (!signal.aborted || signal.reason?.name === "TimeoutError") {
        setError(signal.aborted ? "A agenda demorou para responder. Tente novamente."
          : e instanceof Error ? e.message : "Falha ao carregar a agenda.");
      }
    } finally {
      window.clearTimeout(timeout);
      if (pendingLoad.current === controller) {
        pendingLoad.current = null;
        setLoading(false);
      }
    }
  }, [shortcut?.mode]);
  const conversationId = "conversationId" in target ? target.conversationId : null;
  const canNotify = Boolean(noticeOrigin && !group && conversationId && (config?.delivery?.chat || config?.delivery?.email));
  const audioAvailable = allowAudio && !!conversationId;
  const interactiveAvailable = !group && uazapi && !!conversationId;
  const formats = messageFormats.filter(({ key }) => key === "text" || (key === "audio" ? audioAvailable : interactiveAvailable));
  const selectedFormat = formats.find(({ key }) => key === content) ?? messageFormats[0];
  const audioMode = selectedFormat.key === "audio";
  const interactiveMode = selectedFormat.key === "buttons" || selectedFormat.key === "carousel" ? selectedFormat.key : null;
  useEffect(() => {
    if (!mounted || !conversationId || sidebar || shortcut) return;
    const location = new URL(window.location.href);
    if (location.searchParams.get("acao") !== "agendar" || location.searchParams.get("conversation") !== conversationId) return;
    location.searchParams.delete("acao");
    window.history.replaceState(window.history.state, "", location);
    void open();
  }, [mounted, conversationId, sidebar, shortcut, open]);
  async function submit() {
    if (busy || loading || mode === "booking" || (mode === "message" && audioMode && !audio)) return;
    if (mode === "meet" && booked && (!invite || !meetingLink || meetingOnly)) return;
    setBusy(true);setError("");setNotice("");
    try {
      if (!key.current) key.current=crypto.randomUUID();
      if (mode==="message") {
        if (interactiveMode && conversationId) {
          const parsed = interactiveSchema.safeParse(interactiveDrafts[interactiveMode]);
          if (!parsed.success) {
            setError("Revise a mensagem, os rótulos, valores e links dos botões e cartões.");
            return;
          }
          await request("/api/agenda/chat", {
            action: "interactive", target: { conversationId }, id: key.current, date, time, interactive: parsed.data,
          });
          setInteractiveDrafts(previous => ({ ...previous, [interactiveMode]: newInteractive[interactiveMode]() }));
        } else if (audioMode && audio && conversationId) {
          const form = new FormData();
          form.set("id", key.current);
          form.set("date", date);
          form.set("time", time);
          form.set("file", audio.file);
          if (audio.voice) form.set("voice", "1");
          await request("/api/agenda/chat/audio?conversationId=" + encodeURIComponent(conversationId), form);
          setAudio(null);
        } else {
          await request("/api/agenda/chat",{action:"message",target,id:key.current,date,time,body});
          setBody("");
        }
        window.dispatchEvent(new Event("agenda:mensagens-atualizadas"));
        const confirmation = interactiveMode === "buttons" ? "Botões agendados."
          : interactiveMode === "carousel" ? "Carrossel agendado."
          : audioMode ? "Áudio agendado." : "Mensagem agendada.";
        setNotice(confirmation + " Acompanhe o envio na Agenda.");
        key.current="";
      } else if (!booked) {
        const booking=await request("/api/agenda/chat",{action:"meet",target,leadId:canLinkDeal && conversationId ? leadId ?? undefined : undefined,
          ...(canNotify && notifyCustomer ? { notifyCustomer: true, origin: noticeOrigin } : {}),
          customerReminders,startUtc:slot,title:title.trim(),hostName:host.trim()});
        onBooked?.({id:booking.bookingId, meetingLink:booking.meetingLink});
        setBooked(true);inviteKey.current=crypto.randomUUID();
        if (booking.noticeQueued) {
          setInvite("");
          setMeetingLink("");
          setNotice("Reunião criada. Acompanhe a confirmação automática e os canais de envio na Agenda.");
        } else if (booking.meetingLink) {setInvite(booking.inviteText);setMeetingLink(booking.meetingLink);setNotice("Reunião criada. O convite está pronto para enviar.");}
        else setNotice("Horário reservado. Consulte o link em Gerenciar reuniões na Agenda.");
      } else {
        const text=invite+"\n"+meetingLink;
        if ("conversationId" in target) {
          const path="/api/conversations/"+encodeURIComponent(target.conversationId)+"/messages";
          if (!group && uazapi && config?.delivery?.buttons !== false && meetingLink.startsWith("https://")) {
            try {
              await request(path+"/interactive",{type:"buttons",text:invite,buttons:[{type:"URL",text:"Entrar no Google Meet",id:meetingLink}]});
            } catch (e) {
              if (!(e instanceof RequestError) || !["button_rejected","not_connected","not_found"].includes(e.code ?? "")) throw e;
              await request(path,{text});
            }
          } else await request(path,{text});
        } else await request("/api/zernio/inbox",{accountId:target.accountId,conversationId:target.thread,proof:target.proof,parentId:target.parent,text,requestId:inviteKey.current});
        setInvite("");setNotice("Convite enviado na conversa.");onSent();
      }
    } catch(e){setError(e instanceof Error ? e.message : "Falha na solicitação.");}
    finally {setBusy(false);}
  }
  const inputClass="mt-1 w-full rounded-lg border bg-background p-2 text-sm";
  return <>
    {renderTrigger ? renderTrigger(open) : shortcut ? (
      <button type="button" aria-haspopup="dialog" className={shortcut.className} onClick={() => void open()}>
        {shortcut.mode === "meet" ? <Video size={15} aria-hidden /> : <CalendarClock size={15} aria-hidden />}
        {shortcut.mode === "meet" ? "Criar reunião" : "Agendar mensagem"}
      </button>
    ) : sidebar ? (
      <button type="button" className={panel.offerAction} title="Agenda da conversa" aria-haspopup="dialog" onClick={() => void open()}>
        <CalendarClock aria-hidden />
        Agendar
      </button>
    ) : <button type="button" title="Agenda da conversa" aria-label={meetingOnly?"Preparar reunião":"Agenda da conversa"} onClick={()=>void open()} className={meetingOnly ? "inline-flex items-center gap-1.5 rounded p-1.5 text-text-3 hover:bg-secondary hover:text-foreground" : chatTool}><CalendarClock size={18} strokeWidth={1.7}/>{meetingOnly && " Preparar reunião"}</button>}
    {mounted && createPortal(<ConversationDialog
      ref={dialog}
      title={shortcut ? (mode === "meet" ? "Criar reunião" : "Agendar mensagem") : "Agenda da conversa"}
      subtitle={name}
      icon={CalendarClock}
      size="agenda"
      closeDisabled={busy}
      onCancel={e => { if (busy) e.preventDefault(); }}
      onClose={() => {
        if (dialog.current?.open) return;
        pendingLoad.current?.abort();
        setDialogOpen(false);
      }}
    >
      <div className="space-y-4 p-4 sm:p-5">
        {!meetingOnly && !shortcut && (
          <PopupChoice
            label="Tipo de agendamento"
            disabled={busy}
            options={[
              { label: "Agendar mensagem", icon: MessageCircle },
              { label: "Google Meet", icon: Video },
              ...(contactId && conversationId ? [{ label: "Link de agendamento", icon: Link2 }] : []),
            ]}
            value={{ message: "Agendar mensagem", meet: "Google Meet", booking: "Link de agendamento" }[mode]}
            onChange={label => {
              setMode(label === "Link de agendamento" ? "booking" : label === "Google Meet" ? "meet" : "message");
              setError("");
              setNotice("");
            }}
          />
        )}
        {loading ? <p role="status" className="text-sm text-text-3">Carregando agenda…</p>
          : !config || (mode === "meet" && error && !slots.length && !booked) ? <Button type="button" variant="outline" onClick={() => void open()}>Tentar novamente</Button>
          : mode==="booking" && group && conversationId ? <GroupBookingLink conversationId={conversationId} ready={config.connector==="google"} onSent={onSent}/>
          : mode === "booking" && contactId && conversationId ? (
          <ConversationBookingLinks
            contactId={contactId}
            conversationId={conversationId}
            googleReady={config?.connector === "google"}
            onSent={onSent}
          />
        ) : <form className="space-y-4 rounded-xl border bg-card p-4 text-sm" onSubmit={e=>{e.preventDefault();e.stopPropagation();void submit();}}>
          {group && <p className="font-medium">Destino do envio: grupo {name}</p>}
          {config && <p className="text-xs text-text-3">Fuso da agenda · {config.timezone}</p>}
          {mode==="message" ? <>
            <div className="grid grid-cols-2 gap-2"><label>Data<input required type="date" className={inputClass} value={date} onChange={e=>{setDate(e.target.value);key.current="";}}/></label><label>Horário<input required type="time" className={inputClass} value={time} onChange={e=>{setTime(e.target.value);key.current="";}}/></label></div>
            {formats.length > 1 && <PopupChoice
              label="Conteúdo da mensagem"
              options={formats}
              value={selectedFormat.label}
              disabled={busy}
              onChange={label => {
                const option = formats.find(format => format.label === label);
                if (!option) return;
                setContent(option.key);
                setError("");
                setNotice("");
                key.current = "";
              }}
            />}
            {audioMode ? dialogOpen && <ScheduledAudioInput audio={audio} disabled={busy} onError={setError}
              onChange={draft => { setAudio(draft); setError(""); setNotice(""); key.current = ""; }} />
              : interactiveMode ? <InteractiveFields draft={interactiveDrafts[interactiveMode]} disabled={busy} catalogEndpoint={conversationId ?
                "/api/uazapi/catalog?"+new URLSearchParams({conversation:conversationId}) : undefined}
                onChange={draft => {
                  setInteractiveDrafts(previous => ({ ...previous, [interactiveMode]: draft }));
                  setError("");
                  setNotice("");
                  key.current = "";
                }} />
              : <WhatsAppTextarea label="Mensagem" format={whatsapp} formatLimit={4096} required rows={4} maxLength={10000} value={body} onValueChange={value => { setBody(value); key.current = ""; }} className={inputClass} />}
            <Button disabled={busy || !config || (audioMode ? !audio : interactiveMode ? !interactiveDrafts[interactiveMode].text.trim() : !body.trim())}>
              {busy ? "Agendando…" : interactiveMode === "buttons" ? "Agendar botões" : interactiveMode === "carousel" ? "Agendar carrossel" : audioMode ? "Agendar áudio" : "Agendar envio"}
            </Button>
          </> : config?.connector !== "google" ? <Link className="text-brand-text underline" href="/settings/calendar">Configurar Google Calendar e Meet</Link> : booked ? <>
            {invite && <><p className="whitespace-pre-line break-words rounded-lg bg-muted p-3 text-sm">{invite}{"\n"}{meetingLink}</p>{!meetingOnly && <Button disabled={busy}>Enviar link na conversa</Button>}</>}
            <Button type="button" variant="ghost" disabled={busy} onClick={()=>{if (shortcut) setCustomerReminders(false);setBooked(false);setInvite("");setTitle("");setMeetingLink("");setSlot("");key.current="";setNotice("");void open();}}>Outra reunião</Button>
          </> : <><label className="block">Título da reunião<input className={inputClass} required maxLength={150} value={title} placeholder="Ex.: Apresentação da proposta" onChange={e=>setTitle(e.target.value)}/></label>
            <label className="block">Reunião com<input className={inputClass} maxLength={120} value={host} placeholder="Usar meu nome no CRM" onChange={e=>setHost(e.target.value)}/></label>
            {canNotify && <label className="flex items-start gap-2 rounded-lg border border-border bg-subtle p-3">
              <input type="checkbox" checked={notifyCustomer} className="mt-0.5 size-4 shrink-0 accent-brand" disabled={busy}
                onChange={e => setNotifyCustomer(e.target.checked)} />
              <span><strong>Confirmar automaticamente com o cliente</strong>
                <span className="mt-1 block text-xs leading-5 text-text-2">
                  {config?.delivery?.chat
                    ? config.delivery.email ? "Na conversa e por e-mail, se cadastrado." : "Na conversa com este contato."
                    : "Por e-mail, se o contato tiver um endereço válido."}
                </span>
              </span>
            </label>}
            {!group && (meetingOnly || shortcut || noticeOrigin) && <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 shrink-0 accent-brand" checked={customerReminders} disabled={busy}
                onChange={e => setCustomerReminders(e.target.checked)} />
              Enviar ao cliente os lembretes configurados na agenda
            </label>}
            <label className="block">Horário disponível<select required value={slot} onChange={e=>setSlot(e.target.value)} className={inputClass}><option value="">Selecione um horário</option>{slots.map(s=><option key={s.startUtc} value={s.startUtc}>{s.dayIso.split("-").reverse().join("/")} · {s.time}</option>)}</select></label><Button disabled={busy || !slot || !title.trim()}>Gerar reunião</Button></>}
        </form>}
        {notice && <p role="status" className="mt-3 text-sm">{notice} <Link href="/agenda" className="underline">Ver agenda</Link></p>}
        {error && <p role="alert" className="mt-3 text-sm text-danger-text">{error}</p>}
      </div>
    </ConversationDialog>, document.body)}
  </>;
}

function GroupBookingLink({conversationId,ready,onSent}:{conversationId:string;ready:boolean;onSent:()=>void}){
 const [title,setTitle]=useState("");
 const [url,setUrl]=useState("");
 const [busy,setBusy]=useState(false);
 const [sent,setSent]=useState(false);
 const [error,setError]=useState("");
 async function act(){
  if(busy || sent)return;
  setBusy(true);setError("");
  try{
    if(!url){
      const result=await request("/api/agenda/chat",{action:"group-link",target:{conversationId},title:title.trim()});
      setUrl(result.url);
    }else{
      await request("/api/conversations/"+encodeURIComponent(conversationId)+"/messages",{text:title.trim()+"\nEscolha um horário para o grupo: "+url});
      setSent(true);onSent();
    }
  }catch(e){setError(e instanceof Error?e.message:"Não foi possível concluir.");}
  finally{setBusy(false);}
 }
 if(!ready)return <Link href="/settings/calendar">Configurar Google Calendar e Meet</Link>;
 return <section className="grid gap-3 rounded-xl border p-4 text-sm">
 <p>O grupo inteiro verá o link. A primeira reserva define o horário da reunião para todos. Válido por 30 dias.</p>
 <label>Título da reunião<input value={title} disabled={busy||!!url} onChange={e=>setTitle(e.target.value)} maxLength={150} className="mt-1 w-full rounded-xl border bg-card p-2"/></label>
 {url&&<input aria-label="Link da reunião do grupo" readOnly value={url} onFocus={e=>e.target.select()} className="min-w-0 rounded-xl border bg-card p-2"/>}
 {error&&<p role="alert">{error}</p>}
 <Button type="button" disabled={busy||sent||!title.trim()} onClick={act}>{busy?"Aguarde…":sent?"Link enviado":url?"Enviar link ao grupo":"Gerar link"}</Button>
 </section>
}
