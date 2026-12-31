"use client";

import { CalendarCheck, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useEvents } from "@/components/use-events";
import { meetingHref, meetingProgress, meetingTime, type MeetingSummary } from "@/lib/meeting-progress";
import styles from "./contact-panel.module.css";

export function ConversationMeeting({ id }: { id: string }) {
  const [meeting, setMeeting] = useState<MeetingSummary | null>(null);
  const [reload, setReload] = useState(0);
  const [now, setNow] = useState(Date.now);
  const refresh = () => setReload(n => n + 1);
  useEvents({ onBookingUpdated: refresh, onReconnect: refresh });
  useEffect(() => {
    const request = new AbortController();
    void fetch("/api/conversations/" + encodeURIComponent(id) + "/meeting", { cache: "no-store", signal: request.signal })
      .then(async response => {
        const data: MeetingSummary | null = response.ok ? await response.json() : null;
        if (!request.signal.aborted) { setMeeting(data); setNow(Date.now()); }
      })
      .catch(() => { if (!request.signal.aborted) setMeeting(null); });
    return () => request.abort();
  }, [id, reload]);

  useEffect(() => {
    if (meeting?.status !== "agendada" || meeting.end <= now) return;
    const timer = setTimeout(refresh, Math.min((meeting.start > now ? meeting.start : meeting.end) - now + 500, 2_147_483_647));
    return () => clearTimeout(timer);
  }, [meeting, now]);

  if (!meeting) return null;
  return <section aria-label="Reunião da conversa" className={styles.nextCard}>
    <Link href={meetingHref(meeting.id, meeting.day)} className="block" prefetch={false}>
      <h4 className={styles.sectionTitle}><CalendarCheck size={16} aria-hidden /> {meetingProgress(meeting, now)}</h4>
      <div className={styles.nextSummary}>
        <p>{meeting.title}</p>
        <span>{meetingTime(meeting.start, meeting.timezone)}</span>
        <span>Ver na Agenda <ChevronRight size={14} aria-hidden /></span>
      </div>
    </Link>
  </section>;
}
