"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Check,
  Copy,
  History,
  KeyRound,
  Plus,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { FieldLabel } from "@/components/ui/text-field";
import {
  ActionTooltip,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { api } from "@/lib/client/api";
import { copyText } from "@/lib/client/clipboard";
import type { AgentKeySummary } from "@/lib/services/agent-keys";
import type { AgentExpiry, AgentPermission } from "@/lib/validation/agent";

import { toast } from "./toast";

const KEYS_QUERY = ["agent-keys"] as const;

const dateTimeFormat = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});

const dateOnlyFormat = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "medium",
});

const PERMISSION_OPTIONS: readonly {
  label: string;
  value: AgentPermission;
}[] = [
  { value: "acervo:write", label: "Leitura e escrita" },
  { value: "acervo:read", label: "Somente leitura" },
];

const EXPIRY_OPTIONS: readonly { label: string; value: AgentExpiry }[] = [
  { value: "30d", label: "30 dias" },
  { value: "90d", label: "90 dias" },
  { value: "1y", label: "1 ano" },
  { value: "never", label: "Sem expiração" },
];

const PERMISSION_LABELS: Record<AgentPermission, string> = {
  "acervo:read": "Somente leitura",
  "acervo:write": "Leitura e escrita",
};

interface AgentKeysResponse {
  emailVerified: boolean;
  keys: AgentKeySummary[];
  maxActiveKeys: number;
}

interface CreatedKeyResponse {
  key: string;
  record: AgentKeySummary;
}

function formatDateTime(iso: string) {
  return dateTimeFormat.format(new Date(iso));
}

function formatDate(iso: string) {
  return dateOnlyFormat.format(new Date(iso));
}

