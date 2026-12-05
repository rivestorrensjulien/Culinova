/**
 * « Repartir de zéro » sur un réseau (demande de Julien du 05/12 : comptes Instagram et TikTok
 * vidés à la main pour un fil propre). Culinova oublie ce qu'il a publié sur ce réseau, pour que
 * la planification automatique propose de nouveau toutes les recettes, comme si elles n'avaient
 * jamais été publiées. Rien n'est supprimé sur le réseau lui-même (Instagram et TikTok ne le
 * permettent pas pour toutes les publications) : on le fait d'abord dans leur application.
 *
 * Effacé pour ce réseau : les publications (statistiques comprises, par cascade) sauf celle en
 * cours d'envoi, et l'historique des publications programmées déjà passées (lancées, manquées,
 * annulées, en échec). Gardé : ce qui est proposé ou programmé à venir, et les recettes écartées.
 */
import type { Database } from "@culinova/db";
import * as s from "@culinova/db/schema";
import { and, eq, inArray, ne } from "drizzle-orm";
import { audit } from "../audit";
import type { SocialPlatform } from "./accounts";

export interface ResetResult {
  publications: number;
  schedules: number;
}

const PAST_SCHEDULES = ["started", "failed", "expired", "cancelled"] as const;

export async function resetPlatform(
  db: Database,
  adminId: string,
  platform: SocialPlatform,
): Promise<ResetResult> {
  return db.transaction(async (tx) => {
    const publications = await tx
      .delete(s.recipePublications)
      .where(and(eq(s.recipePublications.platform, platform), ne(s.recipePublications.status, "processing")))
      .returning({ id: s.recipePublications.id });
    const schedules = await tx
      .delete(s.scheduledPublications)
      .where(
        and(
          eq(s.scheduledPublications.platform, platform),
          inArray(s.scheduledPublications.status, [...PAST_SCHEDULES]),
        ),
      )
      .returning({ id: s.scheduledPublications.id });
    const result = { publications: publications.length, schedules: schedules.length };
    await audit(tx, {
      actorId: adminId,
      action: "social.reset",
      entity: "social_account",
      after: { platform, ...result },
    });
    return result;
  });
}
