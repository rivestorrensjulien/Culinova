import { describe, expect, it } from "vitest";
import {
  findIngredient,
  parseVoiceCommand,
  speakable,
  spokenDuration,
  stepSpeech,
  voiceLanguage,
} from "./cooking-voice";

describe("mode préparation à voix haute (05/12)", () => {
  it("lit les unités en toutes lettres et remplace les parenthèses par des pauses", () => {
    expect(speakable("Ajouter le lait de coco (400 g) et le bouillon (50 cl)")).toBe(
      "Ajouter le lait de coco, 400 grammes, et le bouillon, 50 centilitres",
    );
    expect(speakable("Saler (5 g, 1 c. à café).")).toBe("Saler, 5 grammes, 1 cuillère à café.");
    expect(speakable("Cuire 15 min à 180 °C")).toBe("Cuire 15 minutes à 180 degrés");
    expect(speakable("Laisser reposer 1 h 30")).toBe("Laisser reposer 1 heure 30");
    expect(speakable("Add the milk (200 ml)", "en")).toBe("Add the milk, 200 millilitres");
  });

  it("annonce l'étape, le résultat attendu et le minuteur", () => {
    expect(
      stepSpeech({
        number: 3,
        total: 8,
        text: "Verser le lait de coco (400 g) et porter à frémissement",
        expectedResult: "Un bouillon nacré qui frémit doucement",
        durationS: 900,
      }),
    ).toBe(
      "Étape 3 sur 8. Verser le lait de coco, 400 grammes, et porter à frémissement. " +
        "Résultat attendu : Un bouillon nacré qui frémit doucement. " +
        "Minuteur prévu : 15 minutes. Dites « lance le minuteur » pour le démarrer.",
    );
    expect(spokenDuration(90)).toBe("1 minute");
    expect(spokenDuration(5400)).toBe("1 heure 30");
    expect(spokenDuration(45)).toBe("45 secondes");
  });

  it("comprend les commandes en français", () => {
    expect(parseVoiceCommand("Suivant")).toEqual({ type: "next" });
    expect(parseVoiceCommand("c'est fait, on continue")).toEqual({ type: "next" });
    expect(parseVoiceCommand("étape précédente")).toEqual({ type: "previous" });
    expect(parseVoiceCommand("Répète s'il te plaît")).toEqual({ type: "repeat" });
    expect(parseVoiceCommand("Lance le minuteur")).toEqual({ type: "startTimer" });
    expect(parseVoiceCommand("mets le minuteur en pause")).toEqual({ type: "pauseTimer" });
    expect(parseVoiceCommand("tais-toi")).toEqual({ type: "silence" });
    expect(parseVoiceCommand("Combien de galanga ?")).toEqual({ type: "quantity", query: "galanga" });
    expect(parseVoiceCommand("combien il faut de lait de coco")).toEqual({
      type: "quantity",
      query: "lait de coco",
    });
    expect(parseVoiceCommand("le poulet sent bon")).toBeNull();
  });

  it("comprend les commandes en anglais", () => {
    expect(parseVoiceCommand("next please", "en")).toEqual({ type: "next" });
    expect(parseVoiceCommand("start the timer", "en")).toEqual({ type: "startTimer" });
    expect(parseVoiceCommand("how much coconut milk", "en")).toEqual({
      type: "quantity",
      query: "coconut milk",
    });
    expect(voiceLanguage("en")).toBe("en");
    expect(voiceLanguage("fr")).toBe("fr");
  });

  it("retrouve l'ingrédient demandé, sans accent ni pluriel", () => {
    const ingredients = [
      { label: "Lait de coco" },
      { label: "Galanga frais" },
      { label: "Citrons verts" },
      { label: "Blanc de poulet" },
    ];
    expect(findIngredient("galanga", ingredients)?.label).toBe("Galanga frais");
    expect(findIngredient("citron vert", ingredients)?.label).toBe("Citrons verts");
    expect(findIngredient("poulet", ingredients)?.label).toBe("Blanc de poulet");
    expect(findIngredient("chocolat", ingredients)).toBeNull();
  });
});
