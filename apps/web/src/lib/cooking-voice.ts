/**
 * Mode préparation mains libres (demande de Julien du 05/12, « éviter de regarder tout le temps
 * l'écran ») : textes lus à voix haute et commandes vocales comprises. Logique pure, sans le
 * navigateur : la synthèse et la reconnaissance vocales sont dans `use-voice.ts`.
 */

export type VoiceLanguage = "fr" | "en";

export function voiceLanguage(language: string | undefined | null): VoiceLanguage {
  return language?.toLowerCase().startsWith("en") ? "en" : "fr";
}

/** Code de langue pour la synthèse et la reconnaissance du navigateur. */
export function speechLocale(language: VoiceLanguage): string {
  return language === "en" ? "en-GB" : "fr-FR";
}

const UNITS: Record<VoiceLanguage, Array<[RegExp, string]>> = {
  fr: [
    [/(\d)\s?kg\b/g, "$1 kilos"],
    [/(\d)\s?g\b/g, "$1 grammes"],
    [/(\d)\s?ml\b/g, "$1 millilitres"],
    [/(\d)\s?cl\b/g, "$1 centilitres"],
    [/(\d)\s?l\b/g, "$1 litres"],
    [/(\d)\s?°\s?C\b/g, "$1 degrés"],
    [/\bc\. à soupe/g, "cuillère à soupe"],
    [/\bc\. à café/g, "cuillère à café"],
    [/(\d)\s?h\s?(\d{2})\b/g, "$1 heure $2"],
    [/(\d)\s?h\b/g, "$1 heures"],
    [/(\d)\s?min\b/g, "$1 minutes"],
    [/(\d)\s?s\b/g, "$1 secondes"],
  ],
  en: [
    [/(\d)\s?kg\b/g, "$1 kilograms"],
    [/(\d)\s?g\b/g, "$1 grams"],
    [/(\d)\s?ml\b/g, "$1 millilitres"],
    [/(\d)\s?cl\b/g, "$1 centilitres"],
    [/(\d)\s?l\b/g, "$1 litres"],
    [/(\d)\s?°\s?C\b/g, "$1 degrees Celsius"],
    [/\btbsp\b/g, "tablespoon"],
    [/\btsp\b/g, "teaspoon"],
    [/(\d)\s?h\s?(\d{2})\b/g, "$1 hour $2"],
    [/(\d)\s?h\b/g, "$1 hours"],
    [/(\d)\s?min\b/g, "$1 minutes"],
    [/(\d)\s?s\b/g, "$1 seconds"],
  ],
};

/** Texte prêt à être lu : unités en toutes lettres, parenthèses changées en pauses. */
export function speakable(text: string, language: VoiceLanguage = "fr"): string {
  let out = text.replace(/\s+/g, " ").trim();
  // Décimales à la française : « 4,5 » se lit bien ; « 4.5 » aussi en anglais.
  for (const [pattern, replacement] of UNITS[language]) out = out.replace(pattern, replacement);
  return out
    .replace(/\s*\(\s*/g, ", ")
    .replace(/\s*\)\s*/g, ", ")
    .replace(/\s*[,;]\s*([.!?])/g, "$1")
    .replace(/,\s*,/g, ",")
    .replace(/[,\s]+$/g, "")
    .replace(/\s{2,}/g, " ");
}

const WORDS = {
  fr: {
    step: (n: number, total: number) => `Étape ${n} sur ${total}.`,
    expected: "Résultat attendu :",
    timer: (duration: string) =>
      `Minuteur prévu : ${duration}. Dites « lance le minuteur » pour le démarrer.`,
    miseEnPlace: "Mise en place. Sortez et pesez les ingrédients, puis dites « suivant » pour commencer.",
    plating: "Dressage.",
    done: "C'est prêt. Bon appétit !",
    timerDone: (n: number) => `Le minuteur de l'étape ${n} est terminé.`,
    timerSoon: (n: number) => `Plus que 2 minutes pour l'étape ${n}.`,
    notFound: (q: string) => `Je ne trouve pas « ${q} » dans les ingrédients.`,
    noTimer: "Il n'y a pas de minuteur pour cette étape.",
    timerStarted: "Minuteur lancé.",
    timerPaused: "Minuteur en pause.",
  },
  en: {
    step: (n: number, total: number) => `Step ${n} of ${total}.`,
    expected: "What you should get:",
    timer: (duration: string) => `Timer: ${duration}. Say "start the timer" to start it.`,
    miseEnPlace: 'Mise en place. Get out and weigh the ingredients, then say "next" to begin.',
    plating: "Plating.",
    done: "It's ready. Enjoy!",
    timerDone: (n: number) => `The timer for step ${n} is done.`,
    timerSoon: (n: number) => `Two minutes left for step ${n}.`,
    notFound: (q: string) => `I can't find "${q}" in the ingredients.`,
    noTimer: "There is no timer for this step.",
    timerStarted: "Timer started.",
    timerPaused: "Timer paused.",
  },
} as const;

