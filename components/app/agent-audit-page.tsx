"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { ArrowLeft, History, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ActionTooltip } from "@/components/ui/tooltip";
import { BOOKS_KEY } from "@/hooks/use-books";
import { useDragScroll } from "@/hooks/use-drag-scroll";
import { api } from "@/lib/client/api";
import type {
  AgentAuditEntry,
  AgentAuditPage,
} from "@/lib/services/agent-audit";
import type { AgentAuditAction } from "@/lib/validation/agent";

import { PageMain } from "./app-shell";
import { toast } from "./toast";

const PAGE_SIZE = 25;

const AUDIT_COLUMNS =
  "grid grid-cols-[136px_160px_172px_minmax(0,1fr)_56px] gap-3 px-5 py-3 max-[640px]:grid-cols-1 max-[640px]:gap-1.5 max-[640px]:px-4";

const CHIP_ROW =
  "scrollbar-none flex flex-wrap items-center gap-2 max-[640px]:mx-[-16px] max-[640px]:cursor-grab max-[640px]:snap-x max-[640px]:scroll-px-4 max-[640px]:flex-nowrap max-[640px]:overflow-x-auto max-[640px]:px-4 max-[640px]:data-[dragging=true]:cursor-grabbing max-[640px]:data-[dragging=true]:select-none max-[640px]:data-[dragging=true]:snap-none";

const dateTimeFormat = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});

const ACTION_OPTIONS: readonly { label: string; value: AgentAuditAction }[] = [
  { value: "livro.criado", label: "Livro adicionado" },
  { value: "livro.atualizado", label: "Livro atualizado" },
  { value: "leitura.atualizada", label: "Leitura atualizada" },
  { value: "emprestimo.registrado", label: "Empréstimo" },
  { value: "devolucao.registrada", label: "Devolução" },
  { value: "doado.registrado", label: "Doado" },
  { value: "lixeira.enviado", label: "Enviado à Lixeira" },
  { value: "lixeira.restaurado", label: "Restaurado" },
  { value: "meta.atualizada", label: "Meta anual" },
];

const ACTION_LABELS: Record<AgentAuditAction, string> = Object.fromEntries(
  ACTION_OPTIONS.map((opt) => [opt.value, opt.label])
) as Record<AgentAuditAction, string>;

const PERIOD_OPTIONS = [
  { value: "7", label: "Últimos 7 dias" },
  { value: "30", label: "Últimos 30 dias" },
  { value: "90", label: "Últimos 90 dias" },
  { value: "365", label: "Último ano" },
] as const;

function AuditChip({
  label,
  on,
  onClick,
}: {
  label: string;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button
      aria-pressed={on}
      className={cn(
        "flex h-8 flex-none snap-start items-center gap-1.5 whitespace-nowrap rounded-full border px-3 font-medium text-sm transition-[background-color,color,border-color,transform] duration-150 active:scale-[.96]",
        on
          ? "border-ink bg-ink text-card"
          : "border-line2 bg-card text-ink hover:border-ink"
      )}
      onClick={onClick}
      type="button"
    >
      <span>{label}</span>
    </button>
  );
}