export function AgentsSection() {
  const queryClient = useQueryClient();
  const runOnce = useSingleFlight();
  const nameId = useId();
  const permissionId = useId();
  const expiryId = useId();

  const [origin, setOrigin] = useState("");
  const [name, setName] = useState("");
  const [permission, setPermission] = useState<AgentPermission>("acervo:write");
  const [expiry, setExpiry] = useState<AgentExpiry>("90d");
  const [formError, setFormError] = useState("");
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<AgentKeySummary | null>(
    null
  );
  const [revealedKey, setRevealedKey] = useState<CreatedKeyResponse | null>(
    null
  );
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedInline, setCopiedInline] = useState(false);
  const [inlineTooltipHover, setInlineTooltipHover] = useState(false);
  const inlineTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
    return () => {
      if (inlineTimerRef.current) {
        clearTimeout(inlineTimerRef.current);
      }
    };
  }, []);

  const keysQuery = useQuery({
    queryKey: KEYS_QUERY,
    queryFn: () => api.get<AgentKeysResponse>("/api/agents/keys"),
  });

  const openApiUrl = origin
    ? `${origin}/api/v1/openapi.json`
    : "/api/v1/openapi.json";
  const agentPrompt = `Cria um conector para minha Bodega Literária usando a documentação OpenAPI em ${openApiUrl}`;

  const keys = keysQuery.data?.keys ?? [];
  const emailVerified = keysQuery.data?.emailVerified ?? false;
  const maxActiveKeys = keysQuery.data?.maxActiveKeys ?? 5;
  const activeCount = keys.filter((k) => k.status === "ativa").length;
  const canCreate = emailVerified && activeCount < maxActiveKeys;

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError("Informe o nome do agente (ex.: Meu agente).");
      return;
    }
    setFormError("");
    await runOnce(async () => {
      setCreating(true);
      try {
        const created = await api.post<CreatedKeyResponse>("/api/agents/keys", {
          name: trimmed,
          permission,
          expiry,
        });
        setRevealedKey(created);
        setCopiedKey(false);
        setName("");
        await queryClient.invalidateQueries({ queryKey: KEYS_QUERY });
        toast("Chave de agente criada");
      } catch (cause) {
        setFormError(
          cause instanceof Error
            ? cause.message
            : "Não foi possível criar a Chave de agente."
        );
      } finally {
        setCreating(false);
      }
    });
  }

  async function handleRevoke(keyId: string) {
    setRevokingId(keyId);
    try {
      await api.del(`/api/agents/keys/${keyId}`);
      if (revealedKey?.record.id === keyId) {
        setRevealedKey(null);
      }
      await queryClient.invalidateQueries({ queryKey: KEYS_QUERY });
      toast("Chave de agente revogada");
    } catch (cause) {
      toast(
        cause instanceof Error ? cause.message : "Não foi possível revogar.",
        { type: "error" }
      );
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Bloco 1: Conectar Agente */}
      <section className="flex flex-col gap-3.5 rounded-xl border border-line bg-bg p-4">
        <div className="flex flex-col gap-2.5">
          <h3 className="font-semibold text-base text-ink">Conectar Agente</h3>
          <ol className="flex flex-col gap-2 text-ink text-sm leading-5">
            <li className="flex items-start gap-2.5">
              <span
                aria-hidden="true"
                className="flex size-5 shrink-0 items-center justify-center rounded-full bg-soft font-semibold text-acc text-xs leading-none"
              >
                1
              </span>
              <span>
                <strong className="font-semibold text-ink">Passo 1:</strong>{" "}
                Cole as{" "}
                <Tooltip
                  onOpenChange={(next) => {
                    if (!copiedInline) {
                      setInlineTooltipHover(next);
                    }
                  }}
                  open={copiedInline || inlineTooltipHover}
                >
                  <TooltipTrigger asChild>
                    <button
                      className="cursor-pointer font-semibold text-acc underline decoration-acc/60 underline-offset-2 transition-colors hover:decoration-acc focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-acc"
                      onClick={async () => {
                        if (await copyText(agentPrompt)) {
                          setCopiedInline(true);
                          if (inlineTimerRef.current) {
                            clearTimeout(inlineTimerRef.current);
                          }
                          inlineTimerRef.current = setTimeout(() => {
                            setCopiedInline(false);
                            setInlineTooltipHover(false);
                          }, 2000);
                        }
                      }}
                      type="button"
                    >
                      instruções
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="top">
                    {copiedInline
                      ? "Instruções copiadas!"
                      : "Copiar instruções"}
                  </TooltipContent>
                </Tooltip>{" "}
                abaixo, no seu agente.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span
                aria-hidden="true"
                className="flex size-5 shrink-0 items-center justify-center rounded-full bg-soft font-semibold text-acc text-xs leading-none"
              >
                2
              </span>
              <span>
                <strong className="font-semibold text-ink">Passo 2:</strong>{" "}
                Gere as{" "}
                <ActionTooltip label="Ir para o campo Nome do agente">
                  <button
                    className="cursor-pointer font-semibold text-acc underline decoration-acc/60 underline-offset-2 transition-colors hover:decoration-acc focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-acc"
                    onClick={() => {
                      const input = nameInputRef.current;
                      if (!input) {
                        return;
                      }
                      input.scrollIntoView({
                        behavior: "smooth",
                        block: "center",
                      });
                      input.focus({ preventScroll: true });
                    }}
                    type="button"
                  >
                    credenciais
                  </button>
                </ActionTooltip>{" "}
                no campo abaixo.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span
                aria-hidden="true"
                className="flex size-5 shrink-0 items-center justify-center rounded-full bg-soft font-semibold text-acc text-xs leading-none"
              >
                3
              </span>
              <span>
                <strong className="font-semibold text-ink">Passo 3:</strong>{" "}
                Quando ele pedir as credenciais, informe a chave apenas no campo
                seguro do agente.
              </span>
            </li>
          </ol>
        </div>
        <div className="rounded-lg border border-line bg-card p-3 font-mono text-ink text-xs leading-relaxed">
          {agentPrompt}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={async () => {
              if (await copyText(agentPrompt)) {
                setCopiedPrompt(true);
                toast("Instruções copiadas");
                setTimeout(() => setCopiedPrompt(false), 2000);
              }
            }}
            size="sm"
            type="button"
            variant="neutral"
          >
            {copiedPrompt ? (
              <Check aria-hidden="true" className="size-4" />
            ) : (
              <Copy aria-hidden="true" className="size-4" />
            )}
            {copiedPrompt ? "Copiado" : "Copiar instruções"}
          </Button>
        </div>
      </section>

      {/* Bloco 2: Criar Chave de agente */}
      <section className="flex flex-col gap-3 border-line border-t pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-semibold text-base">Gerar Chave</h3>
          <span className="text-mute text-xs">
            {activeCount} de {maxActiveKeys} chaves ativas
          </span>
        </div>

        {keysQuery.isPending ? (
          <Skeleton className="h-28 w-full rounded-xl" />
        ) : emailVerified ? (
          <form className="flex flex-col gap-3" onSubmit={handleCreate}>
            <div className="grid gap-3 sm:grid-cols-3">
              <FieldLabel htmlFor={nameId} label="Nome do agente">
                <Input
                  aria-invalid={Boolean(formError)}
                  id={nameId}
                  maxLength={60}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (formError) {
                      setFormError("");
                    }
                  }}
                  placeholder="Ex.: Meu agente"
                  ref={nameInputRef}
                  type="text"
                  value={name}
                />
              </FieldLabel>

              <FieldLabel htmlFor={permissionId} label="Permissão">
                <Select
                  items={PERMISSION_OPTIONS}
                  onValueChange={(next) => {
                    if (next) {
                      setPermission(next);
                    }
                  }}
                  value={permission}
                >
                  <SelectTrigger aria-label="Permissão" id={permissionId} />
                  <SelectContent>
                    {PERMISSION_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FieldLabel>

              <FieldLabel htmlFor={expiryId} label="Validade">
                <Select
                  items={EXPIRY_OPTIONS}
                  onValueChange={(next) => {
                    if (next) {
                      setExpiry(next);
                    }
                  }}
                  value={expiry}
                >
                  <SelectTrigger aria-label="Validade" id={expiryId} />
                  <SelectContent>
                    {EXPIRY_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FieldLabel>
            </div>

            {expiry === "never" ? (
              <p className="text-mute text-xs leading-normal">
                Chaves sem expiração permanecem ativas até você revogá-las aqui.
                Informe a chave apenas no cofre seguro do agente, nunca em
                mensagens públicas.
              </p>
            ) : null}

            {formError ? (
              <p className="text-acc text-sm" role="alert">
                {formError}
              </p>
            ) : null}

            <div className="flex items-center gap-3">
              <Button
                disabled={!canCreate || creating}
                size="sm"
                type="submit"
                variant="primary"
              >
                <Plus aria-hidden="true" className="size-4" />
                {creating ? "Criando…" : "Criar Chave de Acesso"}
              </Button>
              {activeCount >= maxActiveKeys ? (
                <span className="text-mute text-xs">
                  Revogue uma chave ativa para criar outra.
                </span>
              ) : null}
            </div>
          </form>
        ) : (
          <div className="flex items-start gap-2.5 rounded-xl border border-line bg-soft p-3.5 text-sm">
            <ShieldAlert
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-acc"
            />
            <p className="text-ink leading-normal">
              Confirme seu endereço de e-mail antes de criar uma Chave de
              agente. Essa proteção impede que terceiros conectem agentes sem
              posse confirmada da conta.
            </p>
          </div>
        )}
      </section>

      {/* Bloco 3: Lista de Agentes conectados */}
      <section className="flex flex-col gap-3 border-line border-t pt-5">
        <h3 className="font-semibold text-base">Agentes conectados</h3>
        {keysQuery.isPending ? (
          <Skeleton className="h-20 w-full rounded-xl" />
        ) : keys.length === 0 ? (
          <p className="text-mute text-sm">
            Nenhum agente conectado ainda. Crie uma Chave de agente acima para
            começar.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {keys.map((item) => (
              <li
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-bg px-4 py-3"
                key={item.id}
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <KeyRound
                      aria-hidden="true"
                      className="size-4 shrink-0 text-mute"
                    />
                    <strong className="text-sm">{item.name}</strong>
                    <span className="rounded-full bg-soft px-2 py-0.5 font-medium text-ink text-xs">
                      {PERMISSION_LABELS[item.permission]}
                    </span>
                    <span
                      className={
                        item.status === "ativa"
                          ? "rounded-full bg-soft px-2 py-0.5 font-medium text-ink text-xs"
                          : "rounded-full bg-soft px-2 py-0.5 text-mute text-xs"
                      }
                    >
                      {item.status === "ativa"
                        ? "Ativa"
                        : item.status === "expirada"
                          ? "Expirada"
                          : "Revogada"}
                    </span>
                  </div>
                  <p className="text-mute text-xs">
                    <code>{item.keyPrefix}…</code> ·{" "}
                    {item.expiresAt
                      ? `Validade: ${formatDate(item.expiresAt)}`
                      : "Sem expiração"}{" "}
                    ·{" "}
                    {item.lastUsedAt
                      ? `Último uso: ${formatDateTime(item.lastUsedAt)}`
                      : "Nunca usada"}
                  </p>
                </div>
                {item.status === "ativa" ? (
                  <ActionTooltip label="Excluir">
                    <button
                      aria-label={`Excluir chave de ${item.name}`}
                      className="flex size-7 shrink-0 items-center justify-center rounded-md border border-line2 bg-card text-acc transition-colors hover:border-acc disabled:cursor-not-allowed disabled:opacity-60 max-[640px]:size-9"
                      disabled={revokingId === item.id}
                      onClick={() => setConfirmRevoke(item)}
                      type="button"
                    >
                      <Trash2 aria-hidden="true" className="size-3.5" />
                    </button>
                  </ActionTooltip>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Bloco 4: Link para o histórico dedicado */}
      <section className="flex flex-wrap items-center justify-between gap-3 border-line border-t pt-5">
        <div className="flex flex-col gap-1">
          <h3 className="flex items-center gap-2 font-semibold text-base">
            <History aria-hidden="true" className="size-4 text-mute" />
            Histórico de alterações
          </h3>
          <p className="text-mute text-sm">
            Veja e filtre todas as mudanças feitas no seu acervo por agentes
            conectados.
          </p>
        </div>
        <Button asChild size="sm" variant="neutral">
          <Link href="/agentes/historico">
            Abrir histórico
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </Button>
      </section>

      <ConfirmDialog
        confirmLabel={
          confirmRevoke && revokingId === confirmRevoke.id
            ? "Revogando…"
            : "Revogar chave"
        }
        description={
          <>
            O agente <strong className="text-ink">{confirmRevoke?.name}</strong>{" "}
            perderá acesso imediatamente ao seu acervo. O histórico de
            alterações anteriores continua preservado.
          </>
        }
        onConfirm={() => {
          if (confirmRevoke) {
            const target = confirmRevoke;
            setConfirmRevoke(null);
            handleRevoke(target.id);
          }
        }}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmRevoke(null);
          }
        }}
        open={confirmRevoke !== null}
        title="Revogar Chave de agente?"
      />

      {/* Modal de exibição única da Chave de agente recém-criada */}
      <Modal
        className="max-w-lg"
        description="Copie a Chave de agente agora. Ela é exibida uma única vez."
        onOpenChange={() => {
          // Fecha apenas quando a pessoa confirma explicitamente em "Já guardei".
        }}
        open={revealedKey !== null}
        title={
          revealedKey
            ? `Chave criada para ${revealedKey.record.name}`
            : "Chave de agente criada"
        }
      >
        {revealedKey ? (
          <div className="flex flex-col gap-4 p-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex flex-col gap-1">
                <h2 className="font-bold font-title text-xl">
                  Chave criada para {revealedKey.record.name}
                </h2>
                <p className="text-mute text-sm leading-normal">
                  Copie agora e informe apenas no campo seguro do agente. Depois
                  de fechar, esta chave não poderá ser vista novamente.
                </p>
              </div>
              <span className="rounded-full bg-soft px-2.5 py-1 font-medium text-acc text-xs">
                Exibida uma única vez
              </span>
            </div>

            <div className="break-all rounded-lg border border-line bg-bg p-3.5 font-mono text-ink text-xs leading-relaxed">
              {revealedKey.key}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <Button
                onClick={async () => {
                  if (await copyText(revealedKey.key)) {
                    setCopiedKey(true);
                    toast("Chave de agente copiada");
                  }
                }}
                size="sm"
                type="button"
                variant="primary"
              >
                {copiedKey ? (
                  <Check aria-hidden="true" className="size-4" />
                ) : (
                  <Copy aria-hidden="true" className="size-4" />
                )}
                {copiedKey ? "Copiada" : "Copiar chave"}
              </Button>
              <Button
                onClick={() => setRevealedKey(null)}
                size="sm"
                type="button"
                variant="neutral"
              >
                Já guardei
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
