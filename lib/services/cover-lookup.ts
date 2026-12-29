/**
 * Busca automática de capa no servidor para livros cadastrados via API de agentes.
 *
 * Consulta os mesmos catálogos públicos usados no navegador (Apple Books, Google Livros
 * e Open Library) em paralelo com prazo curto e melhor esforço: nunca impede o cadastro
 * do livro se as fontes estiverem lentas ou fora do ar.
 */
import {
  fromApple,
  fromGoogle,
  fromOpenLibrary,
  type LookupResult,
  lookupUrls,
  titleMatch,
} from "@/lib/domain/lookup";

const DEFAULT_TIMEOUT_MS = 3500;
const MAX_COVER_URL_LENGTH = 2000;

export interface CoverLookupDeps {
  fetcher?: typeof fetch;
  timeoutMs?: number;
}

function normalizeCoverUrl(raw: string | undefined): string | null {
  if (!raw) {
    return null;
  }
  const url = raw.trim().replace(/^http:\/\//i, "https://");
  if (!/^https:\/\//i.test(url) || url.length > MAX_COVER_URL_LENGTH) {
    return null;
  }
  return url;
}

async function fetchJson(
  url: string,
  fetcher: typeof fetch,
  timeoutMs: number
): Promise<Record<string, unknown>> {
  const res = await fetcher(url, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as Record<string, unknown>;
}

function pickMatchingCover(
  results: readonly LookupResult[],
  title: string
): string | null {
  for (const item of results) {
    if (!(item.cover && titleMatch(item.title, title))) {
      continue;
    }
    const url = normalizeCoverUrl(item.cover);
    if (url) {
      return url;
    }
  }
  return null;
}

/**
 * Busca uma capa para o livro em Apple Books, Google Livros e Open Library (em paralelo),
 * respeitando a prioridade Apple → Google → Open Library e exigindo correspondência de título.
 */
export async function findBookCover(
  book: { title: string; author?: string | null },
  { fetcher = fetch, timeoutMs = DEFAULT_TIMEOUT_MS }: CoverLookupDeps = {}
): Promise<string | null> {
  const title = book.title.trim();
  if (!title) {
    return null;
  }
  const author = book.author?.trim() || null;
  const query = author ? `${title} ${author}` : title;

  const [apple, google, openLibrary] = await Promise.allSettled([
    fetchJson(lookupUrls.apple(query), fetcher, timeoutMs).then(fromApple),
    fetchJson(lookupUrls.googleCover(title, author), fetcher, timeoutMs).then(
      fromGoogle
    ),
    fetchJson(lookupUrls.openLibrary(query, null), fetcher, timeoutMs).then(
      fromOpenLibrary
    ),
  ]);

  for (const settled of [apple, google, openLibrary]) {
    if (settled.status !== "fulfilled") {
      continue;
    }
    const hit = pickMatchingCover(settled.value, title);
    if (hit) {
      return hit;
    }
  }

  return null;
}
