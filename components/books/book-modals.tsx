"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { cn } from "cn";
import { ArrowLeftIcon, Share2Icon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Controller,
  type UseFormReturn,
  useForm,
  useWatch,
} from "react-hook-form";

import { useApp } from "@/components/app/app-provider";
import { toast } from "@/components/app/toast";
import {
  type BookConfirmData,
  BookConfirmModal,
} from "@/components/books/book-confirm-modal";
import { BookLookupOption } from "@/components/books/book-lookup-option";
import { BookPhotoSearch } from "@/components/books/book-photo-search";
import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
} from "@/components/ui/autocomplete";
import { Button } from "@/components/ui/button";
import {
  Modal,
  ModalClose,
  useModalClose,
  useModalDraft,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ActionTooltip } from "@/components/ui/tooltip";
import { useBookActions, useBooks } from "@/hooks/use-books";
import { useShelfState } from "@/hooks/use-shelf-state";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { searchCatalogs } from "@/lib/client/lookup";
import type { PhotoReading } from "@/lib/domain/book-photo";
import {
  READINGS,
  readingYearFor,
  SITUATIONS,
  type StateInfo,
} from "@/lib/domain/book-state";
import { coverColors, coverImage } from "@/lib/domain/cover";
import { GENRES, suggestions } from "@/lib/domain/genres";
import type { LookupResult } from "@/lib/domain/lookup";
import { capitalize, fmtDate, nf, norm } from "@/lib/domain/text";
import type { Book } from "@/lib/domain/types";
import {
  type BookFormOutput,
  type BookFormValues,
  bookFormSchema,
} from "@/lib/validation/book";

// --- Peças compartilhadas ----------------------------------------------------

const READING_OPTIONS = READINGS.map((s) => ({ label: s.label, value: s.k }));
const SITUATION_OPTIONS = SITUATIONS.map((s) => ({
  label: s.label,
  value: s.k,
}));

/** Painel da capa (esquerda no desktop, linha no topo abaixo de 640px). */
function CoverPanel({
  title,
  author,
  coverUrl,
  hint,
  edit,
}: {
  title: string;
  author: string;
  coverUrl: string | null;
  hint: string;
  edit?: boolean;
}) {
  const { coverBg, coverInk } = coverColors(title, author);
  return (
    <div
      className={cn(
        "flex max-w-full flex-[0_0_240px] flex-col items-stretch gap-3 bg-card p-6",
        "max-[640px]:flex-[1_1_100%] max-[640px]:flex-row max-[640px]:items-center max-[640px]:gap-[14px]",
        edit
          ? "max-[640px]:px-[18px] max-[640px]:py-0"
          : "max-[640px]:px-[18px] max-[640px]:py-4"
      )}
    >
      <div
        className={cn(
          "relative flex aspect-[2/3] w-full flex-none flex-col justify-between overflow-hidden rounded-md px-[14px] py-4 shadow-lift",
          "max-[640px]:w-[84px] max-[640px]:px-[7px] max-[640px]:py-2"
        )}
        style={{ background: coverBg, color: coverInk }}
      >
        <span
          className={cn(
            "font-semibold text-[10px] uppercase tracking-[.1em]",
            "max-[640px]:text-[6px]"
          )}
        >
          {author}
        </span>
        <span
          className={cn(
            "font-bold text-[22px] leading-[1.08]",
            "max-[640px]:text-xs"
          )}
        >
          {title}
        </span>
        <span
          className="absolute inset-0 bg-center bg-cover"
          style={{ backgroundImage: coverImage(coverUrl) }}
        />
      </div>
      <span className="text-mute text-xs leading-[1.5]">{hint}</span>
    </div>
  );
}

/** Excluir em dois cliques ("Excluir livro" → "Confirmar exclusão"). */
function DeleteButton({ onConfirm }: { onConfirm: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <button
      className="-ml-3 h-9 rounded-lg border-0 bg-transparent px-3 font-semibold text-acc text-sm hover:bg-hov"
      onClick={() => (confirm ? onConfirm() : setConfirm(true))}
      type="button"
    >
      {confirm ? "Confirmar exclusão" : "Excluir livro"}
    </button>
  );
}

function useDelete() {
  const app = useApp();
  const { remove } = useBookActions();
  return (book: Book) => {
    app.closeModal();
    void remove(book.id).then(
      (ok) => ok && toast("Livro excluído", { type: "info" })
    );
  };
}

// --- Ficha (visualizar) ------------------------------------------------------

