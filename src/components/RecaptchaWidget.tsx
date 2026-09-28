import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import './RecaptchaWidget.css'

declare global {
  interface Window {
    grecaptcha?: {
      ready: (callback: () => void) => void
      render: (
        container: HTMLElement,
        parametros: {
          sitekey: string
          callback: (token: string) => void
          'expired-callback'?: () => void
          'error-callback'?: () => void
        },
      ) => number
      reset: (widgetId?: number) => void
    }
  }
}

export type RecaptchaWidgetHandle = {
  reset: () => void
}

type RecaptchaWidgetProps = {
  siteKey: string
  onChange: (token: string | null) => void
}

let scriptPromise: Promise<void> | null = null

function carregarScriptRecaptcha(): Promise<void> {
  if (window.grecaptcha) return Promise.resolve()
  if (scriptPromise) return scriptPromise
  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://www.google.com/recaptcha/api.js?render=explicit'
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Falha ao carregar o reCAPTCHA'))
    document.head.appendChild(script)
  })
  return scriptPromise
}

/** Widget reCAPTCHA v2 (checkbox), usado no login e no esqueci-senha quando
 * habilitado em Configurações. Carrega o script da Google sob demanda —
 * só quando este componente é montado (a tela não carrega nada da Google
 * se o admin não tiver habilitado o reCAPTCHA). */
const RecaptchaWidget = forwardRef<RecaptchaWidgetHandle, RecaptchaWidgetProps>(
  function RecaptchaWidget({ siteKey, onChange }, ref) {
    const containerRef = useRef<HTMLDivElement>(null)
    const widgetIdRef = useRef<number | null>(null)
    const onChangeRef = useRef(onChange)
    const [erro, setErro] = useState(false)

    useEffect(() => {
      onChangeRef.current = onChange
    }, [onChange])

    useImperativeHandle(ref, () => ({
      reset() {
        if (widgetIdRef.current !== null) {
          window.grecaptcha?.reset(widgetIdRef.current)
        }
        onChangeRef.current(null)
      },
    }))

    useEffect(() => {
      let cancelado = false
      carregarScriptRecaptcha()
        .then(() => {
          if (cancelado || !containerRef.current || !window.grecaptcha) return
          window.grecaptcha.ready(() => {
            if (cancelado || !containerRef.current || !window.grecaptcha || widgetIdRef.current !== null) return
            widgetIdRef.current = window.grecaptcha.render(containerRef.current, {
              sitekey: siteKey,
              callback: (token) => onChangeRef.current(token),
              'expired-callback': () => onChangeRef.current(null),
              'error-callback': () => onChangeRef.current(null),
            })
          })
        })
        .catch(() => {
          if (!cancelado) setErro(true)
        })
      return () => {
        cancelado = true
      }
    }, [siteKey])

    if (erro) {
      return <p className="recaptcha-erro">Não foi possível carregar a verificação de segurança. Verifique sua conexão e recarregue a página.</p>
    }
    return <div ref={containerRef} className="recaptcha-widget" />
  },
)

export default RecaptchaWidget
