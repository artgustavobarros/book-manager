import { expect, type Locator, type Page, test } from "@playwright/test";

import { AUTH_STATE } from "../support/e2e";

test.use({ storageState: AUTH_STATE });

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
});

const MOBILE = { width: 390, height: 844 };

/** Ocupa a largura toda e encosta na base (espera a animação de entrada). */
async function expectDrawer(page: Page, panel: Locator) {
  await expect(panel).toBeVisible();
  const { width, height } = page.viewportSize() ?? MOBILE;
  await expect
    .poll(async () => {
      const box = await panel.boundingBox();
      return (
        box && [box.x, box.width, Math.round(box.y + box.height)].join(",")
      );
    })
    .toBe([0, width, height].join(","));
}

async function showErrorToast(page: Page) {
  await page.goto("/configuracoes?secao=dados");
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Restaurar backup" }).click(),
  ]);
  await chooser.setFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from("isto não é json"),
  });
  const toast = page.locator("[data-sonner-toast]");
  await expect(toast).toBeVisible();
  return toast;
}

test("no celular os modais são drawers que sobem de baixo", async ({
  page,
}) => {
  // 600px cobre a faixa em que o max-width do modal deixaria folga lateral.
  for (const viewport of [MOBILE, { width: 600, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/estante");
    await page
      .locator('[data-slot="mobile-fabs"]')
      .getByRole("button", { name: "Registrar livro" })
      .click();
    const register = page.getByRole("dialog", { name: "Registrar livro" });
    await expectDrawer(page, register);
    // Escanear tinha estilo próprio que o centralizava no celular.
    await register.getByRole("button", { name: /Escanear capa/ }).click();
    await expectDrawer(
      page,
      page.getByRole("dialog", { name: "Escanear livro" })
    );
  }
});

test("no celular o compartilhar também é um drawer", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.goto("/estante");
  // O véu deste modal tem padding próprio, que não pode vencer o do drawer.
  await page
    .getByRole("button", { name: "Compartilhar", exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await expectDrawer(page, page.getByRole("dialog", { name: "Compartilhar" }));
});

test("no celular a confirmação também é um drawer", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.goto("/estante");
  await page.getByRole("button", { name: "Lista", exact: true }).click();
  await page
    .getByRole("button", { name: /^Excluir/ })
    .first()
    .click();
  const confirm = page.getByRole("alertdialog", { name: "Excluir livro?" });
  await expectDrawer(page, confirm);
  await confirm.getByRole("button", { name: "Cancelar" }).click();
});

test("toast fica centralizado no topo no celular e embaixo no desktop", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE);
  let toast = await showErrorToast(page);
  await expect
    .poll(async () => {
      const box = await toast.boundingBox();
      return box && [box.x, box.y, box.width].map(Math.round).join(",");
    })
    .toBe([16, 16, MOBILE.width - 32].join(","));

  await page.setViewportSize({ width: 1440, height: 900 });
  toast = await showErrorToast(page);
  await expect
    .poll(async () => {
      const box = await toast.boundingBox();
      return (
        box &&
        [box.x + box.width / 2, box.y + box.height].map(Math.round).join(",")
      );
    })
    .toBe([1440 / 2, 900 - 28].join(","));
});
