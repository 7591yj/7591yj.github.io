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

  const clearHudTimer = () => {
    window.clearTimeout(hudTimer);
    hudTimer = 0;
  };

  const scheduleHudHide = () => {
    clearHudTimer();
    if (!isFullscreen() || video.paused || video.ended) return;
    if (pointerOnControls || scrubbing || draggingVolume) return;
    hudTimer = window.setTimeout(() => {
      if (isFullscreen() && !video.paused && !video.ended) {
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

  const syncVolume = () => {
    const muted = video.muted || video.volume === 0;
    const effective = muted ? 0 : video.volume;
    const pct = Math.round(effective * 100);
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

  const syncTime = () => {
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const current = video.currentTime || 0;
    const ratio =
      duration > 0 ? Math.min(1, Math.max(0, current / duration)) : 0;
    scrub.style.setProperty("--cv-progress", `${(ratio * 100).toFixed(2)}%`);
    scrub.setAttribute("aria-valuemax", String(Math.round(duration)));
    scrub.setAttribute("aria-valuenow", String(Math.round(current)));
    scrub.setAttribute(
      "aria-valuetext",
      `${formatTime(current)} / ${formatTime(duration)}`,
    );
    timeEl.textContent = `${formatTime(current)} / ${formatTime(duration)}`;
  };

  const syncBuffered = () => {
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    if (duration <= 0 || video.buffered.length === 0) return;
    const end = video.buffered.end(video.buffered.length - 1);
    const ratio = Math.min(1, Math.max(0, end / duration));
    scrub.style.setProperty("--cv-buffered", `${(ratio * 100).toFixed(2)}%`);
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
      revealHud();
    } else {
      clearHudTimer();
      root.classList.remove("is-hud");
    }
  };

  const seekFromClientX = (clientX: number) => {
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    if (duration <= 0) return;
    const rect = scrub.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    video.currentTime = ratio * duration;
    syncTime();
  };

  const volumeFromClientX = (clientX: number) => {
    if (!volSlider) return;
    const rect = volSlider.getBoundingClientRect();
    if (rect.width <= 0) return;
    setVolume((clientX - rect.left) / rect.width);
  };

  stage.addEventListener("click", (event) => {
    if ((event.target as Element).closest("[data-cv-cue]")) return;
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

  frame.addEventListener("pointermove", revealHud);
  frame.addEventListener("pointerdown", revealHud);

  scrub.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    scrubbing = true;
    clearHudTimer();
    scrub.classList.add("is-scrubbing");
    scrub.setPointerCapture(event.pointerId);
    seekFromClientX(event.clientX);
  });

  scrub.addEventListener("pointermove", (event) => {
    if (!scrubbing) return;
    seekFromClientX(event.clientX);
  });

  const endScrub = (event: PointerEvent) => {
    if (!scrubbing) return;
    scrubbing = false;
    scrub.classList.remove("is-scrubbing");
    if (scrub.hasPointerCapture(event.pointerId)) {
      scrub.releasePointerCapture(event.pointerId);
    }
    scheduleHudHide();
  };
  scrub.addEventListener("pointerup", endScrub);
  scrub.addEventListener("pointercancel", endScrub);

  scrub.addEventListener("keydown", (event) => {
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
    volSlider.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      draggingVolume = true;
      clearHudTimer();
      volumeWrap.classList.add("is-adjusting");
      volSlider.setPointerCapture(event.pointerId);
      volumeFromClientX(event.clientX);
    });

    volSlider.addEventListener("pointermove", (event) => {
      if (!draggingVolume) return;
      volumeFromClientX(event.clientX);
    });

    const endVolume = (event: PointerEvent) => {
      if (!draggingVolume) return;
      draggingVolume = false;
      volumeWrap.classList.remove("is-adjusting");
      if (volSlider.hasPointerCapture(event.pointerId)) {
        volSlider.releasePointerCapture(event.pointerId);
      }
      scheduleHudHide();
    };
    volSlider.addEventListener("pointerup", endVolume);
    volSlider.addEventListener("pointercancel", endVolume);

    volSlider.addEventListener("keydown", (event) => {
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
    const target = event.target as HTMLElement;
    const onControl = target.closest("button, [role='slider']");
    if ((event.key === " " || event.key === "k") && !onControl) {
      event.preventDefault();
      togglePlay();
    } else if (event.key === "m" || event.key === "M") {
      event.preventDefault();
      toggleMute();
    } else if ((event.key === "c" || event.key === "C") && ccBtn) {
      event.preventDefault();
      toggleCaptions();
    } else if ((event.key === "f" || event.key === "F") && fsBtn) {
      event.preventDefault();
      toggleFullscreen();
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
  syncTrackMode();
  syncFullscreen();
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
