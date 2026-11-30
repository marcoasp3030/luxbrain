import { expect, test } from '@playwright/test'

/** Aba Configurações → Token contra a API REAL de homologação (sem mock).
 * Só roda com E2E_BASE_URL de homologação e JWTs de teste em
 * E2E_JWT_PLATAFORMA / E2E_JWT_COLABORADOR (emitidos por
 * app.seguranca.criar_token_acesso no container de homologação — ver
 * docs/api-arquivos.md, seção "Testes"). Cria um token "teste-e2e-*" e o
 * revoga; a remoção dos registros fica com quem chama (psql de homologação). */

const BASE = process.env.E2E_BASE_URL ?? ''
const JWT_PLATAFORMA = process.env.E2E_JWT_PLATAFORMA ?? ''
const JWT_COLABORADOR = process.env.E2E_JWT_COLABORADOR ?? ''

test.describe.configure({ mode: 'serial' })
test.skip(!BASE.includes('luxbrain-hmg') || !JWT_PLATAFORMA, 'Só roda contra a homologação com JWT de teste')

test('gera, exibe uma única vez, lista e revoga token', async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  await page.addInitScript((jwt) => localStorage.setItem('luxbrain_access_token', jwt), JWT_PLATAFORMA)
  await page.goto('/configuracoes/token')
  await expect(page.locator('.admin-section-tab-active')).toHaveText('Token')
  await expect(page.getByRole('heading', { name: 'Tokens da API de arquivos' })).toBeVisible()
  await expect(page.getByText('uma única vez')).toBeVisible()

  const nome = `teste-e2e-${info.project.name}-${Date.now()}`
  await page.getByLabel('Nome ou descrição do token').fill(nome)
  await page.getByRole('button', { name: 'Gerar token' }).click()

  const campo = page.getByLabel('Valor do token gerado')
  await expect(campo).toBeVisible()
  const valor = await campo.inputValue()
  expect(valor).toMatch(/^lbf_[A-Za-z0-9_-]{43}$/)

  await page.getByRole('button', { name: 'Copiar' }).click()
  await expect(page.getByRole('button', { name: 'Copiado' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(valor)

  const linha = page.locator('tr', { hasText: nome })
  await expect(linha).toContainText('Ativo')
  await expect(linha.locator('code')).toHaveText(`${valor.slice(0, 12)}…`)

  // Exibição única: depois de recarregar, o valor completo não aparece mais.
  await page.reload()
  await expect(page.locator('tr', { hasText: nome })).toBeVisible()
  await expect(page.getByLabel('Valor do token gerado')).toHaveCount(0)
  expect(await page.content()).not.toContain(valor)

  // Revogação pede confirmação; cancelar não revoga.
  const linhaRecarregada = page.locator('tr', { hasText: nome })
  await linhaRecarregada.getByRole('button', { name: 'Revogar' }).click()
  await expect(linhaRecarregada.getByText('Revogar este token?')).toBeVisible()
  await linhaRecarregada.getByRole('button', { name: 'Cancelar' }).click()
  await expect(linhaRecarregada).toContainText('Ativo')

  await linhaRecarregada.getByRole('button', { name: 'Revogar' }).click()
  await linhaRecarregada.getByRole('button', { name: 'Confirmar' }).click()
  await expect(linhaRecarregada).toContainText('Revogado')
  await expect(page.getByText(`Token "${nome}" revogado`)).toBeVisible()

  // Token revogado é recusado pela API de upload na hora.
  const resposta = await page.request.post('/api/files/upload', {
    headers: { Authorization: `Bearer ${valor}` },
    multipart: { file: { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('oi') } },
  })
  expect(resposta.status()).toBe(401)

  // Sem rolagem horizontal da página no tamanho de tela do projeto.
  const estoura = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  expect(estoura).toBe(false)
})

test('demais abas de Configurações continuam navegáveis a partir da aba Token', async ({ page }) => {
  await page.addInitScript((jwt) => localStorage.setItem('luxbrain_access_token', jwt), JWT_PLATAFORMA)
  await page.goto('/configuracoes/token')
  for (const aba of ['Usuários e perfis', 'Políticas de uso', 'Regras de liberação', 'E-mail e SMTP', 'reCAPTCHA', 'Redes sociais', 'Documentação', 'Token']) {
    await page.locator('.admin-section-tab', { hasText: aba }).click()
    await expect(page.locator('.admin-section-tab-active')).toHaveText(aba)
    await expect(page.locator('.config-card').first()).toBeVisible()
  }
})

test('usuário sem permissão não acessa a aba Token', async ({ page }) => {
  test.skip(!JWT_COLABORADOR, 'Sem JWT de colaborador')
  await page.addInitScript((jwt) => localStorage.setItem('luxbrain_access_token', jwt), JWT_COLABORADOR)
  await page.goto('/configuracoes/token')
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole('heading', { name: 'Tokens da API de arquivos' })).toHaveCount(0)
  const resposta = await page.request.get('/api/configuracoes/tokens-arquivos', {
    headers: { Authorization: `Bearer ${JWT_COLABORADOR}` },
  })
  expect(resposta.status()).toBe(403)
})
