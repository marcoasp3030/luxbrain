import { expect, test, type Page } from '@playwright/test'

/** Cada aba de Configurações precisa de uma <Route> própria em App.tsx além
 * da navegação em AppSidebar/Configuracoes.tsx — só atualizar a navegação e
 * esquecer a rota deixa a página em branco quando acessada por link direto
 * (aconteceu de verdade com /configuracoes/recaptcha). Este teste visita
 * cada aba diretamente pela URL (sem clicar a partir de "/configuracoes")
 * e confirma que algo real renderiza. */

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
    if (url.pathname === '/api/configuracoes') {
      await route.fulfill({
        json: {
          usuarios_perfis: { descricao_admin: '', descricao_operacional: '', permitir_auto_cadastro: false },
          politicas_uso: { texto: 'x' },
          regras_liberacao: {
            bloquear_usuarios_inativos: true, exigir_aprovacao_admin: true, bloquear_acesso_fora_horario: false,
            horario_inicio: '08:00', horario_fim: '18:00', dias_uteis_apenas: true, mensagem_bloqueio: 'x',
          },
          email_smtp: { recuperacao_habilitada: false, host: '', porta: 587, usuario: '', usar_tls: true, usar_ssl: false, email_remetente: '', nome_remetente: 'Luxbrain', senha_configurada: false },
          recaptcha: { habilitado: false, site_key: '', secret_configurada: false },
          redes_sociais: { facebook: { ativa: false, url: '' }, instagram: { ativa: false, url: '' }, linkedin: { ativa: false, url: '' }, youtube: { ativa: false, url: '' }, whatsapp: { ativa: false, url: '' } },
          precos: {},
        },
      })
      return
    }
    await route.fulfill({ json: [] })
  })
}

const ABAS: Array<{ path: string; titulo: string }> = [
  { path: '/configuracoes', titulo: 'Usuários e perfis' },
  { path: '/configuracoes/politicas-uso', titulo: 'Políticas de uso' },
  { path: '/configuracoes/regras-liberacao', titulo: 'Regras de liberação' },
  { path: '/configuracoes/email-smtp', titulo: 'E-mail e SMTP' },
  { path: '/configuracoes/recaptcha', titulo: 'reCAPTCHA' },
  { path: '/configuracoes/redes-sociais', titulo: 'Redes sociais' },
  { path: '/configuracoes/token', titulo: 'Token' },
  { path: '/configuracoes/documentacao', titulo: 'Documentação' },
]

for (const aba of ABAS) {
  test(`link direto para ${aba.path} renderiza a aba "${aba.titulo}" (não fica em branco)`, async ({ page }) => {
    await mockAuthenticatedApi(page)
    await page.goto(aba.path)
    await expect(page.locator('.admin-section-tab-active')).toHaveText(aba.titulo)
    const rootChildren = await page.locator('#root').evaluate((el) => el.childElementCount)
    expect(rootChildren).toBeGreaterThan(0)
  })
}
