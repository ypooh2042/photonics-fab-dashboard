"use client";

import {
  createContext,
  use,
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEventHandler,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { claimIntro, markIntroSeen } from "@/lib/beta/intro-seen";
import CancelButton from "../CancelButton";

const SECONDS = 94;
const PHONE = "(max-width: 734px)";
const MOVIE = "/intro/intro.mp4";
const POSTER = "/intro/intro.jpg";
const secondary = actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" });
const quiet = actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" });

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
  const dialog = useRef<HTMLDialogElement>(null);
  const movie = useRef<HTMLVideoElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const id = useId();

  const show: Playback["show"] = (event) => {
    opener.current = event.currentTarget;
    markIntroSeen(readerId);
    flushSync(() => setState("open"));
    dialog.current?.showModal();
    const video = movie.current!;
    const phone = window.matchMedia(PHONE).matches;
    // On iPhone, play without playsInline invokes the native fullscreen player.
    video.playsInline = !phone;
    void video.play().catch(() => {
      // A blocked start leaves the explicit Play control ready for another press.
      video.pause();
    });
    if (phone && document.fullscreenEnabled) {
      void video.requestFullscreen().catch(() => {
        // A browser may deny fullscreen. Keep playback in the dialog.
        dialog.current?.focus();
      });
    }
  };

  function close() {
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
        onClick={(event) => {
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
        {state === "open" && <Player id={id} movie={movie} close={() => dialog.current?.close()} />}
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
      onKeyDown={(event) => {
        if (event.repeat && event.key === "Enter") event.preventDefault();
      }}
    >
      <span aria-hidden="true">?</span>
    </button>
  );
}

export function IntroLink() {
  const { show, t, captions } = useIntro();
  return (
    <div className="meta">
      <button type="button" className="text-link intro-link" aria-haspopup="dialog" onClick={show}>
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
  // Keep the same controls while the tab or the picture is out of view.
  const [started, setStarted] = useState(false);
  const [stopped, setStopped] = useState(false);

  useEffect(() => {
    const video = preview.current;
    if (!video || stopped || launched || !window.IntersectionObserver) return;
    const phone = window.matchMedia(PHONE);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;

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
          if (error.name !== "AbortError") setStopped(true);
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
      observer.disconnect();
      phone.removeEventListener("change", update);
      motion.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
      release();
    };
  }, [readerId, launched, stopped]);

  function stop() {
    markIntroSeen(readerId);
    setStopped(true);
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
            <button type="button" className={quiet} onClick={stop}>
              {t("betaIntroPause")}
            </button>
          )}
          <button ref={launch} type="button" className={secondary} onClick={show} aria-haspopup="dialog">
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
  close,
  id,
}: {
  movie: React.RefObject<HTMLVideoElement | null>;
  close: () => void;
  id: string;
}) {
  const { title, captions, t } = useIntro();
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(SECONDS);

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
        onPause={() => setPlaying(false)}
        onVolumeChange={(event) => setMuted(event.currentTarget.muted)}
      />
      <div className="intro-controls">
        <button
          type="button"
          className={quiet}
          onClick={() => {
            const video = movie.current!;
            if (video.paused) void video.play().catch(() => setPlaying(false));
            else video.pause();
          }}
        >
          {t(playing ? "betaIntroPause" : "betaIntroPlay")}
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
