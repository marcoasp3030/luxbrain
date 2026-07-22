interface AgentReplyParams {
  message: string
  webhookUrl: string
  accessToken?: string
}

interface AgentReplyResult {
  answer: string | null
  error: string | null
}

function extractAnswerFromPayload(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null
  const o = data as Record<string, unknown>
  const raw = o.answer ?? o.message ?? o.text ?? o.output ?? o.response
  return typeof raw === 'string' && raw.trim() ? raw : null
}

function extractErrorFromPayload(data: unknown, fallback: string): string {
  if (data && typeof data === 'object') {
    const o = data as Record<string, unknown>
    for (const key of ['error', 'message', 'detail', 'description', 'reason'] as const) {
      const v = o[key]
      if (typeof v === 'string' && v.trim()) return v.trim()
    }
  }
  if (typeof data === 'string' && data.trim()) {
    const t = data.trim()
    return t.length > 400 ? `${t.slice(0, 400)}…` : t
  }
  return fallback
}

/** POST no webhook dinâmico do agente contratado com { message }. */
export async function getAgentReply(params: AgentReplyParams): Promise<AgentReplyResult> {
  const webhookUrl = params.webhookUrl.trim()
  if (!webhookUrl) {
    return {
      answer: null,
      error: 'Webhook do agente não configurado.',
    }
  }

  try {
    const requestHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
    }
    if (params.accessToken) {
      requestHeaders.Authorization = `Bearer ${params.accessToken}`
    }

    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: requestHeaders,
      body: JSON.stringify({
        message: params.message,
      }),
    })

    const responseText = await response.text()
    let responseData: unknown = null
    if (responseText) {
      try {
        responseData = JSON.parse(responseText) as unknown
      } catch {
        if (response.ok) {
          const trimmed = responseText.trim()
          if (trimmed) {
            return { answer: trimmed, error: null }
          }
        }
        responseData = { raw: responseText }
      }
    }

    if (!response.ok) {
      const fallback = `Erro do webhook (${response.status})`
      const errMsg = extractErrorFromPayload(responseData, fallback)
      if (errMsg === fallback && responseText?.trim()) {
        const raw = responseText.trim()
        return {
          answer: null,
          error: `${fallback}: ${raw.length > 300 ? `${raw.slice(0, 300)}…` : raw}`,
        }
      }
      return { answer: null, error: errMsg }
    }

    const answer = extractAnswerFromPayload(responseData)
    if (answer) {
      return { answer, error: null }
    }

    if (
      responseData &&
      typeof responseData === 'object' &&
      'error' in responseData &&
      typeof (responseData as Record<string, unknown>).error === 'string'
    ) {
      return { answer: null, error: (responseData as Record<string, unknown>).error as string }
    }

    return { answer: null, error: 'Resposta inválida do webhook (esperado JSON com texto em answer, message, text, output ou response).' }
  } catch (fetchError) {
    console.error('Erro ao chamar webhook:', fetchError)
    return {
      answer: null,
      error: 'Erro de conexão com o webhook. Verifique CORS, a URL e sua rede.',
    }
  }
}