export function voiceWords(language: VoiceLanguage) {
  return WORDS[language];
}

/** Durée lisible pour la voix : « 5 minutes », « 1 heure 30 », « 45 secondes ». */
export function spokenDuration(seconds: number, language: VoiceLanguage = "fr"): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const fr = language === "fr";
  if (h > 0) {
    const hours = `${h} ${fr ? (h > 1 ? "heures" : "heure") : h > 1 ? "hours" : "hour"}`;
    return m > 0 ? `${hours} ${m}` : hours;
  }
  if (m > 0) return `${m} ${fr ? (m > 1 ? "minutes" : "minute") : m > 1 ? "minutes" : "minute"}`;
  return `${s} ${fr ? "secondes" : "seconds"}`;
}

/** Ce qui est lu en arrivant sur une étape. */
export function stepSpeech(input: {
  number: number;
  total: number;
  text: string;
  expectedResult?: string | null;
  durationS?: number | null;
  language?: VoiceLanguage;
}): string {
  const language = input.language ?? "fr";
  const w = WORDS[language];
  const parts = [w.step(input.number, input.total), speakable(input.text, language)];
  if (input.expectedResult) parts.push(`${w.expected} ${speakable(input.expectedResult, language)}`);
  if (input.durationS) parts.push(w.timer(spokenDuration(input.durationS, language)));
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => (/[.!?:»"]$/.test(part) ? part : `${part}.`))
    .join(" ");
}

export type VoiceCommand =
  | { type: "next" }
  | { type: "previous" }
  | { type: "repeat" }
  | { type: "startTimer" }
  | { type: "pauseTimer" }
  | { type: "silence" }
  | { type: "quantity"; query: string };

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’']/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const QUANTITY: Record<VoiceLanguage, RegExp> = {
  fr: /\b(?:combien|quelle quantite|quantite)\b(?: (?:de|d|du|des|en|il faut|faut il|ai je))*(?: (?:de|d|du|des|la|le|les|l))* (.+)$/,
  en: /\b(?:how much|how many|quantity of)\b(?: (?:of|the))* (.+)$/,
};

const COMMANDS: Record<VoiceLanguage, Array<[VoiceCommand["type"], RegExp]>> = {
  fr: [
    ["silence", /\b(tais toi|silence|chut|stop)\b/],
    [
      "pauseTimer",
      /\b(pause|arrete|stoppe|suspend)\w* (le )?(minuteur|chrono|timer)\b|\bminuteur en pause\b/,
    ],
    [
      "startTimer",
      /\b(lance|demarre|commence|mets|active|lancer|demarrer)\w* (le |un )?(minuteur|chrono|timer)\b|\b(minuteur|chrono|timer)\b/,
    ],
    ["previous", /\b(precedent|precedente|retour|reviens|recule|avant)\b/],
    ["repeat", /\b(repete|repeter|relis|relire|redis|redire|encore|pardon|quoi)\b/],
    [
      "next",
      /\b(suivant|suivante|suite|apres|ensuite|continue|continuer|avance|ok|c est fait|fini|termine)\b/,
    ],
  ],
  en: [
    ["silence", /\b(be quiet|silence|shush|stop talking)\b/],
    ["pauseTimer", /\b(pause|stop) (the )?timer\b/],
    ["startTimer", /\b(start|set|begin)\w* (the |a )?timer\b|\btimer\b/],
    ["previous", /\b(previous|back|go back)\b/],
    ["repeat", /\b(repeat|again|say that again|pardon|what)\b/],
    ["next", /\b(next|continue|go on|done|ok|okay)\b/],
  ],
};

/** Comprend une phrase dite pendant la préparation ; null si ce n'est pas une commande. */
export function parseVoiceCommand(transcript: string, language: VoiceLanguage = "fr"): VoiceCommand | null {
  const text = normalize(transcript);
  if (!text) return null;
  const quantity = text.match(QUANTITY[language]);
  if (quantity?.[1]) return { type: "quantity", query: quantity[1].trim() };
  for (const [type, pattern] of COMMANDS[language]) {
    if (pattern.test(text)) return { type } as VoiceCommand;
  }
  return null;
}

/** Ingrédient demandé à la voix (« combien de lait de coco »), sans accent ni pluriel. */
export function findIngredient<T extends { label: string }>(query: string, ingredients: T[]): T | null {
  const stem = (word: string) => word.replace(/(s|x)$/, "");
  const words = normalize(query)
    .split(" ")
    .filter((word) => word.length > 2)
    .map(stem);
  if (words.length === 0) return null;
  let best: { item: T; score: number } | null = null;
  for (const item of ingredients) {
    const label = normalize(item.label).split(" ").map(stem);
    const score = words.filter((word) =>
      label.some((part) => part.startsWith(word) || word.startsWith(part)),
    ).length;
    if (score > 0 && (!best || score > best.score)) best = { item, score };
  }
  return best?.item ?? null;
}
