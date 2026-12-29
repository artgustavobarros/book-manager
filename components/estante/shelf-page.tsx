"use client";

import { cn } from "cn";
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  LayoutGridIcon,
  ListIcon,
  Share2Icon,
} from "lucide-react";
import { Popover } from "radix-ui";
import { useEffect, useMemo, useState } from "react";

import { useApp } from "@/components/app/app-provider";
import { PageMain } from "@/components/app/app-shell";
import { BookCard } from "@/components/books/book-card";
import { BookRow, LIST_COLUMNS } from "@/components/books/book-row";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Segmented, segClass } from "@/components/ui/segmented";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ActionTooltip } from "@/components/ui/tooltip";
import { useAutoCovers } from "@/hooks/use-auto-covers";
import { useBackup } from "@/hooks/use-backup";
import { useBookActions, useBooks } from "@/hooks/use-books";
import { useDragScroll } from "@/hooks/use-drag-scroll";
import { useShelfState } from "@/hooks/use-shelf-state";
import { preloadCovers } from "@/lib/client/preload-covers";
import { scopeFromShelf, toPublicBooks } from "@/lib/domain/share";
import {
  type Chip,
  DEFAULT_SHELF,
  facetLabel,
  filterBooks,
  type ShelfView,
  SORT_GROUPS,
  SORT_LABELS,
  type SortKey,
  shelfChips,
  sortBooks,
} from "@/lib/domain/shelf";
import { nf } from "@/lib/domain/text";
import type { Book } from "@/lib/domain/types";

import { toast } from "../app/toast";

const PAGE = 18;
/** Largura mínima do card de capa fora da faixa mobile (160px). */
const CARD_MIN = 160;

