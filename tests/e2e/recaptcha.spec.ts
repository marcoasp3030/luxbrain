import { expect, test, type Page } from '@playwright/test'

/** Substitui o script real da Google por uma implementação falsa de
 * `window.grecaptcha` — o widget de verdade exige o domínio registrado no
 * console do Google (não dá pra testar contra o serviço real aqui), mas a
 * integração do nosso lado (carregar o script, renderizar, capturar o
 * token, resetar após falha) é testável assim, sem depender da rede. */
async function mockScriptGoogleFalso(page: Page, opts: { autoClicavel?: boolean } = {}) {
  await page.route('https://www.google.com/recaptcha/api.js*', async (route) => {
    await route.fulfill({
      contentType: 'application/javascript',
      body: `
        window.grecaptcha = {
          _widgets: {},
          ready(cb) { cb() },
          render(container, params) {
            const id = Object.keys(window.grecaptcha._widgets).length + 1
            window.grecaptcha._widgets[id] = params
            const btn = document.createElement('button')
            btn.type = 'button'
            btn.setAttribute('data-testid', 'fake-recaptcha-checkbox')
            btn.textContent = 'Não sou um robô (falso, teste)'
            btn.onclick = () => params.callback('token-de-teste-' + id)
            container.appendChild(btn)
            return id
          },
          reset(id) {
            const params = window.grecaptcha._widgets[id]
            if (params && params['expired-callback']) params['expired-callback']()
          },
        }
      `,
    })
  })
  void opts
}

async function mockRecaptchaHabilitado(page: Page, habilitado: boolean) {
  await page.route('**/api/configuracoes/publicas/recaptcha', async (route) => {
    await route.fulfill({
      json: habilitado
        ? { habilitado: true, site_key: 'site-key-fake-e2e', secret_configurada: true }
        : { habilitado: false, site_key: '', secret_configurada: false },
    })
  })
  await page.route('**/api/configuracoes/publicas/redes-sociais', async (route) => {
    await route.fulfill({ json: { facebook: { ativa: false, url: '' }, instagram: { ativa: false, url: '' }, linkedin: { ativa: false, url: '' }, youtube: { ativa: false, url: '' }, whatsapp: { ativa: false, url: '' } } })
  })
}

test('login sem reCAPTCHA habilitado não mostra o widget nem bloqueia o envio', async ({ page }) => {
  await mockRecaptchaHabilitado(page, false)
  await page.route('**/api/auth/login', async (route) => {
    await route.fulfill({ status: 401, json: { detail: 'Email ou senha inválidos' } })
  })
  await page.goto('/login')
  await expect(page.locator('.recaptcha-widget')).toHaveCount(0)
  const botao = page.getByRole('button', { name: 'Entrar' })
  await expect(botao).toBeEnabled()
})

test('login com reCAPTCHA habilitado exige marcar o checkbox antes de enviar', async ({ page }) => {
  await mockRecaptchaHabilitado(page, true)
  await mockScriptGoogleFalso(page)
  let corpoRecebido: unknown = null
  await page.route('**/api/auth/login', async (route) => {
    corpoRecebido = route.request().postDataJSON()
    await route.fulfill({ status: 401, json: { detail: 'Email ou senha inválidos' } })
  })

  await page.goto('/login')
  await page.getByPlaceholder('email').fill('teste@example.com')
  await page.getByPlaceholder('senha').fill('qualquer-coisa')

  const botao = page.getByRole('button', { name: 'Entrar' })
  await expect(botao).toBeDisabled()

  const checkboxFalso = page.getByTestId('fake-recaptcha-checkbox')
  await expect(checkboxFalso).toBeVisible()
  await checkboxFalso.click()
  await expect(botao).toBeEnabled()

  await botao.click()
  await expect.poll(() => corpoRecebido).toMatchObject({ recaptcha_token: 'token-de-teste-1' })

  // Depois de uma falha de login, o checkbox reseta e o botão volta a ficar desabilitado
  await expect(botao).toBeDisabled()
})

test('esqueci-senha também exige o reCAPTCHA quando habilitado', async ({ page }) => {
  await mockRecaptchaHabilitado(page, true)
  await mockScriptGoogleFalso(page)
  let chamou = false
  await page.route('**/api/auth/esqueci-senha', async (route) => {
    chamou = true
    await route.fulfill({ json: { mensagem: 'Se o email existir, enviamos instruções.' } })
  })

  await page.goto('/esqueci-senha')
  await page.getByPlaceholder('Digite seu email').fill('teste@example.com')

  const botao = page.getByRole('button', { name: 'Enviar link' })
  await expect(botao).toBeDisabled()

  await page.getByTestId('fake-recaptcha-checkbox').click()
  await expect(botao).toBeEnabled()
  await botao.click()

  await expect.poll(() => chamou).toBe(true)
  await expect(page.getByText(/Se o email/)).toBeVisible()
})
