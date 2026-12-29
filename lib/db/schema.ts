import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { account, user } from "./auth-schema";

export * from "./auth-schema";

export const bookReading = pgEnum("book_reading", [
  "nao-lido",
  "lendo",
  "lido",
  "abandonado",
]);

export const bookSituation = pgEnum("book_situation", [
  "em-casa",
  "emprestado",
  "doado",
]);

export const authorGender = pgEnum("author_gender", [
  "Homem",
  "Mulher",
  "Não definido",
]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const books = pgTable(
  "books",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    orderNo: integer("order_no"),
    title: text("title").notNull(),
    author: text("author"),
    authorGender: authorGender("author_gender"),
    authorEthnicity: text("author_ethnicity"),
    nationality: text("nationality"),
    publisher: text("publisher"),
    genre: text("genre"),
    yearPublished: integer("year_published"),
    pages: integer("pages"),
    acquiredOn: date("acquired_on", { mode: "string" }),
    reading: bookReading("reading").notNull().default("nao-lido"),
    situation: bookSituation("situation").notNull().default("em-casa"),
    borrower: text("borrower"),
    /** Início do empréstimo atual; só o servidor grava (ver `lib/services/books.ts`). */
    lentAt: timestamp("lent_at", { withTimezone: true }),
    yearRead: integer("year_read"),
    notes: text("notes"),
    coverUrl: text("cover_url"),
    favorite: boolean("favorite").notNull().default(false),
    coverCheckedAt: timestamp("cover_checked_at", { withTimezone: true }),
    /** Quando preenchido, o livro está na Lixeira (apagado em definitivo após 90 dias). */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("books_user_idx").on(t.userId),
    index("books_user_order_idx").on(t.userId, t.orderNo),
    index("books_user_deleted_idx").on(t.userId, t.deletedAt),
    check("books_pages_positive", sql`${t.pages} is null or ${t.pages} > 0`),
  ]
);

export const readingGoals = pgTable(
  "reading_goals",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    target: integer("target").notNull(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.year] }),
    check("reading_goals_target_positive", sql`${t.target} > 0`),
  ]
);

export const userSettings = pgTable("user_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  sheetUrl: text("sheet_url"),
  /** Endereço da estante pública (`/estante/{slug}`): gerado na 1ª publicação e nunca mais muda. */
  publicSlug: text("public_slug").unique("user_settings_public_slug_unique"),
  /** A estante só é pública enquanto o dono mantém isto ligado. */
  publicEnabled: boolean("public_enabled").notNull().default(false),
  ...timestamps,
});

export const sheetExportStatus = pgEnum("sheet_export_status", [
  "pending",
  "enabled",
  "reconnect",
  "disabled",
]);

export const sheetExportRunStatus = pgEnum("sheet_export_run_status", [
  "processing",
  "succeeded",
  "failed",
]);

export const sheetExportConnections = pgTable("sheet_export_connections", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  accountId: text("account_id").references(() => account.id, {
    onDelete: "set null",
  }),
  spreadsheetId: text("spreadsheet_id"),
  status: sheetExportStatus("status").notNull().default("pending"),
  lastSucceededAt: timestamp("last_succeeded_at", { withTimezone: true }),
  lastFailedAt: timestamp("last_failed_at", { withTimezone: true }),
  lastError: text("last_error"),
  ...timestamps,
});

export const sheetExportRuns = pgTable(
  "sheet_export_runs",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    weekKey: text("week_key").notNull(),
    status: sheetExportRunStatus("status").notNull(),
    attempts: integer("attempts").notNull().default(0),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    error: text("error"),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.weekKey] }),
    index("sheet_export_runs_status_idx").on(t.status, t.leaseUntil),
  ]
);

export const agentPermission = pgEnum("agent_permission", [
  "acervo:read",
  "acervo:write",
]);

export const agentKeys = pgTable(
  "agent_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Prefixo não sensível exibido na interface para identificar a chave. */
    keyPrefix: text("key_prefix").notNull(),
    /** Hash SHA-256 da chave completa; o segredo bruto nunca é salvo. */
    keyHash: text("key_hash").notNull().unique("agent_keys_key_hash_unique"),
    permission: agentPermission("permission").notNull(),
    /** Null significa chave sem expiração ("eterna"), revogável a qualquer momento. */
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("agent_keys_user_revoked_idx").on(t.userId, t.revokedAt)]
);

export const agentAuditLog = pgTable(
  "agent_audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    keyId: uuid("key_id").references(() => agentKeys.id, {
      onDelete: "set null",
    }),
    agentName: text("agent_name").notNull(),
    action: text("action").notNull(),
    bookId: uuid("book_id"),
    bookTitle: text("book_title"),
    summary: text("summary").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("agent_audit_user_created_idx").on(t.userId, t.createdAt),
    index("agent_audit_user_action_idx").on(t.userId, t.action, t.createdAt),
  ]
);

export type BookRow = typeof books.$inferSelect;
export type NewBookRow = typeof books.$inferInsert;
export type AgentKeyRow = typeof agentKeys.$inferSelect;
export type AgentAuditRow = typeof agentAuditLog.$inferSelect;
export type AgentPermission = (typeof agentPermission.enumValues)[number];
export type Reading = (typeof bookReading.enumValues)[number];
export type Situation = (typeof bookSituation.enumValues)[number];
export type AuthorGender = (typeof authorGender.enumValues)[number];
