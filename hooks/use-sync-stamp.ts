"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { BOOKS_KEY } from "./use-books";

export const SYNC_POLL_INTERVAL_MS = 8000;
export const SYNC_MIN_GAP_MS = 1500;

interface SyncStampResponse {
  stamp?: unknown;
}

export interface UseSyncStampOptions {
  minGapMs?: number;
  pollIntervalMs?: number;
}

/**
 * Mantém a interface sincronizada com alterações externas (ex.: agente via API v1 ou
 * outra aba aberta) sem exigir refresh manual nem abrir conexões persistentes.
 *
 * Consulta o carimbo leve `GET /api/sync-stamp` (~50 bytes) ao retornar o foco/visibilidade
 * e periodicamente enquanto a aba estiver visível e online. Só invalida o cache do
 * TanStack Query quando o carimbo mudar e não houver mutação local em andamento.
 */
export function useSyncStamp(
  year: number,
  options: UseSyncStampOptions = {}
): void {
  const pollIntervalMs = options.pollIntervalMs ?? SYNC_POLL_INTERVAL_MS;
  const minGapMs = options.minGapMs ?? SYNC_MIN_GAP_MS;
  const queryClient = useQueryClient();
  const lastStampRef = useRef<string | null>(null);
  const lastCheckAtRef = useRef(0);
  const inFlightRef = useRef(false);
  const stoppedRef = useRef(false);

  useEffect(() => {
    lastStampRef.current = null;
    lastCheckAtRef.current = 0;
    inFlightRef.current = false;
    stoppedRef.current = false;

    const controller = new AbortController();

    async function check(force = false) {
      if (stoppedRef.current || inFlightRef.current) {
        return;
      }
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }
      const now = Date.now();
      if (!force && now - lastCheckAtRef.current < minGapMs) {
        return;
      }

      inFlightRef.current = true;
      lastCheckAtRef.current = now;
      try {
        const res = await fetch(`/api/sync-stamp?year=${year}`, {
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        if (res.status === 401) {
          stoppedRef.current = true;
          return;
        }
        if (!res.ok) {
          return;
        }
        const data = (await res.json()) as SyncStampResponse;
        if (typeof data.stamp !== "string" || !data.stamp) {
          return;
        }

        if (lastStampRef.current === null) {
          lastStampRef.current = data.stamp;
          return;
        }
        if (data.stamp === lastStampRef.current) {
          return;
        }
        // Evita sobrescrever otimismo ou fila offline enquanto houver escrita em curso.
        if (queryClient.isMutating() > 0) {
          return;
        }

        lastStampRef.current = data.stamp;
        void Promise.all([
          queryClient.invalidateQueries({ queryKey: BOOKS_KEY }),
          queryClient.invalidateQueries({ queryKey: ["goal", year] }),
          queryClient.invalidateQueries({ queryKey: ["books-trash"] }),
          queryClient.invalidateQueries({ queryKey: ["agent-audit"] }),
          queryClient.invalidateQueries({ queryKey: ["agent-keys"] }),
        ]);
      } catch {
        // Offline ou erro transitório: mantém o cache atual e tenta novamente depois.
      } finally {
        inFlightRef.current = false;
      }
    }

    void check(true);

    const intervalId = window.setInterval(() => {
      void check(false);
    }, pollIntervalMs);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void check(false);
      }
    };
    const onFocus = () => {
      void check(false);
    };
    const onOnline = () => {
      void check(true);
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);

    return () => {
      controller.abort();
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
    };
  }, [year, queryClient, pollIntervalMs, minGapMs]);
}