function SortMenu({
  sort,
  onSort,
}: {
  sort: SortKey;
  onSort: (k: SortKey) => void;
}) {
  // Até 640px o gatilho mostra só "Ordenar" até a pessoa escolher outra ordenação.
  const chosen = sort !== DEFAULT_SHELF.sort;
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root onOpenChange={setOpen} open={open}>
      <Popover.Trigger asChild>
        <button
          className="flex h-9 items-center gap-2 rounded-full border border-line2 bg-card pr-3 pl-4 text-ink text-sm transition-[border-color] duration-200 hover:border-ink max-[640px]:min-h-11"
          type="button"
        >
          <span className={cn("text-mute", chosen && "max-[640px]:sr-only")}>
            Ordenar
          </span>
          <span
            className={cn("font-semibold", !chosen && "max-[640px]:hidden")}
          >
            {SORT_LABELS[sort]}
          </span>
          <span
            className={cn(
              "inline-block text-mute text-xs transition-transform duration-200",
              open && "rotate-180"
            )}
          >
            ▾
          </span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          aria-label="Ordenar"
          className="z-[41] flex w-[272px] max-w-[calc(100vw-32px)] animate-[acv-fade_200ms_both] flex-col gap-0.5 rounded-2xl border border-line2 bg-card p-2 text-ink shadow-popover outline-none"
          sideOffset={8}
        >
          {SORT_GROUPS.map((g) => (
            <div
              className="flex items-center justify-between gap-3 rounded-lg py-2 pr-2 pl-3"
              key={g.label}
            >
              <span className="font-medium text-ink text-sm">{g.label}</span>
              <div className="flex gap-0.5 rounded-lg bg-seg p-0.5">
                {g.opts.map(([k, l]) => (
                  <ActionTooltip key={k} label={g.label + " " + l}>
                    <button
                      aria-pressed={sort === k}
                      className={cn(
                        "whitespace-nowrap rounded-md border-0 px-2 py-1 font-semibold text-xs",
                        segClass(sort === k)
                      )}
                      onClick={() => {
                        onSort(k);
                        setOpen(false);
                      }}
                      type="button"
                    >
                      {l}
                    </button>
                  </ActionTooltip>
                ))}
              </div>
            </div>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function SortHeader({
  label,
  ascKey,
  descKey,
  defaultKey = ascKey,
  currentSort,
  onSort,
  className,
}: {
  label: string;
  ascKey: SortKey;
  descKey: SortKey;
  defaultKey?: SortKey;
  currentSort: SortKey;
  onSort: (k: SortKey) => void;
  className?: string;
}) {
  const isAsc = currentSort === ascKey;
  const isDesc = currentSort === descKey;
  const isActive = isAsc || isDesc;

  const handleClick = () => {
    if (isAsc) {
      onSort(descKey);
    } else if (isDesc) {
      onSort(ascKey);
    } else {
      onSort(defaultKey);
    }
  };

  return (
    <ActionTooltip
      label={`Ordenar por ${label} (${
        isActive
          ? isAsc
            ? "crescente · clique para inverter"
            : "decrescente · clique para inverter"
          : "clique para ordenar"
      })`}
    >
      <button
        aria-label={`Ordenar por ${label}${
          isActive ? (isAsc ? " (crescente)" : " (decrescente)") : ""
        }`}
        aria-pressed={isActive}
        className={cn(
          "group -mx-1 flex items-center gap-1 rounded border-0 bg-transparent px-1 py-0.5 text-left font-semibold text-xs transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line2",
          isActive ? "font-bold text-ink" : "text-mute",
          className
        )}
        onClick={handleClick}
        type="button"
      >
        <span className="truncate">{label}</span>
        <span className="inline-flex size-3.5 flex-none items-center justify-center">
          {isAsc ? (
            <ArrowUpIcon aria-hidden="true" className="size-3 text-acc" />
          ) : isDesc ? (
            <ArrowDownIcon aria-hidden="true" className="size-3 text-acc" />
          ) : (
            <ArrowUpDownIcon
              aria-hidden="true"
              className="size-2.5 opacity-0 transition-opacity group-hover:opacity-60"
            />
          )}
        </span>
      </button>
    </ActionTooltip>
  );
}

function EmptyCard({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-line bg-card px-5 py-16 text-center">
      <span className="font-semibold text-lg">{title}</span>
      <span className="max-w-[380px] text-pretty text-mute text-sm leading-[1.5]">
        {text}
      </span>
      {children}
    </div>
  );
}

const CHIP_ROW =
  "scrollbar-none flex flex-wrap items-center gap-2 max-[640px]:mx-[-16px] max-[640px]:cursor-grab max-[640px]:snap-x max-[640px]:scroll-px-4 max-[640px]:flex-nowrap max-[640px]:overflow-x-auto max-[640px]:px-4 max-[640px]:data-[dragging=true]:cursor-grabbing max-[640px]:data-[dragging=true]:select-none max-[640px]:data-[dragging=true]:snap-none";

function FilterChip<K extends string>({
  chip: c,
  on,
  onClick,
}: {
  chip: Chip<K>;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button
      aria-pressed={on}
      className={cn(
        "flex h-8 flex-none snap-start items-center gap-2 whitespace-nowrap rounded-full border px-3 font-medium text-sm transition-[background-color,color,border-color] duration-200 active:scale-95 max-[640px]:min-h-10",
        on ? "border-ink bg-ink text-card" : "border-line2 bg-card text-ink"
      )}
      onClick={onClick}
      type="button"
    >
      {c.dot ? (
        <span
          className="inline-block size-2 rounded-full"
          style={{ background: c.dot }}
        />
      ) : null}
      <span>{c.label}</span>
      <span className="tabular-nums">{c.count}</span>
    </button>
  );
}

export function ShelfPage() {
  const app = useApp();
  const books = useBooks();
  const { remove } = useBookActions();
  const backup = useBackup();
  const { state, setShelf, goShelf } = useShelfState();
  const [toDelete, setToDelete] = useState<Book | null>(null);
  const coverRef = useAutoCovers();
  const readingDrag = useDragScroll<HTMLDivElement>();
  const situationDrag = useDragScroll<HTMLDivElement>();

  const list = useMemo(
    () =>
      sortBooks(
        filterBooks(books, {
          q: state.q,
          reading: state.reading,
          situation: state.situation,
          facet: state.facet,
        }),
        state.sort
      ),
    [books, state.q, state.reading, state.situation, state.facet, state.sort]
  );
  const chips = useMemo(
    () =>
      shelfChips(books, {
        reading: state.reading,
        situation: state.situation,
      }),
    [books, state.reading, state.situation]
  );

  const byAuthor = (name: string) =>
    goShelf({ facet: { kind: "autor", value: name } });
  const pageCount = Math.max(1, Math.ceil(list.length / PAGE));
  const currentPage = Math.min(state.page, pageCount);
  useEffect(() => {
    const url = new URL(window.location.href);
    const canonical = currentPage > 1 ? String(currentPage) : null;
    if (url.searchParams.get("pagina") === canonical) {
      return;
    }
    if (canonical) {
      url.searchParams.set("pagina", canonical);
    } else {
      url.searchParams.delete("pagina");
    }
    window.history.replaceState(null, "", url.pathname + url.search);
  }, [currentPage]);
  const first = (currentPage - 1) * PAGE;
  const visible = list.slice(first, first + PAGE);
  if (state.view === "grid") {
    preloadCovers(visible);
  }
  const shelfEmpty = books.length === 0;
  const noMatch = !shelfEmpty && list.length === 0;

  return (
    <PageMain>
      <div className="flex flex-wrap items-end justify-between gap-4 max-[640px]:flex-nowrap max-[640px]:items-center">
        <div className="flex flex-col gap-1">
          <span className="text-mute text-sm max-[640px]:hidden">
            {(list.length === books.length
              ? nf(books.length)
              : nf(list.length) + " de " + nf(books.length)) +
              (books.length === 1 ? " livro" : " livros")}
          </span>
          <h1 className="m-0 font-bold font-title text-3xl">Estante</h1>
        </div>
        {shelfEmpty ? null : (
          <div className="flex flex-wrap items-center gap-2">
            <ActionTooltip label="Compartilhar o que está filtrado">
              <button
                aria-label="Compartilhar"
                className="flex h-9 items-center gap-2 rounded-full border border-line2 bg-card px-4 font-semibold text-ink text-sm transition-[border-color] duration-200 hover:border-ink max-[640px]:size-11 max-[640px]:justify-center max-[640px]:px-0"
                onClick={() =>
                  app.openShare(scopeFromShelf(state, toPublicBooks(books)))
                }
                type="button"
              >
                <Share2Icon aria-hidden="true" className="size-4" />
                <span className="max-[640px]:sr-only">Compartilhar</span>
              </button>
            </ActionTooltip>
            <SortMenu onSort={(sort) => setShelf({ sort })} sort={state.sort} />
            <Segmented<ShelfView>
              className="rounded-lg p-1 max-[640px]:hidden"
              itemClassName="rounded-lg px-3 py-2 text-sm"
              label="Visualização"
              onChange={(view) => setShelf({ view })}
              options={[
                ["grid", "Capas"],
                ["list", "Lista"],
              ]}
              value={state.view}
            />
          </div>
        )}
      </div>

      {shelfEmpty ? null : (
        <div className="flex flex-col gap-2">
          <div
            {...readingDrag}
            aria-label="Leitura"
            className={CHIP_ROW}
            role="group"
          >
            {state.facet ? (
              <button
                className="flex h-8 flex-none animate-[acv-fade_300ms_both] snap-start items-center gap-2 whitespace-nowrap rounded-full border-0 bg-acc px-3 font-semibold text-sm text-white active:scale-95"
                onClick={() => setShelf({ facet: null })}
                type="button"
              >
                <span>{facetLabel(state.facet)}</span>
                <span className="opacity-80">✕</span>
              </button>
            ) : null}
            {chips.reading.map((c) => (
              <FilterChip
                chip={c}
                key={c.k}
                on={state.reading === c.k}
                onClick={() =>
                  setShelf({ reading: state.reading === c.k ? "todos" : c.k })
                }
              />
            ))}
          </div>
          <div
            {...situationDrag}
            aria-label="Situação"
            className={CHIP_ROW}
            role="group"
          >
            {chips.situation.map((c) => (
              <FilterChip
                chip={c}
                key={c.k}
                on={state.situation === c.k}
                onClick={() =>
                  setShelf({
                    situation: state.situation === c.k ? "todas" : c.k,
                  })
                }
              />
            ))}
          </div>
        </div>
      )}

      {shelfEmpty ? (
        <EmptyCard
          text="Registre o primeiro livro ou traga o acervo da sua planilha."
          title="Sua estante está vazia"
        >
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button
              className="h-10 rounded-lg border-0 bg-acc px-5 font-semibold text-onacc text-sm hover:bg-acc2"
              onClick={() => app.openEdit(null)}
              type="button"
            >
              + Registrar livro
            </button>
            <button
              className="h-10 rounded-lg border border-line2 bg-card px-4 font-semibold text-ink text-sm hover:border-ink"
              onClick={() => app.setSyncOpen(true)}
              type="button"
            >
              Sincronizar planilha
            </button>
            <button
              className="h-10 rounded-lg border border-line2 bg-card px-4 font-semibold text-ink text-sm hover:border-ink"
              onClick={backup.pickRestore}
              type="button"
            >
              Restaurar backup
            </button>
          </div>
        </EmptyCard>
      ) : null}
      {noMatch ? (
        <EmptyCard
          text="Nenhum livro corresponde à busca e aos filtros atuais."
          title="Nenhum livro encontrado"
        >
          <button
            className="mt-3 h-10 rounded-lg border border-ink bg-transparent px-4 font-semibold text-ink text-sm transition-[background-color,color] duration-200 hover:bg-ink hover:text-card"
            onClick={() =>
              setShelf({
                q: "",
                reading: "todos",
                situation: "todas",
                facet: null,
              })
            }
            type="button"
          >
            Limpar filtros
          </button>
        </EmptyCard>
      ) : null}

      {list.length > 0 ? (
        <div className="hidden justify-end max-[640px]:flex">
          <ToggleGroup
            aria-label="Visualização"
            className="gap-0.5 rounded-lg bg-seg p-0.5"
            onValueChange={(v) => {
              const view = v[0] as ShelfView | undefined;
              if (view) {
                setShelf({ view });
              }
            }}
            value={[state.view]}
          >
            {(
              [
                ["grid", "Capas", LayoutGridIcon],
                ["list", "Lista", ListIcon],
              ] as const
            ).map(([k, label, Icon]) => (
              <ActionTooltip key={k} label={label}>
                <ToggleGroupItem
                  aria-label={label}
                  className={cn(
                    "size-11 rounded-md hover:bg-transparent aria-pressed:bg-card",
                    segClass(state.view === k)
                  )}
                  value={k}
                >
                  <Icon aria-hidden="true" className="size-5" />
                </ToggleGroupItem>
              </ActionTooltip>
            ))}
          </ToggleGroup>
        </div>
      ) : null}

      {state.view === "grid" && list.length > 0 ? (
        <div
          className="grid grid-cols-[repeat(auto-fill,minmax(var(--card-min),1fr))] gap-x-5 gap-y-7 pt-2 max-[641px]:grid-cols-2 max-[641px]:gap-x-3"
          style={{ "--card-min": CARD_MIN + "px" } as React.CSSProperties}
        >
          {visible.map((b, i) => (
            <BookCard
              book={b}
              coverRef={coverRef}
              delayMs={(i % PAGE) * 20}
              key={b.id}
              onAuthor={byAuthor}
            />
          ))}
        </div>
      ) : null}

      {state.view === "list" && list.length > 0 ? (
        <div>
          <p className="mb-2 hidden text-mute text-xs min-[641px]:max-[768px]:block">
            Deslize para ver todas as colunas e ações da lista.
          </p>
          <div
            aria-label="Lista de livros; deslize para ver mais colunas"
            className="overflow-x-auto rounded-xl border border-line bg-card max-[640px]:overflow-visible"
            role="region"
            tabIndex={0}
          >
            <div className="flex min-w-[760px] flex-col max-[640px]:min-w-0 lg:min-w-[1120px]">
              <div
                className={
                  LIST_COLUMNS +
                  "items-center border-line border-b bg-hov font-semibold text-mute text-xs max-[640px]:hidden"
                }
              >
                <SortHeader
                  ascKey="ordem"
                  currentSort={state.sort}
                  descKey="ordem-desc"
                  label="#"
                  onSort={(sort) => setShelf({ sort })}
                />
                <span />
                <SortHeader
                  ascKey="titulo"
                  currentSort={state.sort}
                  descKey="titulo-desc"
                  label="Título"
                  onSort={(sort) => setShelf({ sort })}
                />
                <SortHeader
                  ascKey="autor"
                  currentSort={state.sort}
                  descKey="autor-desc"
                  label="Autor(a)"
                  onSort={(sort) => setShelf({ sort })}
                />
                <SortHeader
                  ascKey="editora"
                  className="max-lg:hidden"
                  currentSort={state.sort}
                  descKey="editora-desc"
                  label="Editora"
                  onSort={(sort) => setShelf({ sort })}
                />
                <SortHeader
                  ascKey="genero"
                  currentSort={state.sort}
                  descKey="genero-desc"
                  label="Gênero / País"
                  onSort={(sort) => setShelf({ sort })}
                />
                <SortHeader
                  ascKey="lanc-antigos"
                  className="max-lg:hidden"
                  currentSort={state.sort}
                  defaultKey="lanc-novos"
                  descKey="lanc-novos"
                  label="Ano"
                  onSort={(sort) => setShelf({ sort })}
                />
                <SortHeader
                  ascKey="antigos"
                  currentSort={state.sort}
                  defaultKey="recentes"
                  descKey="recentes"
                  label="Aquisição"
                  onSort={(sort) => setShelf({ sort })}
                />
                <SortHeader
                  ascKey="leitura"
                  currentSort={state.sort}
                  descKey="leitura-desc"
                  label="Leitura"
                  onSort={(sort) => setShelf({ sort })}
                />
                <span />
              </div>
              {visible.map((b) => (
                <BookRow
                  book={b}
                  coverRef={coverRef}
                  key={b.id}
                  onAuthor={byAuthor}
                  onDelete={setToDelete}
                />
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {list.length > 0 ? (
        <nav
          aria-label="Páginas da estante"
          className="flex flex-wrap items-center justify-center gap-2 pt-5 text-sm"
        >
          <span className="w-full text-center text-mute">
            Mostrando {first + 1}–{Math.min(first + PAGE, list.length)} de{" "}
            {nf(list.length)} livros · Página {currentPage} de {pageCount}
          </span>
          <button
            aria-label="Primeira página"
            className="min-h-11 rounded-lg border border-line2 bg-card px-3 text-ink disabled:cursor-not-allowed disabled:opacity-50"
            disabled={currentPage === 1}
            onClick={() => {
              setShelf({ page: 1 });
              window.scrollTo({ top: 0 });
            }}
            type="button"
          >
            Primeira
          </button>
          <button
            aria-label="Página anterior"
            className="min-h-11 rounded-lg border border-line2 bg-card px-3 text-ink disabled:cursor-not-allowed disabled:opacity-50"
            disabled={currentPage === 1}
            onClick={() => {
              setShelf({ page: currentPage - 1 });
              window.scrollTo({ top: 0 });
            }}
            type="button"
          >
            Anterior
          </button>
          {Array.from(
            { length: Math.min(3, pageCount) },
            (_, i) => Math.max(1, Math.min(pageCount - 2, currentPage - 1)) + i
          ).map((number) => (
            <button
              aria-current={number === currentPage ? "page" : undefined}
              aria-label={`Página ${number}`}
              className={cn(
                "min-h-11 min-w-11 rounded-lg border px-3",
                number === currentPage
                  ? "border-ink bg-ink text-card"
                  : "border-line2 bg-card text-ink"
              )}
              key={number}
              onClick={() => {
                setShelf({ page: number });
                window.scrollTo({ top: 0 });
              }}
              type="button"
            >
              {number}
            </button>
          ))}
          <button
            aria-label="Próxima página"
            className="min-h-11 rounded-lg border border-line2 bg-card px-3 text-ink disabled:cursor-not-allowed disabled:opacity-50"
            disabled={currentPage === pageCount}
            onClick={() => {
              setShelf({ page: currentPage + 1 });
              window.scrollTo({ top: 0 });
            }}
            type="button"
          >
            Próxima
          </button>
          <button
            aria-label="Última página"
            className="min-h-11 rounded-lg border border-line2 bg-card px-3 text-ink disabled:cursor-not-allowed disabled:opacity-50"
            disabled={currentPage === pageCount}
            onClick={() => {
              setShelf({ page: pageCount });
              window.scrollTo({ top: 0 });
            }}
            type="button"
          >
            Última
          </button>
        </nav>
      ) : null}

      <ConfirmDialog
        confirmLabel="Excluir"
        description={
          toDelete
            ? `Excluir “${toDelete.title}” do acervo? Esta ação não pode ser desfeita.`
            : ""
        }
        onConfirm={() => {
          const b = toDelete!;
          setToDelete(null);
          void remove(b.id).then(
            (ok) => ok && toast("Livro excluído", { type: "info" })
          );
        }}
        onOpenChange={(o) => !o && setToDelete(null)}
        open={!!toDelete}
        title="Excluir livro?"
      />
    </PageMain>
  );
}
