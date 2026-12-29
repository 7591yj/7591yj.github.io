function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

type FullscreenVideo = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
};

const HUD_HIDE_MS = 2400;
const PREVIEW_INTERVAL_MS = 125;

function bindSlider(
  slider: HTMLElement,
  setActive: (active: boolean) => void,
  update: (ratio: number, final: boolean) => void,
) {
  let pointer: number | null = null;
  let rect: DOMRect | undefined;
  let clientX = 0;
  let frame = 0;
  const invalidate = () => {
    rect = undefined;
  };
  const observer = new ResizeObserver(invalidate);

  const apply = (final: boolean) => {
    rect ??= slider.getBoundingClientRect();
    if (rect.width <= 0) return;
    update(Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)), final);
  };

  slider.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || pointer !== null) return;
    slider.setPointerCapture(event.pointerId);
    pointer = event.pointerId;
    clientX = event.clientX;
    observer.observe(slider);
    window.addEventListener("resize", invalidate);
    window.addEventListener("scroll", invalidate, true);
    setActive(true);
    apply(false);
  });

  slider.addEventListener("pointermove", (event) => {
    if (event.pointerId !== pointer) return;
    clientX = event.clientX;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      apply(false);
    });
  });

  const end = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return;
    pointer = null;
    cancelAnimationFrame(frame);
    frame = 0;
    observer.disconnect();
    window.removeEventListener("resize", invalidate);
    window.removeEventListener("scroll", invalidate, true);
    if (event.type === "pointerup") {
      clientX = event.clientX;
      invalidate();
      apply(true);
    }
    invalidate();
    setActive(false);
  };
  slider.addEventListener("pointerup", end);
  slider.addEventListener("pointercancel", end);
  slider.addEventListener("lostpointercapture", end);
}

function whenVideoNear(frame: HTMLElement, activate: () => void) {
  const load = () => {
    observer?.disconnect();
    frame.removeEventListener("focusin", load);
    frame.removeEventListener("pointerdown", load, true);
    activate();
  };

  const observer =
    "IntersectionObserver" in window
      ? new IntersectionObserver(
          ([entry]) => {
            if (entry.isIntersecting) load();
          },
          { rootMargin: "200px 0px" },
        )
      : null;
  if (!observer) return load();
  observer.observe(frame);
  frame.addEventListener("focusin", load);
  frame.addEventListener("pointerdown", load, true);
}

