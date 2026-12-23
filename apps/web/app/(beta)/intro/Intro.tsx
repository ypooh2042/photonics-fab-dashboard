"use client";

import {
  createContext,
  use,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEventHandler,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { claimIntro, markIntroSeen } from "@/lib/beta/intro-seen";
import CancelButton from "../CancelButton";

const SECONDS = 94;
// A sideways phone keeps phone playback even when the layout has two columns.
const PHONE = "(max-width: 734px), (max-height: 500px) and (pointer: coarse)";
const MOVIE = "/intro/intro.mp4";
const POSTER = "/intro/intro.jpg";
const secondary = actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" });
const quiet = actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" });

function preventHeldEnter(event: KeyboardEvent) {
  if (event.repeat && event.key === "Enter") event.preventDefault();
}

// A connection can hang without an error, including before the first frame.
// Slow connections keep downloading while the first frame or a seek waits.
// Count either new data or playback advancing, but never rearm on a paused tab
// or when the reader has paused the player.
function watchPlayback(video: HTMLVideoElement, fail: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let position = 0;
  function clear() {
    clearTimeout(timer);
    timer = undefined;
  }
  function arm() {
    clear();
    position = video.currentTime;
    timer = setTimeout(() => {
      if (video.currentTime !== position) arm();
      else fail();
    }, 10000);
  }
  function progress(event: Event) {
    if (timer !== undefined && (event.type === "progress" || video.currentTime !== position)) arm();
  }
  video.addEventListener("play", arm);
  video.addEventListener("progress", progress);
  video.addEventListener("timeupdate", progress);
  video.addEventListener("error", fail);
  for (const event of ["pause", "ended", "emptied"]) video.addEventListener(event, clear);
  return () => {
    clear();
    video.removeEventListener("play", arm);
    video.removeEventListener("progress", progress);
    video.removeEventListener("timeupdate", progress);
    video.removeEventListener("error", fail);
    for (const event of ["pause", "ended", "emptied"]) video.removeEventListener(event, clear);
  };
}

type Playback = {
  readerId?: number;
  launched: boolean;
  show: MouseEventHandler<HTMLButtonElement>;
};
const IntroContext = createContext<Playback | null>(null);

function useIntro() {
  const playback = use(IntroContext);
  if (!playback) throw new Error("Missing Intro provider");
  const { t, lang } = useLanguage();
  return {
    ...playback,
    t,
    title: t("betaIntroTitle").replace("{seconds}", String(SECONDS)),
    captions: lang === "en" ? t("betaIntroCaptions") : null,
  };
}

// All launches go through the same dialog. Keep play and fullscreen inside
// the original press, including on Safari where activation is short-lived.
export default function Intro({ readerId, children }: { readerId?: number; children: ReactNode }) {
  const [state, setState] = useState<"idle" | "open" | "closed">("idle");
  const [failed, setFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const movie = useRef<HTMLVideoElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const id = useId();
  const helpClick = useRef<{ x: number; y: number; time: number } | null>(null);

  function play(video: HTMLVideoElement) {
    const phone = window.matchMedia(PHONE).matches;
    // On iPhone, play without playsInline invokes the native fullscreen player.
    video.playsInline = !phone;
    void video.play().catch((error) => {
      if (error.name !== "AbortError" && video === movie.current) setFailed(true);
    });
    if (phone && document.fullscreenEnabled && !document.fullscreenElement) {
      void video.requestFullscreen().catch(() => {
        // A browser may deny fullscreen. Keep playback in the dialog.
        dialog.current?.focus();
      });
    }
  }

  const show: Playback["show"] = (event) => {
    opener.current = event.currentTarget;
    // The second press of ? now lands on the backdrop. Some pointers send
    // two single clicks when the target changes between them.
    helpClick.current = event.currentTarget.classList.contains("guide-help") && event.detail
      ? { x: event.clientX, y: event.clientY, time: event.timeStamp }
      : null;
    markIntroSeen(readerId);
    flushSync(() => {
      setFailed(false);
      setState("open");
    });
    dialog.current?.showModal();
    const video = movie.current!;
    play(video);
  };

  function close() {
    // close is queued. A new press may already have reopened this dialog.
    if (dialog.current?.open) return;
    movie.current?.pause();
    setState("closed");
    opener.current?.focus();
  }

  return (
    <IntroContext value={{ readerId, launched: state !== "idle", show }}>
      {children}
      <dialog
        className="slot-pick-dialog guide-dialog intro-dialog"
        aria-labelledby={id}
        ref={dialog}
        onClose={close}
        onKeyDown={preventHeldEnter}
        onClick={(event) => {
          const last = helpClick.current;
          helpClick.current = null;
          if (event.detail > 1 || (last && event.timeStamp - last.time < 400 &&
            Math.hypot(event.clientX - last.x, event.clientY - last.y) <= 5)) return;
          const box = event.currentTarget.getBoundingClientRect();
          if (
            event.target === event.currentTarget &&
            (event.clientX < box.left ||
              event.clientX > box.right ||
              event.clientY < box.top ||
              event.clientY > box.bottom)
          ) {
            event.currentTarget.close();
          }
        }}
      >
        {state === "open" && (
          <Player
            id={id}
            movie={movie}
            failed={failed}
            setFailed={setFailed}
            play={play}
            close={() => dialog.current?.close()}
          />
        )}
      </dialog>
    </IntroContext>
  );
}

export function IntroHelp() {
  const { show, t } = useIntro();
  return (
    <button
      type="button"
      className={`${actionClass({ form: "glyph", tone: "neutral" })} guide-help`}
      aria-label={t("betaIntroWatch")}
      aria-haspopup="dialog"
      onClick={show}
      onKeyDown={preventHeldEnter}
    >
      <span aria-hidden="true">?</span>
    </button>
  );
}

export function IntroLink() {
  const { show, t, captions } = useIntro();
  return (
    <div className="meta">
      <button type="button" className="text-link intro-link" aria-haspopup="dialog" onKeyDown={preventHeldEnter} onClick={show}>
        {t("betaIntroWatch")}
      </button>{" "}
      {captions}
    </div>
  );
}

export function IntroPreview() {
  const { readerId, launched, show, t, title, captions } = useIntro();
  const preview = useRef<HTMLVideoElement>(null);
  const launch = useRef<HTMLButtonElement>(null);
  const pause = useRef<HTMLButtonElement>(null);
  // Keep the same controls while the tab or the picture is out of view.
  const [started, setStarted] = useState(false);
  const [stopped, setStopped] = useState(false);

  function returnToPoster() {
    if (document.activeElement === pause.current) launch.current?.focus();
    setStopped(true);
  }

  useEffect(() => {
    const video = preview.current;
    if (!video || stopped || launched || !window.IntersectionObserver) return;
    const phone = window.matchMedia(PHONE);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    const unwatch = watchPlayback(video, returnToPoster);

    function release() {
      if (!video?.hasAttribute("src")) return;
      video.pause();
      // Only emptied resets the controls. A temporary pause keeps them in place.
      video.removeAttribute("src");
      video.load();
    }

    function update() {
      if (!video) return;
      if (phone.matches || motion.matches) {
        release();
        return;
      }
      if (!visible || document.hidden) {
        video.pause();
        return;
      }
      // Defer the first request. Later visits to the viewport resume the
      // same media resource without seeking or writing another storage probe.
      if (!video.hasAttribute("src")) {
        if (!claimIntro(readerId, motion.matches)) return;
        video.muted = true;
        video.src = MOVIE;
      }
      if (video.paused && !video.ended) {
        void video.play().catch((error) => {
          if (error.name !== "AbortError") returnToPoster();
        });
      }
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(video);
    phone.addEventListener("change", update);
    motion.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      unwatch();
      observer.disconnect();
      phone.removeEventListener("change", update);
      motion.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
      release();
    };
  }, [readerId, launched, stopped]);

  function stop() {
    markIntroSeen(readerId);
    returnToPoster();
  }

  return (
    <div className="intro-preview">
      <video
        ref={preview}
        className="intro-video"
        // Chromium names a sourceless video "Unable to play media". The
        // caption and launch button already describe the static poster.
        aria-hidden={!started}
        aria-label={title}
        muted
        playsInline
        preload="none"
        poster={POSTER}
        // Delegate to the existing button so the dialog returns focus to it.
        onClick={() => launch.current?.click()}
        onPlaying={() => setStarted(true)}
        onEmptied={() => setStarted(false)}
        onEnded={stop}
      />
      <div className="intro-caption">
        <div>
          <strong className="body-strong">{title}</strong>
          {readerId !== undefined && <p className="meta">{t("betaIntroLayout")}</p>}
          {captions && <p className="meta">{captions}</p>}
        </div>
        <div className="list-head">
          {started && (
            <button ref={pause} type="button" className={quiet} onClick={stop}>
              {t("betaIntroPause")}
            </button>
          )}
          <button ref={launch} type="button" className={secondary} onClick={show}
            onKeyDown={preventHeldEnter} aria-haspopup="dialog">
            {t(started ? "betaIntroSound" : "betaIntroPlay")}
          </button>
        </div>
      </div>
    </div>
  );
}

// The recording has open captions and a music credit along its lower edge.
// Keep the controls outside the picture.
function Player({
  movie,
  failed,
  setFailed,
  play,
  close,
  id,
}: {
  movie: React.RefObject<HTMLVideoElement | null>;
  failed: boolean;
  setFailed: (failed: boolean) => void;
  play: (video: HTMLVideoElement) => void;
  close: () => void;
  id: string;
}) {
  const { title, captions, t } = useIntro();
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(SECONDS);

  useEffect(() => {
    const video = movie.current;
    if (!video) return;
    return watchPlayback(video, () => {
      video.pause();
      setFailed(true);
    });
  }, [movie, setFailed]);

  // The retry message and button are outside the fullscreen video. An
  // immediate 404 can arrive before the fullscreen transition finishes.
  useEffect(() => {
    const video = movie.current;
    if (!failed || !video) return;
    function revealRetry() {
      if (document.fullscreenElement === video) {
        void document.exitFullscreen().catch(() => {
          // If the browser has already exited, the retry control is available.
          video?.closest("dialog")?.focus();
        });
      }
    }
    document.addEventListener("fullscreenchange", revealRetry);
    revealRetry();
    return () => document.removeEventListener("fullscreenchange", revealRetry);
  }, [failed, movie]);

  return (
    <>
      <div className="list-head">
        <h2 className="body-strong" id={id}>
          {title}
        </h2>
        {captions && <span className="meta">{captions}</span>}
        <CancelButton subject={title} action="close" onPress={close} />
      </div>
      <video
        ref={movie}
        className="intro-video"
        src={MOVIE}
        poster={POSTER}
        preload="none"
        aria-label={title}
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
        onTimeUpdate={(event) => setTime(Math.floor(event.currentTarget.currentTime))}
        onPlay={() => setPlaying(true)}
        onPlaying={() => setFailed(false)}
        onPause={() => setPlaying(false)}
        onVolumeChange={(event) => setMuted(event.currentTarget.muted)}
      />
      {failed && <p className="notice notice-error" role="alert">{t("betaIntroFailed")}</p>}
      <div className="intro-controls">
        <button
          type="button"
          className={quiet}
          onClick={() => {
            const video = movie.current!;
            if (failed) {
              setFailed(false);
              setTime(0);
              video.load();
              play(video);
            } else if (video.paused) play(video);
            else video.pause();
          }}
        >
          {t(playing && !failed ? "betaIntroPause" : "betaIntroPlay")}
        </button>
        <input
          type="range"
          aria-label={t("betaIntroSeek")}
          value={time}
          min={0}
          max={duration}
          step="1"
          onChange={(event) => {
            // Update the controlled slider before React restores its old value.
            // The media element only fires timeupdate after the seek.
            const position = event.currentTarget.valueAsNumber;
            setTime(position);
            movie.current!.currentTime = position;
          }}
        />
        <button
          type="button"
          className={quiet}
          onClick={() => {
            movie.current!.muted = !muted;
          }}
        >
          {t(muted ? "betaIntroUnmute" : "betaIntroMute")}
        </button>
      </div>
    </>
  );
}
