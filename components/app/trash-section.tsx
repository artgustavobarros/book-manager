"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";

import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ActionTooltip } from "@/components/ui/tooltip";
import { BOOKS_KEY } from "@/hooks/use-books";
import { api } from "@/lib/client/api";
import type { TrashedBook } from "@/lib/services/books";

import { toast } from "./toast";

const TRASH_QUERY = ["books-trash"] as const;
const DAY_MS = 24 * 60 * 60 * 1000;

interface TrashResponse {
  books: TrashedBook[];
  retentionDays: number;
}

const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "medium",
});

function daysLeft(purgeAt: string): number {
  const diff = new Date(purgeAt).getTime() - Date.now();
  return Math.max(0, Math.ceil(diff / DAY_MS));
}

export function TrashSection() {
  const queryClient = useQueryClient();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<TrashedBook | null>(null);
  const [emptying, setEmptying] = useState(false);

  const trashQuery = useQuery({
    queryKey: TRASH_QUERY,
    queryFn: () => api.get<TrashResponse>("/api/books/trash"),
  });

  const books = trashQuery.data?.books ?? [];
  const retentionDays = trashQuery.data?.retentionDays ?? 90;

  async function handleRestore(book: TrashedBook) {
    setBusyId(book.id);
    try {
      await api.post(`/api/books/trash/${book.id}`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: TRASH_QUERY }),
        queryClient.invalidateQueries({ queryKey: BOOKS_KEY }),
      ]);
      toast(`"${book.title}" restaurado para a Estante`);
    } catch (cause) {
      toast(
        cause instanceof Error
          ? cause.message
          : "Não foi possível restaurar o livro.",
        { type: "error" }
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handlePermanentDelete(book: TrashedBook) {
    setBusyId(book.id);
    try {
      await api.del(`/api/books/trash/${book.id}`);
      setConfirmDelete(null);
      await queryClient.invalidateQueries({ queryKey: TRASH_QUERY });
      toast(`"${book.title}" excluído definitivamente`);
    } catch (cause) {
      toast(
        cause instanceof Error
          ? cause.message
          : "Não foi possível excluir definitivamente.",
        { type: "error" }
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleEmptyTrash() {
    setEmptying(true);
    try {
      await api.del("/api/books/trash");
      setConfirmEmpty(false);
      await queryClient.invalidateQueries({ queryKey: TRASH_QUERY });
      toast("Lixeira esvaziada");
    } catch (cause) {
      toast(
        cause instanceof Error
          ? cause.message
          : "Não foi possível esvaziar a Lixeira.",
        { type: "error" }
      );
    } finally {
      setEmptying(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-mute text-sm leading-normal">
          Livros removidos (pelo site ou por um Agente conectado) ficam aqui por{" "}
          <strong>{retentionDays} dias</strong> antes de serem apagados de vez.
        </p>
        {books.length > 0 ? (
          <Button
            className="border-line2 bg-card text-acc hover:border-acc"
            disabled={emptying}
            onClick={() => setConfirmEmpty(true)}
            size="sm"
            type="button"
            variant="neutral"
          >
            <Trash2 aria-hidden="true" className="size-4" />
            Esvaziar lixeira
          </Button>
        ) : null}
      </div>

      {trashQuery.isPending ? (
        <Skeleton className="h-24 w-full rounded-xl" />
      ) : books.length === 0 ? (
        <div className="rounded-xl border border-line bg-bg p-5 text-center text-mute text-sm">
          Sua Lixeira está vazia.
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {books.map((book) => {
            const remaining = daysLeft(book.purgeAt);
            const isBusy = busyId === book.id;
            return (
              <li
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-bg px-4 py-3"
                key={book.id}
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <strong className="text-sm">{book.title}</strong>
                  <p className="text-mute text-xs">
                    {book.author ? `${book.author} · ` : ""}
                    Removido em {dateFormat.format(new Date(book.deletedAt))} ·{" "}
                    {remaining === 0
                      ? "Exclusão definitiva hoje"
                      : `${remaining} dia${remaining === 1 ? "" : "s"} restante${remaining === 1 ? "" : "s"}`}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <ActionTooltip label="Restaurar">
                    <button
                      aria-label={`Restaurar ${book.title}`}
                      className="flex size-7 items-center justify-center rounded-md border border-line2 bg-card text-ink transition-colors hover:border-ink disabled:cursor-not-allowed disabled:opacity-60 max-[640px]:size-9"
                      disabled={isBusy}
                      onClick={() => handleRestore(book)}
                      type="button"
                    >
                      <RotateCcw aria-hidden="true" className="size-3.5" />
                    </button>
                  </ActionTooltip>
                  <ActionTooltip label="Apagar definitivamente">
                    <button
                      aria-label={`Apagar ${book.title} definitivamente`}
                      className="flex size-7 items-center justify-center rounded-md border border-line2 bg-card text-acc transition-colors hover:border-acc disabled:cursor-not-allowed disabled:opacity-60 max-[640px]:size-9"
                      disabled={isBusy}
                      onClick={() => setConfirmDelete(book)}
                      type="button"
                    >
                      <Trash2 aria-hidden="true" className="size-3.5" />
                    </button>
                  </ActionTooltip>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        confirmLabel="Apagar de vez"
        description={
          <>
            Tem certeza que deseja apagar{" "}
            <strong className="text-ink">{confirmDelete?.title}</strong>{" "}
            definitivamente? Essa ação não pode ser desfeita.
          </>
        }
        onConfirm={() => {
          if (confirmDelete) {
            handlePermanentDelete(confirmDelete);
          }
        }}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmDelete(null);
          }
        }}
        open={confirmDelete !== null}
        title="Apagar definitivamente?"
      />

      <ConfirmDialog
        confirmLabel={emptying ? "Esvaziando…" : "Esvaziar de vez"}
        description={
          <>
            Isso vai excluir definitivamente{" "}
            <strong className="text-ink">
              {books.length} livro{books.length === 1 ? "" : "s"}
            </strong>{" "}
            da sua Lixeira e não pode ser desfeito.
          </>
        }
        onConfirm={handleEmptyTrash}
        onOpenChange={setConfirmEmpty}
        open={confirmEmpty}
        title="Esvaziar lixeira?"
      />
    </div>
  );
}
