"""Verificação de Google reCAPTCHA v2 (checkbox) — login e esqueci-senha.

A chave secreta fica guardada em configuracoes_sistema (ver
app/routers/configuracoes.py, mesmo padrão de mascaramento da senha SMTP) e
nunca é exposta ao frontend — só a site key (pública por natureza, é a chave
que o widget usa no navegador) sai em GET /configuracoes/publicas/recaptcha.
"""

import httpx

GOOGLE_SITEVERIFY_URL = "https://www.google.com/recaptcha/api/siteverify"


class ErroRecaptcha(Exception):
    """Erro ao falar com a API do Google (rede, timeout) — diferente de
    "token inválido", que é um resultado normal de verificação, não uma
    exceção."""


def verificar_recaptcha(secret_key: str, token: str, ip_cliente: str | None = None) -> bool:
    """True só se o Google confirmar o token como válido, False se o token
    for ausente/inválido/expirado (resultado normal de verificação).

    Levanta ErroRecaptcha só quando não dá pra saber (rede/timeout/resposta
    inesperada do Google) — ver app/routers/auth.py pra ver como isso é
    tratado como falha aberta (não bloqueia login por causa de uma
    indisponibilidade do lado do Google), diferente de token realmente
    inválido, que sempre bloqueia.
    """
    if not token or not token.strip():
        return False
    dados = {"secret": secret_key, "response": token}
    if ip_cliente:
        dados["remoteip"] = ip_cliente
    try:
        resposta = httpx.post(GOOGLE_SITEVERIFY_URL, data=dados, timeout=10.0)
        resposta.raise_for_status()
        corpo = resposta.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise ErroRecaptcha(str(exc)) from exc
    return bool(corpo.get("success"))