function ViewModal({ book }: { book: Book }) {
  const app = useApp();
  const { goShelf } = useShelfState();
  const del = useDelete();
  const contentRef = useRef<HTMLDivElement>(null);
  const author = book.author || "Autor desconhecido";
  const rows: [string, string | number | null][] = [
    ["Editora", book.publisher],
    ["Gênero da obra", book.genre],
    ["Páginas", book.pages ? nf(book.pages) : ""],
    ["Nacionalidade", book.nationality ? capitalize(book.nationality) : ""],
    ["Gênero do autor(a)", book.authorGender],
    ["Cor/etnia do autor(a)", book.authorEthnicity],
    ["Ano de lançamento", book.yearPublished],
    ["Data de aquisição", book.acquiredOn ? fmtDate(book.acquiredOn) : ""],
    ["Ano em que foi lido", book.yearRead],
  ];
  return (
    <div className="flex flex-wrap" ref={contentRef}>
      <CoverPanel
        author={author}
        coverUrl={book.coverUrl}
        hint={
          book.acquiredOn
            ? "No acervo desde " + fmtDate(book.acquiredOn) + "."
            : ""
        }
        title={book.title}
      />
      <div
        className={cn(
          "flex min-w-0 flex-[1_1_400px] flex-col gap-5 px-[26px] py-6",
          "max-[640px]:px-[18px] max-[640px]:py-5"
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="font-semibold text-mute text-xs tabular-nums">
              {book.orderNo ? "Nº " + book.orderNo + " do acervo" : ""}
            </span>
            <h2 className="m-0 text-balance font-bold font-title text-2xl leading-[1.15]">
              {book.title}
            </h2>
            <ActionTooltip label="Ver todos os livros deste autor">
              <button
                className="self-start border-0 bg-transparent p-0 text-base text-mute hover:text-acc hover:underline"
                onClick={() => {
                  app.closeModal();
                  goShelf({ facet: { kind: "autor", value: author } });
                }}
                type="button"
              >
                {author}
              </button>
            </ActionTooltip>
          </div>
          <ModalClose />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Select
            items={READING_OPTIONS}
            onValueChange={(value) => {
              if (value) {
                app.setReading(book, value);
              }
            }}
            value={book.reading}
          >
            <SelectTrigger
              aria-label="Leitura"
              className="h-9 w-auto min-w-36 font-semibold"
            />
            <SelectContent container={contentRef}>
              {READINGS.map((s) => (
                <SelectItem key={s.k} value={s.k}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            items={SITUATION_OPTIONS}
            onValueChange={(value) => {
              if (value) {
                app.setSituation(book, value);
              }
            }}
            value={book.situation}
          >
            <SelectTrigger
              aria-label="Situação"
              className="h-9 w-auto min-w-36 font-semibold"
            />
            <SelectContent container={contentRef}>
              {SITUATIONS.map((s) => (
                <SelectItem key={s.k} value={s.k}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {book.situation === "emprestado" && book.borrower ? (
            <span className="rounded-full bg-lentbg px-3 py-1 font-semibold text-lentfg text-sm">
              Emprestado para {book.borrower}
            </span>
          ) : null}
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(152px,1fr))] gap-x-5 gap-y-4 border-soft border-y py-4">
          {rows.map(([label, value]) => (
            <div className="flex min-w-0 flex-col gap-1" key={label}>
              <span className="font-semibold text-mute text-xs uppercase tracking-[.05em]">
                {label}
              </span>
              <span className="font-medium text-sm [overflow-wrap:anywhere]">
                {value || "—"}
              </span>
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <span className="font-semibold text-mute text-xs uppercase tracking-[.05em]">
            Anotações pessoais
          </span>
          <div className="whitespace-pre-wrap rounded-xl bg-hov p-4 text-ink text-sm leading-[1.6]">
            {book.notes || "Sem anotações."}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <DeleteButton onConfirm={() => del(book)} />
          <div className="flex flex-wrap gap-2">
            {/* Livro doado não aparece na estante pública. */}
            {book.situation === "doado" ? null : (
              <ActionTooltip label="Compartilhar este livro">
                <button
                  className="flex h-10 items-center gap-2 rounded-lg border border-line2 bg-card px-4 font-semibold text-ink text-sm transition-[border-color] duration-150 hover:border-ink"
                  onClick={() =>
                    app.openShare({ kind: "livro", bookId: book.id })
                  }
                  type="button"
                >
                  <Share2Icon aria-hidden="true" className="size-4" />
                  Compartilhar
                </button>
              </ActionTooltip>
            )}
            <button
              className="h-10 rounded-lg border-0 bg-acc px-5 font-semibold text-onacc text-sm hover:bg-acc2"
              onClick={() => app.openEdit(book.id)}
              type="button"
            >
              Editar ficha
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// --- Registrar / editar -------------------------------------------------------

const str = (v: string | number | null | undefined) =>
  v == null ? "" : String(v);

/** Pílulas de escolha única da ficha, para a Leitura e para a Situação. */
function StateRadios<K extends string>({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: readonly StateInfo<K>[];
  value: K;
  onPick: (k: K) => void;
}) {
  return (
    <div className="col-span-full flex flex-col gap-2 font-medium text-mute text-xs">
      {label}
      <div
        aria-label={label}
        className="flex flex-wrap gap-2"
        role="radiogroup"
      >
        {options.map((s) => {
          const on = value === s.k;
          return (
            <button
              aria-checked={on}
              className={cn(
                "flex h-8 items-center gap-2 rounded-full border px-3 font-medium text-sm active:scale-95",
                on
                  ? "border-ink bg-ink text-card"
                  : "border-line2 bg-card text-ink"
              )}
              key={s.k}
              onClick={() => onPick(s.k)}
              role="radio"
              type="button"
            >
              <span
                className="size-2 rounded-full"
                style={{ background: s.dot }}
              />
              {s.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function toFormValues(b: Book | null, orderNo: number): BookFormValues {
  return {
    orderNo: str(b ? b.orderNo : orderNo),
    title: b?.title ?? "",
    author: str(b?.author),
    authorGender: b?.authorGender ?? "",
    authorEthnicity: str(b?.authorEthnicity),
    nationality: str(b?.nationality),
    publisher: str(b?.publisher),
    genre: str(b?.genre),
    yearPublished: str(b?.yearPublished),
    pages: str(b?.pages),
    acquiredOn: str(b?.acquiredOn),
    reading: b?.reading ?? "nao-lido",
    situation: b?.situation ?? "em-casa",
    borrower: str(b?.borrower),
    yearRead: str(b?.yearRead),
    notes: str(b?.notes),
    coverUrl: str(b?.coverUrl),
  };
}

/** Opções de "Gênero do autor(a)"; `null` é o "—" (campo vazio). */
const AUTHOR_GENDERS = [
  { value: null, label: "—" },
  { value: "Homem", label: "Homem" },
  { value: "Mulher", label: "Mulher" },
  { value: "Não definido", label: "Não definido" },
];

/** Sugestão de autocomplete; `create` é o item "Adicionar “texto”" para um valor novo. */
interface CreatableOption {
  create?: boolean;
  label: string;
  value: string;
}

/** Sugestões + "Adicionar “texto”" quando o texto digitado ainda não está na lista. */
function withCreate(options: string[], text: string): CreatableOption[] {
  const items: CreatableOption[] = options.map((o) => ({ value: o, label: o }));
  const typed = text.trim();
  if (typed && !options.some((o) => norm(o) === norm(typed))) {
    items.push({
      value: typed,
      label: "Adicionar “" + typed + "”",
      create: true,
    });
  }
  return items;
}

const fieldInput =
  "h-10 w-full min-w-0 rounded-lg border border-line2 bg-card px-3 text-sm text-ink outline-none placeholder:text-[light-dark(#757575,#a9a9a9)] focus:border-ink aria-invalid:border-acc";

function Field({
  label,
  error,
  className,
  children,
}: {
  label: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        "flex flex-col gap-2 font-medium text-mute text-xs",
        className
      )}
    >
      {label}
      {children}
      {error ? (
        <span className="font-normal text-acc text-xs" role="alert">
          {error}
        </span>
      ) : null}
    </label>
  );
}

function setFormField(
  form: UseFormReturn<BookFormValues, unknown, BookFormOutput>,
  k: keyof BookFormValues,
  v: string | null | undefined
) {
  if (v) {
    form.setValue(k, v, { shouldDirty: true, shouldValidate: true });
  }
}

function applyLookupToForm(
  form: UseFormReturn<BookFormValues, unknown, BookFormOutput>,
  r: LookupResult,
  reading?: PhotoReading | null
) {
  if (r.coverOnly) {
    setFormField(form, "title", reading?.title);
    setFormField(form, "author", reading?.author);
    setFormField(form, "coverUrl", r.cover);
  } else {
    setFormField(form, "title", r.title || reading?.title);
    setFormField(form, "author", r.author || reading?.author);
    setFormField(form, "genre", r.genre);
    setFormField(form, "publisher", r.publisher);
    setFormField(form, "yearPublished", r.year);
    setFormField(form, "pages", r.pages);
    setFormField(form, "coverUrl", r.cover);
  }
}

function applyReadingToForm(
  form: UseFormReturn<BookFormValues, unknown, BookFormOutput>,
  reading: PhotoReading
) {
  setFormField(form, "title", reading.title);
  setFormField(form, "author", reading.author);
}

function OnlineSearch({
  form,
  mode = "inline",
  onPicked,
  onManual,
}: {
  form: UseFormReturn<BookFormValues, unknown, BookFormOutput>;
  mode?: "inline" | "discover";
  onPicked?: (sourceMessage: string) => void;
  onManual?: () => void;
}) {
  const isDiscover = mode === "discover";
  const [sq, setSq] = useState("");
  const [loading, setLoading] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [results, setResults] = useState<LookupResult[] | null>(null);
  const [confirmData, setConfirmData] = useState<BookConfirmData | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const focusSearchRef = useRef(false);
  // Só a busca mais recente pode preencher os resultados.
  const searchId = useRef(0);

  async function run(query?: string) {
    if (loading) {
      return;
    }
    const q =
      query ??
      (sq.trim() || (isDiscover ? "" : form.getValues("title").trim()));
    if (!q) {
      setResults(null);
      return setMsg("Digite um título ou ISBN.");
    }
    if (query) {
      setSq(query);
    }
    const id = ++searchId.current;
    setLoading(true);
    setMsg("");
    setResults(null);
    const { results, failed } = await searchCatalogs(q);
    if (id !== searchId.current) {
      return;
    }
    setLoading(false);
    if (isDiscover) {
      setConfirmData({
        candidates: results,
        catalogFailed: failed,
        searchQuery: q,
      });
      return;
    }
    setResults(results);
    setMsg(
      failed
        ? "Não foi possível consultar os catálogos. Verifique a conexão."
        : results.length
          ? ""
          : "Nenhum resultado encontrado."
    );
  }

  function pick(r: LookupResult, reading?: PhotoReading | null) {
    applyLookupToForm(form, r, reading);
    setResults(null);
    setConfirmData(null);
    const filledMsg =
      "Dados preenchidos a partir de " + r.source + ". Revise antes de salvar.";
    setMsg(filledMsg);
    onPicked?.(filledMsg);
  }

  const photoSearchProps = {
    disabled: loading,
    onBusyChange: (busy: boolean) => {
      setPhotoBusy(busy);
      if (busy) {
        setResults(null);
        setMsg("");
      }
    },
    onFocusForm: () => form.setFocus("title"),
    onManual,
    onSelectBook: (result: LookupResult, reading: PhotoReading | null) => {
      pick(result, reading);
    },
    onUseReading: (reading: PhotoReading) => {
      applyReadingToForm(form, reading);
      setResults(null);
      const readMsg =
        "Dados preenchidos com a leitura da imagem. Revise antes de salvar.";
      setMsg(readMsg);
      onPicked?.(readMsg);
    },
  };

  const searchCard = (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-hov p-4">
      {isDiscover ? (
        <div className="flex flex-col gap-0.5">
          <span className="font-semibold text-ink text-sm">
            Pesquise a obra
          </span>
          <span className="text-mute text-xs leading-relaxed">
            Buscar online por título ou ISBN · Google Livros, Apple Books, Open
            Library e Amazon (ISBN)
          </span>
        </div>
      ) : (
        <span className="font-semibold text-mute text-xs">
          Buscar online por título ou ISBN · Google Livros, Apple Books, Open
          Library e Amazon (ISBN)
        </span>
      )}
      <div
        className={cn(
          "grid items-center gap-2",
          isDiscover
            ? "grid-cols-[minmax(0,1fr)_auto]"
            : "grid-cols-[minmax(0,1fr)_auto_auto] max-[640px]:grid-cols-[minmax(0,1fr)_auto]"
        )}
      >
        <input
          aria-label="Buscar online"
          className={cn(fieldInput, "min-w-0 flex-1")}
          disabled={photoBusy}
          onChange={(e) => setSq(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void run();
            }
          }}
          placeholder="ex.: Torto arado ou 9788554512348"
          ref={searchInputRef}
          value={sq}
        />
        <button
          className="h-10 flex-none rounded-lg border-0 bg-acc px-4 font-semibold text-onacc text-sm hover:bg-acc2 disabled:cursor-wait disabled:opacity-60"
          disabled={loading || photoBusy}
          onClick={() => void run()}
          type="button"
        >
          {loading ? "Buscando…" : "Buscar"}
        </button>
        {isDiscover ? null : <BookPhotoSearch {...photoSearchProps} />}
      </div>
      {msg ? <span className="text-mute text-xs">{msg}</span> : null}
      {!isDiscover && loading ? (
        <div
          aria-busy="true"
          aria-label="Buscando nos catálogos"
          className="-mx-2 flex flex-col gap-0.5"
          role="status"
        >
          {[0, 1, 2].map((i) => (
            <div className="flex items-center gap-3 rounded-lg p-2" key={i}>
              <Skeleton className="h-12 w-8 flex-none rounded" />
              <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                <Skeleton className="h-3.5 w-3/5" />
                <Skeleton className="h-3 w-2/5" />
                <Skeleton className="h-3 w-4/5" />
              </span>
            </div>
          ))}
        </div>
      ) : null}
      {!isDiscover && results?.length ? (
        <div className="-mx-2 flex max-h-[280px] flex-col gap-0.5 overflow-y-auto">
          {results.map((r, i) => (
            <BookLookupOption
              item={r}
              key={`${r.source}-${r.title}-${i}`}
              onSelect={(selected) => pick(selected)}
            />
          ))}
        </div>
      ) : null}
    </div>
  );

  if (!isDiscover) {
    return searchCard;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-hov p-4">
        <div className="flex flex-col gap-0.5">
          <span className="font-semibold text-ink text-sm">Escanear</span>
          <span className="text-mute text-xs leading-relaxed">
            Aponte para a capa, lombada ou código de barras — ou envie uma foto.
          </span>
        </div>
        <BookPhotoSearch
          {...photoSearchProps}
          triggerVariant="primary"
          wideTrigger
        />
      </div>

      <div className="flex items-center gap-3 text-mute text-xs">
        <span className="h-px flex-1 bg-line" />
        <span>ou</span>
        <span className="h-px flex-1 bg-line" />
      </div>

      {searchCard}

      <BookConfirmModal
        data={confirmData}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (focusSearchRef.current) {
            focusSearchRef.current = false;
            searchInputRef.current?.focus({ preventScroll: true });
          }
        }}
        onDismiss={() => {
          searchId.current += 1;
          setLoading(false);
          focusSearchRef.current = true;
          setConfirmData(null);
        }}
        onManual={() => {
          searchId.current += 1;
          setLoading(false);
          focusSearchRef.current = false;
          setConfirmData(null);
          onManual?.();
        }}
        onRetry={() => {
          searchId.current += 1;
          setLoading(false);
          focusSearchRef.current = true;
          setConfirmData(null);
        }}
        onSearchAgain={(nextQuery) => {
          void run(nextQuery);
        }}
        onSelect={(selected) => {
          searchId.current += 1;
          setLoading(false);
          focusSearchRef.current = false;
          pick(selected);
        }}
        retryLabel="Voltar"
        searching={loading}
      />
    </div>
  );
}

function EditModal({
  book,
  step,
  onStepChange,
}: {
  book: Book | null;
  step: "discover" | "form";
  onStepChange: (step: "discover" | "form") => void;
}) {
  const app = useApp();
  const books = useBooks();
  const { create, update } = useBookActions();
  const del = useDelete();
  const nextOrder = useMemo(
    () => Math.max(0, ...books.map((b) => b.orderNo || 0)) + 1,
    [books]
  );
  const form = useForm<BookFormValues, unknown, BookFormOutput>({
    resolver: zodResolver(bookFormSchema),
    defaultValues: toFormValues(book, nextOrder),
  });
  const { register, formState, setValue } = form;
  const requestClose = useModalClose();
  const submitOnce = useSingleFlight();
  useModalDraft(formState.isDirty);
  const [prefillMsg, setPrefillMsg] = useState("");
  const prevStepRef = useRef(step);
  useEffect(() => {
    const prev = prevStepRef.current;
    prevStepRef.current = step;
    if (!book && prev === "discover" && step === "form") {
      const id = requestAnimationFrame(() => form.setFocus("title"));
      return () => cancelAnimationFrame(id);
    }
  }, [book, form, step]);

  const [title, author, coverUrl, reading, situation] = useWatch({
    control: form.control,
    name: ["title", "author", "coverUrl", "reading", "situation"],
  });
  const lists = useMemo(
    () => ({
      genres: suggestions(
        books.map((b) => b.genre),
        GENRES
      ),
      nationalities: suggestions(books.map((b) => b.nationality)),
      ethnicities: suggestions(books.map((b) => b.authorEthnicity)),
    }),
    [books]
  );
  const formRef = useRef<HTMLFormElement>(null);
  const modalTitle = book ? "Editar ficha" : "Registrar livro";
  const err = (k: keyof BookFormValues) => formState.errors[k]?.message;

  const onSubmit = form.handleSubmit((values) =>
    submitOnce(async () => {
      // Na falha o toast de erro já apareceu; o modal fica aberto com o que foi digitado.
      if (book) {
        if (!(await update(book.id, values))) {
          return;
        }
        toast("Alterações salvas");
      } else {
        try {
          await create(values);
        } catch {
          return;
        }
        toast("Livro registrado no acervo");
      }
      app.closeModal();
    })
  );

  if (!book && step === "discover") {
    return (
      <div className="flex flex-col gap-5 p-6 max-[640px]:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="m-0 font-bold font-title text-2xl leading-tight">
              {modalTitle}
            </h2>
            <p className="m-0 text-mute text-sm leading-relaxed">
              Escaneie o livro ou busque pelo título para preencher os dados
              automaticamente.
            </p>
          </div>
          <ModalClose />
        </div>

        <OnlineSearch
          form={form}
          mode="discover"
          onManual={() => {
            setPrefillMsg("");
            onStepChange("form");
          }}
          onPicked={(msg) => {
            setPrefillMsg(msg);
            onStepChange("form");
          }}
        />
      </div>
    );
  }

  return (
    <form
      className="flex flex-wrap"
      noValidate
      onSubmit={onSubmit}
      ref={formRef}
    >
      <div
        className={cn(
          "hidden flex-[1_1_100%] items-center justify-between gap-3 px-5 pt-5 pb-4",
          "max-[640px]:flex"
        )}
      >
        <h2 className="m-0 font-bold font-title text-xl">{modalTitle}</h2>
        <ModalClose />
      </div>
      <CoverPanel
        author={author || "Autor"}
        coverUrl={coverUrl || null}
        edit
        hint={
          book && book.acquiredOn
            ? "No acervo desde " + fmtDate(book.acquiredOn) + "."
            : "Sem imagem, a capa é gerada a partir do título e do autor."
        }
        title={title || "Título do livro"}
      />
      <div
        className={cn(
          "flex min-w-0 flex-[1_1_420px] flex-col gap-5 px-[26px] py-6",
          "max-[640px]:px-[18px] max-[640px]:py-5"
        )}
      >
        <div
          className={cn(
            "flex items-center justify-between gap-3",
            "max-[640px]:hidden"
          )}
        >
          <h2 className="m-0 font-bold font-title text-xl">{modalTitle}</h2>
          <ModalClose />
        </div>

        {book ? (
          <OnlineSearch form={form} />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-hov px-4 py-3">
            <span className="text-mute text-xs">
              {prefillMsg || "Preenchimento manual da ficha."}
            </span>
            <Button
              onClick={() => onStepChange("discover")}
              size="xs"
              variant="neutral"
            >
              <ArrowLeftIcon aria-hidden="true" className="size-3.5 shrink-0" />
              Buscar ou escanear outro
            </Button>
          </div>
        )}

        <div
          className={cn("grid grid-cols-3 gap-4", "max-[640px]:grid-cols-2")}
        >
          <Field
            className="col-span-full"
            error={err("title")}
            label="Título *"
          >
            <input
              {...register("title")}
              aria-invalid={!!err("title")}
              className={cn(fieldInput, "h-11 font-semibold text-base")}
            />
          </Field>
          <Field
            className="col-span-2"
            error={err("author")}
            label="Autor(a) (opcional)"
          >
            <input {...register("author")} className={fieldInput} />
          </Field>
          <Field label="Gênero do autor(a)">
            <Controller
              control={form.control}
              name="authorGender"
              render={({ field }) => (
                <Select
                  items={AUTHOR_GENDERS}
                  onValueChange={(v) => field.onChange(v ?? "")}
                  value={field.value || null}
                >
                  <SelectTrigger name={field.name} ref={field.ref} />
                  <SelectContent container={formRef}>
                    {AUTHOR_GENDERS.map((o) => (
                      <SelectItem key={o.label} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
          <Field error={err("publisher")} label="Editora">
            <input {...register("publisher")} className={fieldInput} />
          </Field>
          <Field error={err("nationality")} label="Nacionalidade do autor">
            <Controller
              control={form.control}
              name="nationality"
              render={({ field }) => (
                <Autocomplete
                  filter={(o: CreatableOption, query) =>
                    o.create || norm(o.label).includes(norm(query))
                  }
                  items={withCreate(lists.nationalities, field.value)}
                  itemToStringValue={(o: CreatableOption) => o.value}
                  onValueChange={field.onChange}
                  openOnInputClick
                  value={field.value}
                >
                  <AutocompleteInput
                    aria-invalid={!!err("nationality")}
                    className="h-10 has-aria-invalid:border-acc"
                    name={field.name}
                    onBlur={field.onBlur}
                    placeholder="ex.: brasileira"
                    ref={field.ref}
                  />
                  <AutocompleteContent
                    className="w-max min-w-(--anchor-width)"
                    container={formRef}
                  >
                    <AutocompleteEmpty>
                      Digite para adicionar uma nacionalidade.
                    </AutocompleteEmpty>
                    <AutocompleteList>
                      {(o: CreatableOption) => (
                        <AutocompleteItem
                          className={cn(
                            o.create && "border-soft border-t first:border-t-0"
                          )}
                          key={o.create ? "+" + o.value : o.value}
                          value={o}
                        >
                          {o.label}
                        </AutocompleteItem>
                      )}
                    </AutocompleteList>
                  </AutocompleteContent>
                </Autocomplete>
              )}
            />
          </Field>
          <Field error={err("authorEthnicity")} label="Cor/etnia do autor(a)">
            <input
              {...register("authorEthnicity")}
              className={fieldInput}
              list="etnias"
              placeholder="ex.: parda"
            />
          </Field>
          <Field error={err("genre")} label="Gênero da obra">
            <Controller
              control={form.control}
              name="genre"
              render={({ field }) => (
                <Autocomplete
                  filter={(g: string, query) => norm(g).includes(norm(query))}
                  items={lists.genres}
                  onValueChange={field.onChange}
                  openOnInputClick
                  value={field.value}
                >
                  <AutocompleteInput
                    aria-invalid={!!err("genre")}
                    className="h-10 has-aria-invalid:border-acc"
                    name={field.name}
                    onBlur={field.onBlur}
                    placeholder="ex.: Romance"
                    ref={field.ref}
                  />
                  {/* Mais larga que o campo quando preciso: a meia coluna do mobile quebrava os gêneros longos. */}
                  <AutocompleteContent
                    className="w-max min-w-(--anchor-width)"
                    container={formRef}
                  >
                    <AutocompleteEmpty>
                      Nenhuma sugestão. O gênero fica como digitado.
                    </AutocompleteEmpty>
                    <AutocompleteList>
                      {(g: string) => (
                        <AutocompleteItem key={g} value={g}>
                          {g}
                        </AutocompleteItem>
                      )}
                    </AutocompleteList>
                  </AutocompleteContent>
                </Autocomplete>
              )}
            />
          </Field>
          <Field error={err("yearPublished")} label="Ano de lançamento">
            <input
              {...register("yearPublished")}
              className={fieldInput}
              placeholder="ex.: 1949"
              type="number"
            />
          </Field>
          <Field error={err("pages")} label="Páginas">
            <input
              {...register("pages")}
              className={fieldInput}
              placeholder="ex.: 416"
              type="number"
            />
          </Field>
          <Field error={err("acquiredOn")} label="Data de aquisição">
            <input
              {...register("acquiredOn")}
              className={fieldInput}
              type="date"
            />
          </Field>
          <Field error={err("yearRead")} label="Ano em que foi lido">
            <input
              {...register("yearRead")}
              className={fieldInput}
              placeholder={"ex.: " + app.year}
              type="number"
            />
          </Field>
          <Field error={err("orderNo")} label="Nº de ordem">
            <input
              {...register("orderNo")}
              className={fieldInput}
              type="number"
            />
          </Field>
          <Field
            className="col-span-full"
            error={err("coverUrl")}
            label="Capa (link da imagem)"
          >
            <input
              {...register("coverUrl")}
              className={fieldInput}
              placeholder="https://… (preenchido pela busca online)"
            />
          </Field>
          <StateRadios
            label="Leitura"
            onPick={(k) => {
              setValue("reading", k, { shouldDirty: true });
              const current = form.getValues("yearRead");
              const next = readingYearFor(current, k, String(app.year));
              if (next !== current) {
                setValue("yearRead", next ?? "", { shouldDirty: true });
              }
            }}
            options={READINGS}
            value={reading}
          />
          <StateRadios
            label="Situação"
            onPick={(k) => setValue("situation", k, { shouldDirty: true })}
            options={SITUATIONS}
            value={situation}
          />
          {situation === "emprestado" ? (
            <label className="col-span-full flex animate-[acv-fade_300ms_both] flex-col gap-2 font-semibold text-lentfg text-xs">
              Emprestado para quem?
              <input
                {...register("borrower")}
                className={cn(fieldInput, "bg-lentbg")}
                placeholder="Nome da pessoa"
              />
            </label>
          ) : null}
          <Field
            className="col-span-full"
            error={err("notes")}
            label="Anotações pessoais"
          >
            <textarea
              {...register("notes")}
              className="resize-y rounded-lg border border-line2 bg-card p-3 text-ink text-sm leading-[1.5] outline-none placeholder:text-[light-dark(#757575,#a9a9a9)] focus:border-ink"
              placeholder="Resenha, citações favoritas, dedicatória, estado de conservação…"
              rows={4}
            />
          </Field>
        </div>
        <datalist id="etnias">
          {lists.ethnicities.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <div className="flex flex-wrap items-center justify-between gap-3 border-soft border-t pt-4 max-[640px]:sticky max-[640px]:bottom-0 max-[640px]:z-10 max-[640px]:bg-card max-[640px]:py-3 max-[640px]:shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
          <div>
            {book ? <DeleteButton onConfirm={() => del(book)} /> : null}
          </div>
          <div className="flex gap-2">
            <button
              className="h-10 rounded-lg border border-line2 bg-card px-4 font-semibold text-ink text-sm hover:border-ink"
              onClick={requestClose}
              type="button"
            >
              Cancelar
            </button>
            <button
              aria-disabled={!title?.trim() || formState.isSubmitting}
              className="h-10 rounded-lg border-0 bg-acc px-5 font-semibold text-onacc text-sm hover:bg-acc2 active:scale-[.97]"
              disabled={!title?.trim() || formState.isSubmitting}
              type="submit"
            >
              Salvar
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

// --- Emprestado para quem? ----------------------------------------------------

function LendDialog() {
  const app = useApp();
  const book = app.lendFor;
  const [name, setName] = useState(book?.borrower ?? "");
  return (
    <Modal
      className="max-w-[440px]"
      initialFocus="input"
      onOpenChange={(o) => !o && app.closeLend()}
      open={!!book}
      title="Emprestado para quem?"
      veilClassName="z-40 py-20"
    >
      {book ? (
        <form
          className="flex flex-col gap-4 p-6"
          onSubmit={(e) => {
            e.preventDefault();
            app.confirmLend(book, name);
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <h2 className="m-0 font-bold font-title text-xl">
                Emprestado para quem?
              </h2>
              <span className="truncate text-mute text-sm">{book.title}</span>
            </div>
            <ModalClose />
          </div>
          <label className="flex flex-col gap-2 font-semibold text-lentfg text-xs">
            Nome da pessoa
            <input
              className={cn(fieldInput, "bg-lentbg")}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nome da pessoa"
              value={name}
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              className="h-10 rounded-lg border border-line2 bg-card px-4 font-semibold text-ink text-sm hover:border-ink"
              onClick={app.closeLend}
              type="button"
            >
              Cancelar
            </button>
            <button
              className="h-10 rounded-lg border-0 bg-acc px-5 font-semibold text-onacc text-sm hover:bg-acc2"
              type="submit"
            >
              Marcar como emprestado
            </button>
          </div>
        </form>
      ) : null}
    </Modal>
  );
}

// --- Host --------------------------------------------------------------------

export function BookModals() {
  const app = useApp();
  const books = useBooks();
  const m = app.modal;
  const book = m && m.id ? (books.find((b) => b.id === m.id) ?? null) : null;
  const open = !!m && (m.kind === "edit" ? !m.id || !!book : !!book);
  const modalKey = m ? m.kind + (m.id ?? "new") : "none";
  const [stepState, setStepState] = useState<{
    key: string;
    step: "discover" | "form";
  }>({ key: modalKey, step: "discover" });
  const registerStep = stepState.key === modalKey ? stepState.step : "discover";
  const modalWidth =
    m?.kind === "edit"
      ? book || registerStep === "form"
        ? "max-w-[920px]"
        : "max-w-lg"
      : "max-w-[860px]";

  return (
    <>
      <Modal
        className={modalWidth}
        guardChanges={m?.kind === "edit" && (!!book || registerStep === "form")}
        // Ficha → edição troca de véu, como no standalone (a rolagem volta ao topo).
        key={"book-modal-" + modalKey}
        onOpenChange={(o) => !o && app.closeModal()}
        open={open}
        title={
          m?.kind === "view"
            ? (book?.title ?? "Ficha")
            : book
              ? "Editar ficha"
              : "Registrar livro"
        }
      >
        {m?.kind === "view" && book ? (
          <ViewModal book={book} key={"v" + book.id} />
        ) : null}
        {m?.kind === "edit" ? (
          <EditModal
            book={book}
            key={"e" + (m.id ?? "new")}
            onStepChange={(step) => setStepState({ key: modalKey, step })}
            step={book ? "form" : registerStep}
          />
        ) : null}
      </Modal>
      <LendDialog key={"lend-" + (app.lendFor?.id ?? "none")} />
    </>
  );
}
