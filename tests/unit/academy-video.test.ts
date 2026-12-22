import { describe, expect, it, vi } from "vitest";
import { academyVideo } from "@/lib/academy-video";
import { connectPlayer } from "@/lib/academy-player";

const guid = "e90ee53b-7069-41fb-8123-ffd47ed0ad23";
describe("Aulas por link", () => {
  it.each([
    "youtu.be/abcdefghij1?t=5",
    "www.youtube.com/watch?v=abcdefghij1",
    "youtube.com/shorts/abcdefghij1",
    "m.youtube.com/live/abcdefghij1",
  ])("reconhece %s", (link) => {
    expect(academyVideo("https://" + link)?.src).toBe(
      "https://www.youtube-nocookie.com/embed/abcdefghij1?enablejsapi=1&playsinline=1",
    );
  });
  it.each([
    "vimeo.com/123456/abcd987",
    "player.vimeo.com/video/123456?h=abcd987",
  ])("preserva hash Vimeo %s", (link) => {
    expect(academyVideo("https://" + link)?.src).toContain(
      "video/123456?h=abcd987&",
    );
  });
  it.each(["iframe.mediadelivery.net/play", "player.mediadelivery.net/embed"])(
    "Bunny %s",
    (link) => {
      expect(
        academyVideo(
          "https://" + link + "/123/" + guid + "?token=test&expires=123",
        )?.src,
      ).toContain(
        "/embed/123/" +
          guid +
          "?autoplay=false&preload=false&responsive=true&token=test&expires=123",
      );
    },
  );
  it("reproduz MP4 em CDN", () =>
    expect(academyVideo("https://example.b-cdn.net/test.mp4?q=hi")?.kind).toBe(
      "video",
    ));
  it.each([
    "https://youtube.com.evil.invalid/watch?v=abcdefghij1",
    "https://youtube.com/watch?v=bad",
    "https://x:y@vimeo.com/123",
    "http://vimeo.com/123",
    "javascript:alert(1)",
    "https://iframe.mediadelivery.net/play/1/test",
  ])("recusa %s", (link) => expect(academyVideo(link)).toBeNull());
});
describe("Controles do player", () => {
  it.each([
    [
      "YouTube",
      "https://www.youtube-nocookie.com",
      { event: "infoDelivery", info: { currentTime: 15, duration: 60 } },
      "seekTo",
    ],
    [
      "Vimeo",
      "https://player.vimeo.com",
      { event: "timeupdate", data: { seconds: 15, duration: 60 } },
      "setCurrentTime",
    ],
    [
      "Bunny Stream",
      "https://player.mediadelivery.net",
      {
        context: "player.js",
        event: "timeupdate",
        value: { seconds: 15, duration: 60 },
      },
      "setCurrentTime",
    ],
  ] as const)(
    "sincroniza %s e ignora eventos externos",
    (provider, origin, packet, seek) => {
      const w = Object.assign(new EventTarget(), { setTimeout, clearTimeout });
      vi.stubGlobal("window", w);
      const postMessage = vi.fn(),
        source = { postMessage },
        onState = vi.fn();
      const player = connectPlayer(
        { src: origin, contentWindow: source } as unknown as HTMLIFrameElement,
        provider,
        onState,
      );
      try {
        const emit = (origin: string, source: unknown) =>
          w.dispatchEvent(
            Object.assign(new Event("message"), {
              origin,
              source,
              data: JSON.stringify(packet),
            }),
          );
        emit("https://example.org", source);
        emit(origin, {});
        expect(onState).not.toHaveBeenCalled();
        emit(origin, source);
        expect(onState).toHaveBeenCalledWith({ seconds: 15, duration: 60 });
        player.seek(22);
        expect(postMessage).toHaveBeenLastCalledWith(
          expect.stringContaining(seek),
          origin,
        );
        const ended =
          provider === "YouTube"
            ? { event: "onStateChange", info: 0 }
            : { event: "ended" };
        w.dispatchEvent(
          Object.assign(new Event("message"), { origin, source, data: ended }),
        );
        expect(onState).toHaveBeenLastCalledWith({
          playing: false,
          ended: true,
        });
        player.destroy();
        emit(origin, source);
        expect(onState).toHaveBeenCalledTimes(2);
      } finally {
        player.destroy();
        vi.unstubAllGlobals();
      }
    },
  );
});
