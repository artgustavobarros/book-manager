import * as z from "zod";
import { BOOK_READINGS, BOOK_SITUATIONS } from "@/lib/domain/types";

export const AGENT_PERMISSIONS = ["acervo:read", "acervo:write"] as const;
export type AgentPermission = (typeof AGENT_PERMISSIONS)[number];

export const AGENT_EXPIRIES = ["30d", "90d", "1y", "never"] as const;
export type AgentExpiry = (typeof AGENT_EXPIRIES)[number];

export const AGENT_AUDIT_ACTIONS = [
  "livro.criado",
  "livro.atualizado",
  "leitura.atualizada",
  "emprestimo.registrado",
  "devolucao.registrada",
  "doado.registrado",
  "lixeira.enviado",
  "lixeira.restaurado",
  "meta.atualizada",
] as const;
export type AgentAuditAction = (typeof AGENT_AUDIT_ACTIONS)[number];

export const createAgentKeySchema = z.object({
  name: z
    .string({ error: "Informe o nome do agente." })
    .trim()
    .min(1, "Informe o nome do agente.")
    .max(60, "Máximo de 60 caracteres."),
  permission: z.enum(AGENT_PERMISSIONS, {
    error: "Escolha uma Permissão válida.",
  }),
  expiry: z.enum(AGENT_EXPIRIES, {
    error: "Escolha uma validade válida.",
  }),
});

export const agentLoanSchema = z.object({
  borrower: z
    .string({ error: "Informe quem pegou o livro emprestado." })
    .trim()
    .min(1, "Informe quem pegou o livro emprestado.")
    .max(100, "Máximo de 100 caracteres."),
});

export const agentAuditQuerySchema = z.object({
  action: z.enum(AGENT_AUDIT_ACTIONS).optional(),
  agentName: z.string().trim().min(1).max(60).optional(),
  days: z.coerce.number().int().min(1).max(3650).optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

export const agentBookQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  reading: z.enum(BOOK_READINGS).optional(),
  situation: z.enum(BOOK_SITUATIONS).optional(),
  favorite: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  yearRead: z.coerce.number().int().min(1900).max(2100).optional(),
  borrower: z.string().trim().max(100).optional(),
  trash: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).default(0),
});
