// Keep the hosted player intact. Commands are addressed only to the mounted
// player's origin, and events from other frames cannot change lesson progress.
type Playback = {
  playing?: boolean;
  ended?: boolean;
  seconds?: number;
  duration?: number;
  volume?: number;
};
export function connectPlayer(
  frame: HTMLIFrameElement,
  provider: string,
  onState: (s: Playback) => void,
) {
  const origin = new URL(frame.src).origin;
  const youtube = provider === "YouTube",
    vimeo = provider === "Vimeo";
  const send = (packet: object) =>
    frame.contentWindow?.postMessage(JSON.stringify(packet), origin);
  const command = (method: string, value?: number | string) => {
    if (youtube)
      send({
        event: "command",
        func: method,
        args: value === undefined ? [] : [value],
      });
    else if (vimeo) send({ method, value });
    else
      send({
        context: "player.js",
        version: "0.0.11",
        method,
        value,
        listener: "academy-" + value,
      });
  };
  function subscribe() {
    if (youtube) {
      send({ event: "listening", id: frame.id || "academy" });
      command("addEventListener", "onStateChange");
      return;
    }
    for (const name of ["timeupdate", "play", "pause", "ended", "volumechange"])
      command("addEventListener", name);
    command("getDuration");
    command("getVolume");
  }
  function receive(event: MessageEvent) {
    if (event.source !== frame.contentWindow || event.origin !== origin) return;
    let p = event.data;
    if (typeof p === "string") {
      try {
        p = JSON.parse(p);
      } catch {
        return;
      }
    }
    if (!p || typeof p !== "object") return;
    if (p.event === "ready" || p.event === "onReady") {
      subscribe();
      return;
    }
    const state: Playback = {};
    const info = youtube ? p.info : (p.data ?? p.value);
    const name = p.event ?? p.method;
    if (name === "play") state.playing = true;
    if (name === "pause" || name === "ended") state.playing = false;
    const code = name === "onStateChange" ? info : info?.playerState;
    if ([0, 1, 2].includes(code)) state.playing = code === 1;
    if (name === "ended" || (youtube && name === "onStateChange" && code === 0))
      state.ended = true;
    const seconds = info?.seconds ?? info?.currentTime;
    const duration = name === "getDuration" ? info : info?.duration;
    const volume = name === "getVolume" ? info : info?.volume;
    if (Number.isFinite(seconds) && seconds >= 0) state.seconds = seconds;
    if (Number.isFinite(duration) && duration > 0) state.duration = duration;
    if (Number.isFinite(volume))
      state.volume = Math.min(1, Math.max(0, volume / (youtube ? 100 : 1)));
    if (Object.keys(state).length) onState(state);
  }
  window.addEventListener("message", receive);
  subscribe();
  const retry = window.setTimeout(subscribe, 1200);
  return {
    play: () => command(youtube ? "playVideo" : "play"),
    pause: () => command(youtube ? "pauseVideo" : "pause"),
    seek: (s: number) => {
      if (Number.isFinite(s))
        command(youtube ? "seekTo" : "setCurrentTime", Math.max(0, s));
    },
    volume: (v: number) => {
      if (Number.isFinite(v))
        command("setVolume", Math.max(0, Math.min(1, v)) * (youtube ? 100 : 1));
    },
    destroy: () => {
      window.clearTimeout(retry);
      window.removeEventListener("message", receive);
    },
  };
}
