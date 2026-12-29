import {
  AUTHOR_GENDERS,
  BOOK_READINGS,
  BOOK_SITUATIONS,
} from "@/lib/domain/types";
import { TRASH_RETENTION_DAYS } from "@/lib/services/books";

/** Especificação OpenAPI 3.1.0 da API v1 de agentes da Bodega Literária. */
export function buildOpenApiSpec(origin: string) {
  const bookSchema = {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      orderNo: { type: ["integer", "null"] },
      title: { type: "string" },
      author: { type: ["string", "null"] },
      authorGender: {
        type: ["string", "null"],
        enum: [...AUTHOR_GENDERS, null],
      },
      authorEthnicity: { type: ["string", "null"] },
      nationality: { type: ["string", "null"] },
      publisher: { type: ["string", "null"] },
      genre: { type: ["string", "null"] },
      yearPublished: { type: ["integer", "null"] },
      pages: { type: ["integer", "null"] },
      acquiredOn: {
        type: ["string", "null"],
        description: "Data de aquisição no formato YYYY-MM-DD.",
      },
      reading: {
        type: "string",
        enum: [...BOOK_READINGS],
        description:
          "Leitura: o que a pessoa fez com o livro (nao-lido, lendo, lido, abandonado). Independente da Situação.",
      },
      situation: {
        type: "string",
        enum: [...BOOK_SITUATIONS],
        description:
          "Situação: onde o livro está em relação à casa (em-casa, emprestado, doado). Doado mantém o livro no acervo com sua Leitura.",
      },
      borrower: {
        type: ["string", "null"],
        description:
          "Quem pegou o livro emprestado (preenchido só quando Situação é emprestado).",
      },
      lentAt: { type: ["string", "null"], format: "date-time" },
      yearRead: {
        type: ["integer", "null"],
        description: "Ano opcional em que o livro foi lido.",
      },
      notes: { type: ["string", "null"] },
      coverUrl: { type: ["string", "null"], format: "uri" },
      favorite: { type: "boolean" },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
    required: ["id", "title", "reading", "situation", "favorite"],
  };

  const errorSchema = {
    type: "object",
    properties: { error: { type: "string" } },
    required: ["error"],
  };

  return {
    openapi: "3.1.0",
    info: {
      title: "Bodega Literária — API para Agentes",
      version: "1.0.0",
      description:
        "API headless do catálogo pessoal Bodega Literária. Vocabulário do domínio: Leitura (nao-lido, lendo, lido, abandonado) e Situação (em-casa, emprestado, doado) são independentes. Devolução volta a Situação para em-casa sem mudar a Leitura. Excluir um livro envia para a Lixeira reversível por 90 dias (exclusão definitiva imediata só existe no site).",
    },
    servers: [{ url: `${origin}/api/v1` }],
    security: [{ bearerAuth: [] }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description:
            "Chave de agente criada pela pessoa em Configurações → Agentes na Bodega Literária (prefixo bdg_live_). Permissões: Somente leitura (acervo:read) ou Leitura e escrita (acervo:write).",
        },
      },
      schemas: {
        Book: bookSchema,
        Error: errorSchema,
        BookCreateInput: {
          type: "object",
          required: ["title"],
          properties: {
            id: {
              type: "string",
              format: "uuid",
              description:
                "Chave de idempotência opcional para evitar duplicatas em retentativas.",
            },
            title: { type: "string", minLength: 1, maxLength: 300 },
            author: { type: ["string", "null"] },
            authorGender: {
              type: ["string", "null"],
              enum: [...AUTHOR_GENDERS, null],
            },
            authorEthnicity: { type: ["string", "null"] },
            nationality: { type: ["string", "null"] },
            publisher: { type: ["string", "null"] },
            genre: { type: ["string", "null"] },
            yearPublished: { type: ["integer", "null"] },
            pages: { type: ["integer", "null"] },
            acquiredOn: {
              type: ["string", "null"],
              description: "YYYY-MM-DD",
            },
            reading: {
              type: "string",
              enum: [...BOOK_READINGS],
              default: "nao-lido",
            },
            situation: {
              type: "string",
              enum: [...BOOK_SITUATIONS],
              default: "em-casa",
            },
            borrower: { type: ["string", "null"] },
            yearRead: { type: ["integer", "null"] },
            notes: { type: ["string", "null"] },
            coverUrl: {
              type: ["string", "null"],
              format: "uri",
              description:
                "URL opcional da capa. Quando omitida, a API busca automaticamente nos catálogos públicos (Apple Books, Google Livros e Open Library) e devolve a capa encontrada no livro criado.",
            },
            favorite: { type: "boolean", default: false },
          },
        },
        BookPatchInput: {
          type: "object",
          properties: {
            title: { type: "string", minLength: 1, maxLength: 300 },
            author: { type: ["string", "null"] },
            authorGender: {
              type: ["string", "null"],
              enum: [...AUTHOR_GENDERS, null],
            },
            authorEthnicity: { type: ["string", "null"] },
            nationality: { type: ["string", "null"] },
            publisher: { type: ["string", "null"] },
            genre: { type: ["string", "null"] },
            yearPublished: { type: ["integer", "null"] },
            pages: { type: ["integer", "null"] },
            acquiredOn: { type: ["string", "null"] },
            reading: { type: "string", enum: [...BOOK_READINGS] },
            situation: { type: "string", enum: [...BOOK_SITUATIONS] },
            borrower: { type: ["string", "null"] },
            yearRead: { type: ["integer", "null"] },
            notes: { type: ["string", "null"] },
            coverUrl: { type: ["string", "null"], format: "uri" },
            favorite: { type: "boolean" },
          },
        },
      },
    },
    paths: {
      "/books": {
        get: {
          operationId: "listBooks",
          summary: "Buscar e filtrar livros do acervo (ou da Lixeira)",
          description:
            "Requer Permissão Somente leitura (acervo:read) ou superior. Use q para busca textual e trash=true para listar livros na Lixeira.",
          parameters: [
            {
              name: "q",
              in: "query",
              schema: { type: "string" },
              description:
                "Busca em título, autor, gênero, editora, notas ou quem pegou emprestado.",
            },
            {
              name: "reading",
              in: "query",
              schema: { type: "string", enum: [...BOOK_READINGS] },
            },
            {
              name: "situation",
              in: "query",
              schema: { type: "string", enum: [...BOOK_SITUATIONS] },
            },
            { name: "favorite", in: "query", schema: { type: "boolean" } },
            { name: "yearRead", in: "query", schema: { type: "integer" } },
            { name: "borrower", in: "query", schema: { type: "string" } },
            {
              name: "trash",
              in: "query",
              schema: { type: "boolean" },
              description:
                "Se true, lista apenas livros na Lixeira (reversíveis por 90 dias).",
            },
            {
              name: "limit",
              in: "query",
              schema: {
                type: "integer",
                minimum: 1,
                maximum: 100,
                default: 30,
              },
            },
            {
              name: "offset",
              in: "query",
              schema: { type: "integer", minimum: 0, default: 0 },
            },
          ],
          responses: {
            "200": {
              description: "Lista paginada de livros.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      books: {
                        type: "array",
                        items: { $ref: "#/components/schemas/Book" },
                      },
                      total: { type: "integer" },
                      limit: { type: "integer" },
                      offset: { type: "integer" },
                    },
                  },
                },
              },
            },
            "401": {
              description: "Não autenticado.",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/Error" },
                },
              },
            },
          },
        },
        post: {
          operationId: "createBook",
          summary: "Adicionar um livro ao acervo",
          description:
            "Requer Permissão Leitura e escrita (acervo:write). Apenas title é obrigatório; defaults: Leitura=nao-lido, Situação=em-casa, nº de ordem automático.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/BookCreateInput" },
              },
            },
          },
          responses: {
            "201": {
              description: "Livro registrado.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { book: { $ref: "#/components/schemas/Book" } },
                  },
                },
              },
            },
            "400": {
              description: "Dados inválidos.",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/Error" },
                },
              },
            },
            "403": {
              description: "Chave com permissão insuficiente.",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/Error" },
                },
              },
            },
          },
        },
      },
      "/books/{id}": {
        get: {
          operationId: "getBook",
          summary: "Obter detalhes de um livro ativo",
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string", format: "uuid" },
            },
          ],
          responses: {
            "200": {
              description: "Livro encontrado.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { book: { $ref: "#/components/schemas/Book" } },
                  },
                },
              },
            },
            "404": {
              description: "Livro não encontrado.",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/Error" },
                },
              },
            },
          },
        },
        patch: {
          operationId: "updateBook",
          summary:
            "Atualizar livro, Leitura, notas, favorito ou marcar como Doado",
          description:
            "Requer Permissão Leitura e escrita (acervo:write). Para emprestar ou registrar Devolução, prefira /books/{id}/loan.",
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string", format: "uuid" },
            },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/BookPatchInput" },
              },
            },
          },
          responses: {
            "200": {
              description: "Livro atualizado.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { book: { $ref: "#/components/schemas/Book" } },
                  },
                },
              },
            },
            "404": {
              description: "Livro não encontrado.",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/Error" },
                },
              },
            },
          },
        },
        delete: {
          operationId: "trashBook",
          summary: "Enviar um livro para a Lixeira (reversível por 90 dias)",
          description: `Requer Permissão Leitura e escrita (acervo:write). Move o livro para a Lixeira: ele sai da Estante, do Painel, da estante pública e da meta anual, podendo ser restaurado por até ${TRASH_RETENTION_DAYS} dias antes da exclusão definitiva. Se o livro foi doado a alguém, prefira atualizar situation para "doado" em PATCH /books/{id}.`,
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string", format: "uuid" },
            },
          ],
          responses: {
            "200": {
              description: "Livro enviado para a Lixeira.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      bookId: { type: "string", format: "uuid" },
                      title: { type: "string" },
                      trashed: { type: "boolean" },
                      retentionDays: { type: "integer" },
                    },
                  },
                },
              },
            },
            "404": {
              description: "Livro não encontrado.",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/Error" },
                },
              },
            },
          },
        },
      },
      "/books/{id}/restore": {
        post: {
          operationId: "restoreBook",
          summary: "Restaurar um livro da Lixeira",
          description:
            "Requer Permissão Leitura e escrita (acervo:write). Traz o livro de volta da Lixeira para o acervo ativo preservando Leitura e Situação.",
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string", format: "uuid" },
            },
          ],
          responses: {
            "200": {
              description: "Livro restaurado.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { book: { $ref: "#/components/schemas/Book" } },
                  },
                },
              },
            },
            "404": {
              description: "Livro não encontrado na Lixeira.",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/Error" },
                },
              },
            },
          },
        },
      },
      "/books/{id}/loan": {
        post: {
          operationId: "registerLoan",
          summary: "Registrar empréstimo de um livro",
          description:
            "Requer Permissão Leitura e escrita (acervo:write). Muda a Situação para emprestado e registra quem pegou emprestado sem alterar a Leitura.",
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string", format: "uuid" },
            },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["borrower"],
                  properties: {
                    borrower: { type: "string", minLength: 1, maxLength: 100 },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Empréstimo registrado.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { book: { $ref: "#/components/schemas/Book" } },
                  },
                },
              },
            },
            "404": {
              description: "Livro não encontrado.",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/Error" },
                },
              },
            },
          },
        },
        delete: {
          operationId: "registerReturn",
          summary: "Registrar Devolução de um livro emprestado",
          description:
            "Requer Permissão Leitura e escrita (acervo:write). Encerra o empréstimo: a Situação volta para em-casa, borrower é limpo e a Leitura não muda.",
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string", format: "uuid" },
            },
          ],
          responses: {
            "200": {
              description: "Devolução registrada.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { book: { $ref: "#/components/schemas/Book" } },
                  },
                },
              },
            },
            "404": {
              description: "Livro não encontrado.",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/Error" },
                },
              },
            },
          },
        },
      },
      "/summary": {
        get: {
          operationId: "getSummary",
          summary:
            "Resumo do Painel, leituras em andamento, empréstimos e progresso da meta anual",
          description:
            "Requer Permissão Somente leitura (acervo:read). Ideal para responder rapidamente sobre progresso de meta, livros sendo lidos ou livros emprestados.",
          parameters: [
            {
              name: "year",
              in: "query",
              schema: { type: "integer", minimum: 1900, maximum: 2100 },
              description: "Ano de referência da meta (padrão: ano atual).",
            },
          ],
          responses: {
            "200": {
              description: "Indicadores consolidados do acervo.",
              content: {
                "application/json": {
                  schema: { type: "object" },
                },
              },
            },
          },
        },
      },
      "/goals/{year}": {
        get: {
          operationId: "getGoal",
          summary: "Consultar a meta anual de leitura",
          parameters: [
            {
              name: "year",
              in: "path",
              required: true,
              schema: { type: "integer", minimum: 1900, maximum: 2100 },
            },
          ],
          responses: {
            "200": {
              description: "Meta anual.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      year: { type: "integer" },
                      target: { type: "integer" },
                    },
                  },
                },
              },
            },
          },
        },
        put: {
          operationId: "setGoal",
          summary: "Definir ou atualizar a meta anual de leitura",
          description: "Requer Permissão Leitura e escrita (acervo:write).",
          parameters: [
            {
              name: "year",
              in: "path",
              required: true,
              schema: { type: "integer", minimum: 1900, maximum: 2100 },
            },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["target"],
                  properties: {
                    target: { type: "integer", minimum: 1, maximum: 9999 },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Meta atualizada.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      year: { type: "integer" },
                      target: { type: "integer" },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  };
}
