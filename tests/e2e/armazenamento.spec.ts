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
          nome_completo: 'Admin Plataforma',
          papel: 'Admin',
          status: 'Ativo',
          precisa_aceitar_politica: false,
          admin_plataforma: true,
        },
      })
      return
    }
    if (url.pathname === '/api/administracao/armazenamento') {
      await route.fulfill({
        json: [
          {
            empresa_id: 'empresa-a',
            nome: 'Empresa Aurora',
            total_arquivos: 12,
            total_bytes: 52428800, // 50 MB
            audio: { arquivos: 8, bytes: 41943040 },
            anexo: { arquivos: 4, bytes: 10485760 },
            arquivo_mais_antigo: '2026-06-01T00:00:00Z',
          },
          {
            empresa_id: 'empresa-b',
            nome: 'Empresa Boreal',
            total_arquivos: 2,
            total_bytes: 1048576, // 1 MB
            audio: { arquivos: 2, bytes: 1048576 },
            anexo: { arquivos: 0, bytes: 0 },
            arquivo_mais_antigo: '2026-08-20T00:00:00Z',
          },
        ],
      })
      return
    }
    if (url.pathname === '/api/administracao/armazenamento/empresa-a/preview') {
      await route.fulfill({
        json: { empresa_id: 'empresa-a', dias: Number(url.searchParams.get('dias')), arquivos_afetados: 5, bytes_liberados: 20971520 },
      })
      return
    }
    if (url.pathname === '/api/administracao/armazenamento/empresa-a/limpeza' && route.request().method() === 'DELETE') {
      await route.fulfill({
        json: { empresa_id: 'empresa-a', dias: Number(url.searchParams.get('dias')), arquivos_removidos: 5, bytes_liberados: 20971520, falhas: 0 },
      })
      return
    }
    await route.fulfill({ json: [] })
  })
}

test('lista armazenamento por empresa com totais formatados', async ({ page }) => {
  await mockAuthenticatedApi(page)
  await page.goto('/administracao/armazenamento')
  await expect(page.getByRole('heading', { name: 'Áudios e anexos do chat, por empresa' })).toBeVisible()
  const lista = page.locator('.armazenamento-list')
  await expect(lista.getByText('Empresa Aurora')).toBeVisible()
  await expect(lista.getByText('Empresa Boreal')).toBeVisible()
  await expect(lista.locator('.armazenamento-card-total').getByText('50 MB')).toBeVisible()
  await expect(lista.locator('.armazenamento-card-total').getByText('1 MB')).toBeVisible()
  // "maior consumidora" no resumo do topo também deve refletir a ordenação por total_bytes
  await expect(page.locator('.armazenamento-summary-nome')).toHaveText('Empresa Aurora')
})

test('fluxo de limpeza: preview aparece antes de confirmar, some depois', async ({ page }) => {
  await mockAuthenticatedApi(page)
  await page.goto('/administracao/armazenamento')

  const cardAurora = page.locator('.armazenamento-card', { hasText: 'Empresa Aurora' })
  await cardAurora.getByRole('button', { name: 'Limpar arquivos antigos' }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('5 arquivo(s) serão removidos, liberando 20 MB.')).toBeVisible()

  const confirmar = dialog.getByRole('button', { name: 'Confirmar limpeza' })
  await expect(confirmar).toBeEnabled()
  await confirmar.click()

  await expect(dialog).toBeHidden()
  await expect(page.getByText(/5 arquivo\(s\) removido\(s\) de Empresa Aurora/)).toBeVisible()
})

test('prazo sem arquivo antigo desabilita a confirmação', async ({ page }) => {
  await mockAuthenticatedApi(page)
  await page.route('**/api/administracao/armazenamento/empresa-a/preview*', async (route) => {
    const url = new URL(route.request().url())
    await route.fulfill({ json: { empresa_id: 'empresa-a', dias: Number(url.searchParams.get('dias')), arquivos_afetados: 0, bytes_liberados: 0 } })
  })
  await page.goto('/administracao/armazenamento')

  const cardAurora = page.locator('.armazenamento-card', { hasText: 'Empresa Aurora' })
  await cardAurora.getByRole('button', { name: 'Limpar arquivos antigos' }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Nenhum arquivo será removido com esse prazo.')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Confirmar limpeza' })).toBeDisabled()
})
