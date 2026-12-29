import { json, withSession } from "@/lib/api";
import { db } from "@/lib/db";
import { getSyncStamp } from "@/lib/services/sync-stamp";
import { yearParamSchema } from "@/lib/validation/api";

/**
 * Carimbo leve (~50 bytes) para o cliente detectar alterações externas (ex.: agente ou
 * outra aba) sem refazer o download completo do acervo quando nada mudou.
 */
export const GET = withSession(async ({ request, userId }) => {
  const { searchParams } = new URL(request.url);
  const rawYear = searchParams.get("year");
  const year = rawYear
    ? yearParamSchema.parse(rawYear)
    : new Date().getFullYear();

  const stamp = await getSyncStamp(db, userId, year);
  return json({ stamp }, { headers: { "Cache-Control": "no-store" } });
});
