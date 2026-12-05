"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/**
 * Voix du mode préparation (demande de Julien du 05/12) : lecture à voix haute avec la voix
 * installée sur l'appareil (gratuit, sans serveur) et commandes vocales par la reconnaissance du
 * navigateur. Rien n'est envoyé à Culinova ; la reconnaissance est assurée par le navigateur
 * (Google sur Chrome, Apple sur Safari). Préférences gardées sur l'appareil.
 */

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
      }) => void)
    | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type RecognitionConstructor = new () => Recognition;

function recognitionConstructor(): RecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const READ_KEY = "culinova.prep.read";
const readListeners = new Set<() => void>();

/** Préférence « lecture à voix haute », gardée sur l'appareil (activée par défaut). */
const readStore = {
  subscribe(listener: () => void) {
    readListeners.add(listener);
    return () => readListeners.delete(listener);
  },
  get(): boolean {
    try {
      return window.localStorage.getItem(READ_KEY) !== "0";
    } catch {
      return true;
    }
  },
  set(value: boolean) {
    try {
      window.localStorage.setItem(READ_KEY, value ? "1" : "0");
    } catch {
      // Préférence non gardée : sans gravité.
    }
    readListeners.forEach((listener) => listener());
  },
};

const noSubscribe = () => () => undefined;

/** Voix française (ou anglaise) la plus naturelle disponible sur l'appareil. */
function pickVoice(locale: string): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  const lang = locale.slice(0, 2);
  const matching = voices.filter((voice) => voice.lang.toLowerCase().startsWith(lang));
  const preferred = [
    /google/i,
    /premium|enhanced|natural|neural/i,
    /amélie|amelie|thomas|audrey|aurélie|denise|henri/i,
  ];
  for (const pattern of preferred) {
    const found = matching.find((voice) => pattern.test(voice.name));
    if (found) return found;
  }
  return matching.find((voice) => voice.lang === locale) ?? matching[0] ?? null;
}

export function useVoice(locale: string, onCommand: (transcript: string) => void) {
  const canSpeak = useSyncExternalStore(
    noSubscribe,
    () => "speechSynthesis" in window,
    () => false,
  );
  const canListen = useSyncExternalStore(
    noSubscribe,
    () => recognitionConstructor() !== null,
    () => false,
  );
  const reading = useSyncExternalStore(readStore.subscribe, readStore.get, () => true);
  const [listening, setListening] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const listeningRef = useRef(false);
  const recognitionRef = useRef<Recognition | null>(null);
  const commandRef = useRef(onCommand);
  const readingRef = useRef(reading);

  useEffect(() => {
    commandRef.current = onCommand;
    readingRef.current = reading;
  });

  useEffect(() => {
    // Certaines voix ne sont chargées qu'après coup.
    window.speechSynthesis?.getVoices();
    return () => {
      listeningRef.current = false;
      recognitionRef.current?.abort();
      window.speechSynthesis?.cancel();
    };
  }, []);

  /** Lit un texte (coupe la lecture en cours). `force` : même si la lecture est désactivée. */
  const speak = useCallback(
    (text: string, force = false) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      if (!force && !readingRef.current) return;
      const synth = window.speechSynthesis;
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = locale;
      utterance.rate = 0.95;
      const voice = pickVoice(locale);
      if (voice) utterance.voice = voice;
      synth.speak(utterance);
    },
    [locale],
  );

  const silence = useCallback(() => {
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
  }, []);

  const toggleReading = useCallback(() => {
    const next = !readingRef.current;
    readingRef.current = next;
    readStore.set(next);
    if (!next) window.speechSynthesis?.cancel();
  }, []);

  const startListening = useCallback(() => {
    const Ctor = recognitionConstructor();
    if (!Ctor) return;
    setMicError(null);
    const recognition = new Ctor();
    recognition.lang = locale;
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]!;
        if (!result.isFinal) continue;
        const transcript = result[0]?.transcript ?? "";
        // L'appareil s'entend parfois lui-même pendant la lecture (longues phrases) : seules les
        // commandes courtes (« suivant », « stop »…) sont prises en compte tant qu'il parle.
        if (window.speechSynthesis?.speaking && transcript.trim().split(/\s+/).length > 4) continue;
        commandRef.current(transcript);
      }
    };
    recognition.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        listeningRef.current = false;
        setListening(false);
        setMicError("denied");
      }
    };
    // La reconnaissance s'arrête d'elle-même après un silence : on la relance tant qu'elle est active.
    recognition.onend = () => {
      if (listeningRef.current) {
        try {
          recognition.start();
        } catch {
          // Déjà relancée.
        }
      }
    };
    recognitionRef.current = recognition;
    listeningRef.current = true;
    setListening(true);
    try {
      recognition.start();
    } catch {
      // Déjà démarrée.
    }
  }, [locale]);

  const stopListening = useCallback(() => {
    listeningRef.current = false;
    setListening(false);
    recognitionRef.current?.abort();
    recognitionRef.current = null;
  }, []);

  return {
    canSpeak,
    canListen,
    reading,
    listening,
    micError,
    speak,
    silence,
    toggleReading,
    toggleListening: listening ? stopListening : startListening,
  };
}
