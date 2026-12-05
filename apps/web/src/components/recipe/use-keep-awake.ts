"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

/**
 * Écran maintenu allumé pendant la préparation (retour de Julien du 05/12 : « l'écran n'arrête
 * pas de s'éteindre »). Option activée par défaut, gardée sur l'appareil.
 *
 * Deux moyens, cumulés quand il le faut :
 * - le verrou d'écran du navigateur (Wake Lock), redemandé à chaque retour sur la page, quand
 *   le système le relâche, et à chaque toucher (certains navigateurs l'exigent dans un geste) ;
 * - une toute petite vidéo noire, muette et en boucle (`public/keep-awake.mp4`), lancée au
 *   toucher : un téléphone ne se met pas en veille pendant une lecture vidéo. Toujours utilisée
 *   sur iPhone et iPad (le verrou y est absent ou inopérant dans l'application installée sur
 *   l'écran d'accueil avant iOS 18.4), ailleurs seulement si le verrou est refusé.
 */

type Lock = {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (type: "release", cb: () => void) => void;
};

const KEY = "culinova.prep.awake";
const listeners = new Set<() => void>();
const store = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  get(): boolean {
    try {
      return window.localStorage.getItem(KEY) !== "0";
    } catch {
      return true;
    }
  },
  set(value: boolean) {
    try {
      window.localStorage.setItem(KEY, value ? "1" : "0");
    } catch {
      // Préférence non gardée : sans gravité.
    }
    listeners.forEach((listener) => listener());
  },
};

function isAppleMobile(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

export function useKeepAwake() {
  const enabled = useSyncExternalStore(store.subscribe, store.get, () => true);
  const lockRef = useRef<Lock | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lockFailed = useRef(false);
  const relockRef = useRef<() => void>(() => undefined);

  const playVideo = useCallback(() => {
    let video = videoRef.current;
    if (!video) {
      video = document.createElement("video");
      video.src = "/keep-awake.mp4";
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.setAttribute("playsinline", "");
      video.setAttribute("muted", "");
      video.setAttribute("aria-hidden", "true");
      video.style.cssText =
        "position:fixed;bottom:0;left:0;width:1px;height:1px;opacity:0.01;pointer-events:none;z-index:-1";
      document.body.appendChild(video);
      videoRef.current = video;
    }
    if (video.paused) void video.play().catch(() => undefined);
  }, []);

  const stopVideo = useCallback(() => {
    videoRef.current?.pause();
    videoRef.current?.remove();
    videoRef.current = null;
  }, []);

  const requestLock = useCallback(async () => {
    if (lockRef.current && !lockRef.current.released) return;
    const wakeLock = (navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<Lock> } })
      .wakeLock;
    if (!wakeLock || document.visibilityState !== "visible") {
      lockFailed.current = !wakeLock;
      return;
    }
    try {
      const lock = await wakeLock.request("screen");
      lockRef.current = lock;
      lockFailed.current = false;
      // Le système peut relâcher le verrou (économie d'énergie…) : on le redemande.
      lock.addEventListener("release", () => {
        if (store.get() && document.visibilityState === "visible") relockRef.current();
      });
    } catch {
      lockFailed.current = true;
    }
  }, []);

  /** À appeler dans un geste de l'utilisateur : (re)prend le verrou et lance la vidéo si besoin. */
  const kick = useCallback(() => {
    if (!store.get()) return;
    void requestLock().then(() => {
      if (isAppleMobile() || lockFailed.current) playVideo();
    });
    // Sur iPhone, la lecture doit partir dans le geste même.
    if (isAppleMobile()) playVideo();
  }, [requestLock, playVideo]);

  useEffect(() => {
    relockRef.current = () => void requestLock();
  }, [requestLock]);

  useEffect(() => {
    if (!enabled) {
      void lockRef.current?.release().catch(() => undefined);
      lockRef.current = null;
      stopVideo();
      return;
    }
    void requestLock();
    const onVisible = () => {
      if (document.visibilityState === "visible") kick();
    };
    document.addEventListener("visibilitychange", onVisible);
    document.addEventListener("pointerdown", kick, { capture: true });
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      document.removeEventListener("pointerdown", kick, { capture: true });
      void lockRef.current?.release().catch(() => undefined);
      lockRef.current = null;
      stopVideo();
    };
  }, [enabled, kick, requestLock, stopVideo]);

  const toggle = useCallback(() => {
    const next = !store.get();
    store.set(next);
    if (next) kick();
  }, [kick]);

  return { enabled, toggle };
}
