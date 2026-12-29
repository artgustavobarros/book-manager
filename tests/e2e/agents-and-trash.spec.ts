import { expect, test } from "@playwright/test";

import { AUTH_STATE } from "../support/e2e";

test.use({ storageState: AUTH_STATE });

test.describe("Agentes, histórico e Lixeira de 90 dias", () => {
  test("cria Chave de agente no modal, opera via API v1 e restaura da Lixeira pelo histórico", async ({
    page,
    request,
  }) => {
    await page.goto("/configuracoes?secao=agentes");

    // Cria Chave de agente com Leitura e escrita
    await page.getByLabel("Nome do agente").fill("Muse E2E");
    await page.getByRole("button", { name: "Criar Chave de Acesso" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("heading", { name: "Chave criada para Muse E2E" })
    ).toBeVisible();

    const rawKey = (await dialog.locator("div.font-mono").innerText()).trim();
    expect(rawKey).toMatch(/^bdg_live_/);

    await dialog.getByRole("button", { name: "Já guardei" }).click();
    await expect(dialog).toBeHidden();

    await expect(page.getByText("Muse E2E", { exact: true })).toBeVisible();

    // Agente cria e remove um livro via API v1
    const createRes = await request.post("/api/v1/books", {
      headers: { authorization: `Bearer ${rawKey}` },
      data: { title: "Livro Criado Pelo Agente E2E", author: "Autora Teste" },
    });
    expect(createRes.status()).toBe(201);
    const { book } = (await createRes.json()) as { book: { id: string } };

    const delRes = await request.delete(`/api/v1/books/${book.id}`, {
      headers: { authorization: `Bearer ${rawKey}` },
    });
    expect(delRes.status()).toBe(200);

    // Abre histórico de agentes no layout de tabela + badges e restaura em 1 clique
    await page.getByRole("link", { name: /Abrir histórico/ }).click();
    await expect(page).toHaveURL(/\/agentes\/historico/);
    await expect(
      page.getByText(/Livro Criado Pelo Agente E2E/).first()
    ).toBeVisible();

    const trashChip = page.getByRole("button", { name: "Enviado à Lixeira" });
    await trashChip.click();
    await expect(trashChip).toHaveAttribute("aria-pressed", "true");

    await page
      .getByRole("button", { name: "Restaurar Livro Criado Pelo Agente E2E" })
      .click();
    await expect(page.getByText(/restaurado para a Estante/)).toBeVisible();

    // Confirma que o livro voltou ao acervo ativo
    const afterRestore = await request.get(`/api/v1/books/${book.id}`, {
      headers: { authorization: `Bearer ${rawKey}` },
    });
    expect(afterRestore.status()).toBe(200);

    // Envia novamente para a Lixeira e apaga definitivamente pela UI de Lixeira (limpeza)
    await request.delete(`/api/v1/books/${book.id}`, {
      headers: { authorization: `Bearer ${rawKey}` },
    });
    await page.goto("/configuracoes?secao=lixeira");
    await expect(page.getByText("Livro Criado Pelo Agente E2E")).toBeVisible();
    await page
      .getByRole("button", {
        name: "Apagar Livro Criado Pelo Agente E2E definitivamente",
      })
      .click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Apagar de vez" })
      .click();
    await expect(page.getByText(/excluído definitivamente/)).toBeVisible();

    // Revoga a chave criada
    await page.goto("/configuracoes?secao=agentes");
    await page
      .getByRole("button", { name: "Excluir chave de Muse E2E" })
      .click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Revogar chave" })
      .click();
    await expect(page.getByText("Chave de agente revogada")).toBeVisible();
  });
});
