import { expect, test, type Page } from '@playwright/test'

async function mockAuthenticatedApi(page: Page) {
  await page.addInitScript(() => localStorage.setItem('luxbrain_access_token', 'e2e-token'))
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/api/auth/eu') {
      await route.fulfill({
        json: {
          id: 'user-e2e',
          email: 'admin@luxtia.test',
          nome_completo: 'Admin Mobile',
          papel: 'Admin',
          status: 'Ativo',
          precisa_aceitar_politica: false,
          admin_plataforma: true,
        },
      })
      return
    }
    if (url.pathname === '/api/empresas') {
      await route.fulfill({
        json: [{
          id: 'empresa-e2e',
          nome: 'Empresa Mobile',
          slug: 'empresa-mobile',
          status: 'Ativa',
          total_usuarios: 3,
          total_agentes: 2,
          criado_em: '2026-08-01T00:00:00Z',
        }],
      })
      return
    }
    await route.fulfill({ json: [] })
  })
}

async function expectNoHorizontalOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
}

test('login remains usable without horizontal overflow', async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Faça o seu login' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible()
  await expectNoHorizontalOverflow(page)
})

test('mobile sidebar opens, locks scroll and closes after navigation', async ({ page }) => {
  await mockAuthenticatedApi(page)
  await page.goto('/administracao')
  const menuButton = page.getByRole('button', { name: 'Mostrar menu lateral' })
  await expect(menuButton).toBeVisible()
  await menuButton.click()
  await expect(page.getByRole('button', { name: 'Esconder menu lateral' })).toHaveAttribute('aria-expanded', 'true')
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('hidden')
  await page.getByRole('button', { name: 'AI Store' }).click()
  await expect(page).toHaveURL(/\/store$/)
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('')
  await expectNoHorizontalOverflow(page)
})

test('administrative modal traps focus, closes with Escape and restores trigger', async ({ page }) => {
  await mockAuthenticatedApi(page)
  await page.goto('/administracao')
  const trigger = page.getByRole('button', { name: 'Novo usuário' })
  await trigger.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null)).toBe(true)
  await page.keyboard.press('Shift+Tab')
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
})

test('company edit modal is responsive and keyboard accessible', async ({ page }) => {
  await mockAuthenticatedApi(page)
  await page.goto('/administracao/empresas')
  const trigger = page.getByRole('button', { name: 'Editar dados' })
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: 'Editar empresa' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Nome da empresa')).toBeFocused()
  const box = await dialog.boundingBox()
  expect(box?.width ?? 0).toBeLessThanOrEqual(page.viewportSize()!.width - 27)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
  await expectNoHorizontalOverflow(page)
})
