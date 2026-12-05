import { FakeLlmAdapter } from "@culinova/ai";
import * as s from "@culinova/db/schema";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { emptyWizardState, type WizardState } from "@/lib/wizard";
import { createTestUser, hasTestDb, testDb } from "@/test/db";
import { runGeneration } from "../generation/run";
import { startRecipeGeneration } from "../generation/start";
import { resetPlatform } from "./reset";

const state: WizardState = {
  ...emptyWizardState("fr"),
  step: 9,
  momentCode: "main",
  influenceCode: "asia",
  regionCode: "east_asia",
  countryIso: "JP",
  cuisineCodes: ["japanese"],
  styleCode: "creative",
  mode: "idea",
  input: "Un plat de saumon",
  servings: 4,
};

async function recipeOf(userId: string): Promise<string> {
  const db = testDb();
  const [draft] = await db.insert(s.recipeDrafts).values({ userId, state, wizardStep: 9 }).returning();
  const started = await startRecipeGeneration(db, { userId, draftId: draft!.id });
  if (!started.ok) throw new Error(started.reason);
  await runGeneration(db, new FakeLlmAdapter(), started.generationId);
  const [row] = await db.select().from(s.recipeDrafts).where(eq(s.recipeDrafts.id, draft!.id));
  return row!.recipeId!;
}

describe.skipIf(!hasTestDb)("repartir de zéro sur un réseau (05/12)", () => {
  it("oublie les publications passées du réseau, garde l'avenir et les autres réseaux", async () => {
    const db = testDb();
    const admin = await createTestUser({ role: "admin" });
    const dish = await recipeOf(admin.id);
    const other = await recipeOf(admin.id);
    const now = new Date();
    await db.insert(s.recipePublications).values([
      { recipeId: dish, platform: "instagram", format: "video", status: "published", publishedAt: now },
      { recipeId: dish, platform: "instagram", format: "carousel", status: "failed" },
      { recipeId: other, platform: "instagram", format: "video", status: "processing" },
      { recipeId: dish, platform: "tiktok", format: "video", status: "published", publishedAt: now },
    ]);
    const past = new Date(now.getTime() - 86_400_000);
    const soon = new Date(now.getTime() + 86_400_000);
    await db.insert(s.scheduledPublications).values([
      {
        recipeId: dish,
        platform: "instagram",
        format: "video",
        scheduledAt: past,
        status: "started",
        createdBy: admin.id,
      },
      {
        recipeId: dish,
        platform: "instagram",
        format: "carousel",
        scheduledAt: soon,
        status: "proposed",
        createdBy: admin.id,
      },
      {
        recipeId: other,
        platform: "instagram",
        format: "video",
        scheduledAt: past,
        status: "rejected",
        createdBy: admin.id,
      },
      {
        recipeId: dish,
        platform: "tiktok",
        format: "video",
        scheduledAt: past,
        status: "started",
        createdBy: admin.id,
      },
    ]);

    const result = await resetPlatform(db, admin.id, "instagram");
    expect(result.publications).toBeGreaterThanOrEqual(2);

    const left = await db
      .select({
        recipeId: s.recipePublications.recipeId,
        platform: s.recipePublications.platform,
        status: s.recipePublications.status,
      })
      .from(s.recipePublications)
      .where(eq(s.recipePublications.recipeId, dish));
    expect(left).toEqual([{ recipeId: dish, platform: "tiktok", status: "published" }]);
    const [processing] = await db
      .select({ status: s.recipePublications.status })
      .from(s.recipePublications)
      .where(and(eq(s.recipePublications.recipeId, other), eq(s.recipePublications.platform, "instagram")));
    expect(processing?.status).toBe("processing");

    const schedules = await db
      .select({ platform: s.scheduledPublications.platform, status: s.scheduledPublications.status })
      .from(s.scheduledPublications)
      .where(eq(s.scheduledPublications.createdBy, admin.id));
    expect(schedules.map((r) => `${r.platform}:${r.status}`).sort()).toEqual([
      "instagram:proposed",
      "instagram:rejected",
      "tiktok:started",
    ]);

    const [log] = await db
      .select({ after: s.auditLogs.after })
      .from(s.auditLogs)
      .where(and(eq(s.auditLogs.actorId, admin.id), eq(s.auditLogs.action, "social.reset")));
    expect(log?.after).toMatchObject({ platform: "instagram" });
  });
});