export function AgentAuditHistoryPage() {
  const queryClient = useQueryClient();
  const actionDrag = useDragScroll<HTMLDivElement>();
  const metaDrag = useDragScroll<HTMLDivElement>();

  const [actionFilter, setActionFilter] = useState<AgentAuditAction | null>(
    null
  );
  const [agentFilter, setAgentFilter] = useState<string | null>(null);
  const [daysFilter, setDaysFilter] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const params = new URLSearchParams({
    limit: String(PAGE_SIZE),
    offset: String(offset),
  });
  if (actionFilter) {
    params.set("action", actionFilter);
  }
  if (agentFilter) {
    params.set("agentName", agentFilter);
  }
  if (daysFilter) {
    params.set("days", daysFilter);
  }

  const auditQuery = useQuery({
    queryKey: ["agent-audit", actionFilter, agentFilter, daysFilter, offset],
    queryFn: () =>
      api.get<AgentAuditPage>(`/api/agents/audit?${params.toString()}`),
  });

  async function handleRestore(entry: AgentAuditEntry) {
    if (!entry.bookId) {
      return;
    }
    setRestoringId(entry.bookId);
    try {
      await api.post(`/api/books/trash/${entry.bookId}`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["agent-audit"] }),
        queryClient.invalidateQueries({ queryKey: ["books-trash"] }),
        queryClient.invalidateQueries({ queryKey: BOOKS_KEY }),
      ]);
      toast(
        entry.bookTitle
          ? `"${entry.bookTitle}" restaurado para a Estante`
          : "Livro restaurado para a Estante"
      );
    } catch (cause) {
      toast(
        cause instanceof Error
          ? cause.message
          : "Não foi possível restaurar o livro.",
        { type: "error" }
      );
    } finally {
      setRestoringId(null);
    }
  }

  const audit = auditQuery.data;
  const total = audit?.total ?? 0;
  const agents = audit?.agents ?? [];
  const hasFilters = Boolean(actionFilter || agentFilter || daysFilter);
  const hasPrev = offset > 0;
  const hasNext = offset + PAGE_SIZE < total;

  return (
    <PageMain>
      <div className="flex flex-col gap-5">
        <div className="border-line border-b pb-2">
          <Button asChild size="none" variant="link">
            <Link
              className="min-h-11 text-sm"
              href="/configuracoes?secao=agentes"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Voltar para Agentes
            </Link>
          </Button>
        </div>

        {/* Cabeçalho no padrão da Estante */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-mute text-sm tabular-nums">
              {total === 1 ? "1 registro" : `${total} registros`}
            </span>
            <h1 className="m-0 font-bold font-title text-3xl">
              Histórico de agentes
            </h1>
          </div>
          {hasFilters ? (
            <Button
              onClick={() => {
                setActionFilter(null);
                setAgentFilter(null);
                setDaysFilter(null);
                setOffset(0);
              }}
              size="sm"
              type="button"
              variant="neutral"
            >
              Limpar filtros
            </Button>
          ) : null}
        </div>

        {/* Linhas de badges de filtro no padrão da Estante (clicar no ativo desmarca) */}
        <div className="flex flex-col gap-2">
          <div
            {...actionDrag}
            aria-label="Filtrar por ação"
            className={CHIP_ROW}
            role="group"
          >
            {ACTION_OPTIONS.map((opt) => (
              <AuditChip
                key={opt.value}
                label={opt.label}
                on={actionFilter === opt.value}
                onClick={() => {
                  setActionFilter((prev) =>
                    prev === opt.value ? null : opt.value
                  );
                  setOffset(0);
                }}
              />
            ))}
          </div>

          <div
            {...metaDrag}
            aria-label="Filtrar por período e agente"
            className={CHIP_ROW}
            role="group"
          >
            {PERIOD_OPTIONS.map((opt) => (
              <AuditChip
                key={opt.value}
                label={opt.label}
                on={daysFilter === opt.value}
                onClick={() => {
                  setDaysFilter((prev) =>
                    prev === opt.value ? null : opt.value
                  );
                  setOffset(0);
                }}
              />
            ))}
            {agents.length > 0 ? (
              <span
                aria-hidden="true"
                className="mx-1 h-4 w-px flex-none bg-line2"
              />
            ) : null}
            {agents.map((agentName) => (
              <AuditChip
                key={agentName}
                label={agentName}
                on={agentFilter === agentName}
                onClick={() => {
                  setAgentFilter((prev) =>
                    prev === agentName ? null : agentName
                  );
                  setOffset(0);
                }}
              />
            ))}
          </div>
        </div>

        {/* Tabela no padrão da Estante (vista Lista) */}
        {auditQuery.isPending ? (
          <div className="overflow-hidden rounded-xl border border-line bg-card p-5">
            <Skeleton className="h-44 w-full rounded-lg" />
          </div>
        ) : !audit || audit.items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-line bg-card p-10 text-center">
            <History aria-hidden="true" className="size-6 text-mute" />
            <p className="text-mute text-sm">
              {hasFilters
                ? "Nenhuma alteração encontrada para esses filtros."
                : "Nenhuma alteração feita por agentes até o momento."}
            </p>
          </div>
        ) : (
          <>
            <div
              aria-label="Tabela do histórico de alterações por agentes"
              className="overflow-x-auto rounded-xl border border-line bg-card max-[640px]:overflow-visible"
              role="region"
            >
              <div className="flex min-w-[740px] flex-col max-[640px]:min-w-0">
                <div
                  className={`${AUDIT_COLUMNS} items-center border-line border-b bg-hov font-semibold text-mute text-xs max-[640px]:hidden`}
                >
                  <span>Quando</span>
                  <span>Agente</span>
                  <span>Ação</span>
                  <span>Detalhes</span>
                  <span className="text-right">Ações</span>
                </div>

                {audit.items.map((entry) => (
                  <div
                    className={`${AUDIT_COLUMNS} items-center border-row border-b text-sm transition-[background-color] duration-150 last:border-b-0 hover:bg-hov`}
                    key={entry.id}
                  >
                    <time className="text-mute text-xs tabular-nums">
                      {dateTimeFormat.format(new Date(entry.createdAt))}
                    </time>
                    <span className="truncate font-semibold text-ink">
                      {entry.agentName}
                    </span>
                    <span>
                      <span className="inline-flex rounded-full bg-soft px-2.5 py-0.5 font-medium text-ink text-xs">
                        {ACTION_LABELS[entry.action] ?? entry.action}
                      </span>
                    </span>
                    <span className="min-w-0 text-ink leading-snug">
                      {entry.summary}
                    </span>
                    <span className="flex justify-end max-[640px]:justify-start max-[640px]:pt-1">
                      {entry.restorable && entry.bookId ? (
                        <ActionTooltip label="Restaurar">
                          <button
                            aria-label={`Restaurar ${entry.bookTitle ?? "livro"}`}
                            className="flex size-7 items-center justify-center rounded-md border border-line2 bg-card text-ink transition-colors hover:border-ink disabled:cursor-not-allowed disabled:opacity-60 max-[640px]:size-9"
                            disabled={restoringId === entry.bookId}
                            onClick={() => handleRestore(entry)}
                            type="button"
                          >
                            <RotateCcw
                              aria-hidden="true"
                              className="size-3.5"
                            />
                          </button>
                        </ActionTooltip>
                      ) : null}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {total > PAGE_SIZE ? (
              <div className="flex items-center justify-between gap-2 pt-1">
                <Button
                  disabled={!hasPrev}
                  onClick={() =>
                    setOffset((prev) => Math.max(0, prev - PAGE_SIZE))
                  }
                  size="sm"
                  type="button"
                  variant="neutral"
                >
                  Mais recentes
                </Button>
                <span className="text-mute text-xs tabular-nums">
                  Exibindo {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} de{" "}
                  {total}
                </span>
                <Button
                  disabled={!hasNext}
                  onClick={() => setOffset((prev) => prev + PAGE_SIZE)}
                  size="sm"
                  type="button"
                  variant="neutral"
                >
                  Mais antigas
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </PageMain>
  );
}