function setupVideo(root: HTMLElement) {
  const frame = root.querySelector<HTMLElement>("[data-cv-frame]");
  const stage = root.querySelector<HTMLElement>("[data-cv-stage]");
  const controls = root.querySelector<HTMLElement>("[data-cv-controls]");
  const video = root.querySelector<FullscreenVideo>("[data-cv-video]");
  const playBtn = root.querySelector<HTMLButtonElement>("[data-cv-play]");
  const muteBtn = root.querySelector<HTMLButtonElement>("[data-cv-mute]");
  const volumeWrap = root.querySelector<HTMLElement>("[data-cv-volume]");
  const volSlider = root.querySelector<HTMLElement>("[data-cv-vol-slider]");
  const ccBtn = root.querySelector<HTMLButtonElement>("[data-cv-cc]");
  const fsBtn = root.querySelector<HTMLButtonElement>("[data-cv-fs]");
  const scrub = root.querySelector<HTMLElement>("[data-cv-scrub]");
  const timeEl = root.querySelector<HTMLElement>("[data-cv-time]");
  const cueEl = root.querySelector<HTMLElement>("[data-cv-cue]");

  if (!frame || !stage || !controls || !video || !playBtn || !scrub || !timeEl)
    return;

  // Progressive enhancement: remove native controls once custom controls bind.
  video.controls = false;
  root.classList.add("cv--enhanced");

  const labels = {
    play: root.dataset.labelPlay ?? "Play",
    pause: root.dataset.labelPause ?? "Pause",
    mute: root.dataset.labelMute ?? "Mute",
    unmute: root.dataset.labelUnmute ?? "Unmute",
    fullscreen: root.dataset.labelFullscreen ?? "Fullscreen",
    exitFullscreen: root.dataset.labelExitFullscreen ?? "Exit fullscreen",
  };

  let captionsOn = Boolean(ccBtn);
  let lastVolume = video.volume > 0 ? video.volume : 1;
  let scrubbing = false;
  let draggingVolume = false;
  let pointerOnControls = false;
  let hudTimer = 0;

  const isFullscreen = () => document.fullscreenElement === frame;
  const isPlayerKey = (event: KeyboardEvent) =>
    !event.defaultPrevented &&
    !event.isComposing &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.shiftKey &&
    frame.contains(document.activeElement);

  const clearHudTimer = () => {
    window.clearTimeout(hudTimer);
    hudTimer = 0;
  };

  const scheduleHudHide = () => {
    clearHudTimer();
    if (!isFullscreen() || video.paused || video.ended) return;
    if (pointerOnControls || scrubbing || draggingVolume) return;
    hudTimer = window.setTimeout(() => {
      if (
        isFullscreen() &&
        !video.paused &&
        !video.ended &&
        !controls.querySelector(":focus-visible")
      ) {
        root.classList.remove("is-hud");
      }
    }, HUD_HIDE_MS);
  };

  const revealHud = () => {
    if (!isFullscreen()) return;
    root.classList.add("is-hud");
    scheduleHudHide();
  };

  const syncPlay = () => {
    const playing = !video.paused && !video.ended;
    root.classList.toggle("is-playing", playing);
    playBtn.setAttribute("aria-label", playing ? labels.pause : labels.play);
    playBtn.setAttribute("aria-pressed", String(playing));
    if (isFullscreen()) {
      if (playing) scheduleHudHide();
      else {
        clearHudTimer();
        root.classList.add("is-hud");
      }
    }
  };

  let displayedVolume = -1;
  let displayedMute: boolean | undefined;
  const syncVolume = () => {
    const muted = video.muted || video.volume === 0;
    const effective = muted ? 0 : video.volume;
    const pct = Math.round(effective * 100);
    if (pct === displayedVolume && muted === displayedMute) return;
    displayedVolume = pct;
    displayedMute = muted;
    root.classList.toggle("is-muted", muted);
    if (muteBtn) {
      muteBtn.setAttribute("aria-label", muted ? labels.unmute : labels.mute);
      muteBtn.setAttribute("aria-pressed", String(muted));
    }
    if (volSlider) {
      volSlider.style.setProperty("--cv-volume", `${pct}%`);
      volSlider.setAttribute("aria-valuenow", String(pct));
      volSlider.setAttribute("aria-valuetext", `${pct}%`);
    }
  };

  const setVolume = (ratio: number) => {
    const clamped = Math.min(1, Math.max(0, ratio));
    video.volume = clamped;
    video.muted = clamped === 0;
    if (clamped > 0) lastVolume = clamped;
    syncVolume();
  };

  const renderTime = (current: number) => {
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const ratio =
      duration > 0 ? Math.min(1, Math.max(0, current / duration)) : 0;
    scrub.style.setProperty("--cv-progress", ratio.toFixed(4));
    const max = String(Math.round(duration));
    const now = String(Math.round(current));
    if (scrub.getAttribute("aria-valuemax") !== max)
      scrub.setAttribute("aria-valuemax", max);
    if (scrub.getAttribute("aria-valuenow") !== now)
      scrub.setAttribute("aria-valuenow", now);
    const text = `${formatTime(current)} / ${formatTime(duration)}`;
    if (scrub.getAttribute("aria-valuetext") !== text) {
      scrub.setAttribute("aria-valuetext", text);
      timeEl.textContent = text;
    }
  };

  const syncTime = () => {
    if (!scrubbing) renderTime(video.currentTime || 0);
  };

  const syncBuffered = () => {
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    if (duration <= 0 || video.buffered.length === 0) return;
    const end = video.buffered.end(video.buffered.length - 1);
    const ratio = Math.min(1, Math.max(0, end / duration));
    scrub.style.setProperty("--cv-buffered", ratio.toFixed(4));
  };

  const getTrack = () => video.textTracks[0];

  const syncCue = () => {
    if (!cueEl) return;
    const track = getTrack();
    if (!captionsOn || !track?.activeCues?.length) {
      cueEl.textContent = "";
      cueEl.hidden = true;
      return;
    }
    const lines = [...track.activeCues]
      .map((cue) => ("text" in cue ? String((cue as VTTCue).text).trim() : ""))
      .filter(Boolean);
    if (lines.length === 0) {
      cueEl.textContent = "";
      cueEl.hidden = true;
      return;
    }
    cueEl.textContent = lines.join("\n");
    cueEl.hidden = false;
  };

  const syncTrackMode = () => {
    const track = getTrack();
    if (track) track.mode = captionsOn ? "hidden" : "disabled";
    if (ccBtn) ccBtn.setAttribute("aria-pressed", String(captionsOn));
    syncCue();
  };

  const togglePlay = () => {
    if (video.paused || video.ended) {
      void video.play().catch(() => {
        /* Playback rejection handled cleanly by staying paused. */
      });
    } else {
      video.pause();
    }
  };

  const toggleMute = () => {
    if (video.muted || video.volume === 0) {
      video.muted = false;
      if (video.volume === 0) video.volume = lastVolume || 1;
    } else {
      lastVolume = video.volume;
      video.muted = true;
    }
    syncVolume();
  };

  const toggleCaptions = () => {
    if (!ccBtn) return;
    captionsOn = !captionsOn;
    syncTrackMode();
  };

  const toggleFullscreen = () => {
    if (isFullscreen()) {
      void document.exitFullscreen();
      return;
    }
    if (frame.requestFullscreen) {
      void frame.requestFullscreen().catch(() => {
        video.webkitEnterFullscreen?.();
      });
    } else {
      video.webkitEnterFullscreen?.();
    }
  };

  const syncFullscreen = () => {
    const active = isFullscreen();
    root.classList.toggle("is-fullscreen", active);
    if (fsBtn) {
      fsBtn.setAttribute(
        "aria-label",
        active ? labels.exitFullscreen : labels.fullscreen,
      );
      fsBtn.setAttribute("aria-pressed", String(active));
    }
    if (active) {
      if (!frame.contains(document.activeElement))
        frame.focus({ preventScroll: true });
      revealHud();
    } else {
      clearHudTimer();
      root.classList.remove("is-hud");
    }
  };

  let pendingSeek: number | null = null;
  let nextPreview = 0;
  let previewTimer = 0;
  const flushSeek = (final = false) => {
    if (pendingSeek === null) return;
    if (!final) {
      if (video.seeking || previewTimer) return;
      const wait = nextPreview - performance.now();
      if (wait > 0) {
        previewTimer = window.setTimeout(() => {
          previewTimer = 0;
          flushSeek();
        }, wait);
        return;
      }
    }
    const target = pendingSeek * video.duration;
    pendingSeek = null;
    if (!Number.isFinite(target) || video.currentTime === target) return;
    video.currentTime = target;
    nextPreview = performance.now() + PREVIEW_INTERVAL_MS;
  };

  stage.addEventListener("click", (event) => {
    if ((event.target as Element).closest("[data-cv-cue]")) return;
    frame.focus({ preventScroll: true });
    togglePlay();
    revealHud();
  });

  stage.addEventListener("dblclick", (event) => {
    if ((event.target as Element).closest("[data-cv-cue]")) return;
    toggleFullscreen();
  });

  playBtn.addEventListener("click", () => {
    togglePlay();
    revealHud();
  });
  muteBtn?.addEventListener("click", () => {
    toggleMute();
    revealHud();
  });
  ccBtn?.addEventListener("click", () => {
    toggleCaptions();
    revealHud();
  });
  fsBtn?.addEventListener("click", toggleFullscreen);

  controls.addEventListener("pointerenter", () => {
    pointerOnControls = true;
    clearHudTimer();
    if (isFullscreen()) root.classList.add("is-hud");
  });
  controls.addEventListener("pointerleave", () => {
    pointerOnControls = false;
    scheduleHudHide();
  });
  controls.addEventListener("focusin", revealHud);
  controls.addEventListener("focusout", scheduleHudHide);

  frame.addEventListener("pointermove", revealHud);
  frame.addEventListener("pointerdown", revealHud);

  bindSlider(
    scrub,
    (active) => {
      scrubbing = active;
      scrub.classList.toggle("is-scrubbing", active);
      if (active) {
        clearHudTimer();
        return;
      }
      window.clearTimeout(previewTimer);
      previewTimer = nextPreview = 0;
      pendingSeek = null;
      syncTime();
      scheduleHudHide();
    },
    (ratio, final) => {
      if (!Number.isFinite(video.duration) || video.duration <= 0) return;
      if (!final) renderTime(ratio * video.duration);
      pendingSeek = ratio;
      flushSeek(final);
    },
  );

  scrub.addEventListener("keydown", (event) => {
    if (!isPlayerKey(event)) return;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    if (duration <= 0) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      video.currentTime = Math.max(0, video.currentTime - 5);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      video.currentTime = Math.min(duration, video.currentTime + 5);
    } else if (event.key === "Home") {
      event.preventDefault();
      video.currentTime = 0;
    } else if (event.key === "End") {
      event.preventDefault();
      video.currentTime = duration;
    }
  });

  if (volSlider && volumeWrap) {
    bindSlider(
      volSlider,
      (active) => {
        draggingVolume = active;
        volumeWrap.classList.toggle("is-adjusting", active);
        if (active) clearHudTimer();
        else scheduleHudHide();
      },
      setVolume,
    );

    volSlider.addEventListener("keydown", (event) => {
      if (!isPlayerKey(event)) return;
      const current = video.muted ? 0 : video.volume;
      if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
        event.preventDefault();
        setVolume(current - 0.1);
      } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
        event.preventDefault();
        setVolume(current + 0.1);
      } else if (event.key === "Home") {
        event.preventDefault();
        setVolume(0);
      } else if (event.key === "End") {
        event.preventDefault();
        setVolume(1);
      }
    });
  }

  frame.addEventListener("keydown", (event) => {
    revealHud();
    if (!isPlayerKey(event)) return;
    const target = event.target as HTMLElement;
    const onControl = target.closest("button, [role='slider']");
    const key = event.key.toLowerCase();
    if ((key === " " || key === "k") && !onControl) {
      event.preventDefault();
      if (!event.repeat) togglePlay();
    } else if (key === "m") {
      event.preventDefault();
      if (!event.repeat) toggleMute();
    } else if (key === "c" && ccBtn) {
      event.preventDefault();
      if (!event.repeat) toggleCaptions();
    } else if (key === "f" && fsBtn) {
      event.preventDefault();
      if (!event.repeat) toggleFullscreen();
    }
  });

  video.addEventListener("play", syncPlay);
  video.addEventListener("pause", syncPlay);
  video.addEventListener("ended", syncPlay);
  video.addEventListener("volumechange", syncVolume);
  video.addEventListener("loadedmetadata", () => {
    syncTime();
    syncBuffered();
    syncTrackMode();
  });
  video.addEventListener("timeupdate", syncTime);
  video.addEventListener("seeked", () => {
    flushSeek();
    syncTime();
    syncCue();
  });
  video.addEventListener("progress", syncBuffered);
  document.addEventListener("fullscreenchange", syncFullscreen);

  const track = getTrack();
  if (track) {
    track.addEventListener("cuechange", syncCue);
  }

  syncPlay();
  syncVolume();
  syncTime();
  syncBuffered();
  syncFullscreen();
  whenVideoNear(frame, () => {
    if (video.dataset.poster) video.poster = video.dataset.poster;
    video.preload = "metadata";
    syncTrackMode();
  });
}

export function initContentVideos() {
  document
    .querySelectorAll<HTMLElement>(
      "[data-content-video]:not([data-video-ready])",
    )
    .forEach((root) => {
      root.setAttribute("data-video-ready", "");
      setupVideo(root);
    });
}
