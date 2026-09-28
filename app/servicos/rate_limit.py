"""Rate limiting simples (janela deslizante, em memória) contra força bruta,
credential stuffing e abuso genérico de bots.

Deliberadamente sem dependência nova: é um contador em memória por processo,
suficiente porque a API roda hoje como um único worker Uvicorn (ver
Dockerfile.api). Se a API ganhar múltiplos workers/réplicas no futuro, isso
precisa migrar para um store compartilhado (Redis) — cada processo teria sua
própria janela e o limite efetivo viraria (limite × nº de processos).

Isto cobre a parte que dá para resolver em código (força bruta de login,
enumeração de reset de senha, flood genérico contra a API). CAPTCHA e
proteção de borda (WAF/CDN, bot management de camada 7 contra scraping
distribuído) são decisões de infraestrutura/produto que exigem um provedor
externo (Cloudflare Turnstile, hCaptcha, etc.) e ficam fora do escopo deste
módulo — ver docs/analise-seguranca-escala-2026-09-05.md.
"""

import time
from collections import defaultdict, deque
from threading import Lock

from fastapi import HTTPException, Request, status


class LimitadorTaxa:
    """Permite até `max_tentativas` por `janela_segundos`, por chave."""

    def __init__(self, max_tentativas: int, janela_segundos: float) -> None:
        self.max_tentativas = max_tentativas
        self.janela_segundos = janela_segundos
        self._historico: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def verificar(self, chave: str) -> None:
        """Registra uma tentativa para `chave`; levanta 429 se estourou o limite."""
        agora = time.monotonic()
        with self._lock:
            fila = self._historico[chave]
            corte = agora - self.janela_segundos
            while fila and fila[0] < corte:
                fila.popleft()
            if len(fila) >= self.max_tentativas:
                espera = max(1, round(self.janela_segundos - (agora - fila[0])))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Muitas tentativas em pouco tempo. Aguarde um momento e tente novamente.",
                    headers={"Retry-After": str(espera)},
                )
            fila.append(agora)


def obter_ip_cliente(request: Request) -> str:
    """IP do cliente, considerando que a API roda atrás de Nginx/Apache.

    `X-Forwarded-For` só é confiável porque o proxy da frente sempre o
    define (ver nginx/frontend.conf); se a API algum dia ficar diretamente
    exposta sem proxy na frente, esse header passa a ser forjável pelo
    próprio cliente e essa função precisa ser revisada.
    """
    encaminhado = request.headers.get("x-forwarded-for")
    if encaminhado:
        return encaminhado.split(",")[0].strip()
    return request.client.host if request.client else "desconhecido"


# Login: por IP (impede um único atacante martelando várias contas) e por
# e-mail alvo (impede um ataque distribuído/botnet martelando UMA conta).
limitador_login_ip = LimitadorTaxa(max_tentativas=20, janela_segundos=60)
limitador_login_email = LimitadorTaxa(max_tentativas=8, janela_segundos=300)

# Esqueci-senha: limites mais apertados — cada acerto gera e-mail (ou, sem
# SMTP configurado, pelo menos grava um token novo no banco).
limitador_esqueci_senha_ip = LimitadorTaxa(max_tentativas=10, janela_segundos=300)
limitador_esqueci_senha_email = LimitadorTaxa(max_tentativas=3, janela_segundos=900)

# Redefinir-senha: o token em si tem 256 bits de entropia (inviável de
# adivinhar por força bruta mesmo sem limite), mas um teto por IP evita
# flood/automação grosseira contra o endpoint.
limitador_redefinir_senha_ip = LimitadorTaxa(max_tentativas=30, janela_segundos=300)

# Trocar senha (usuário já logado, informando a senha atual): por usuário —
# evita força bruta contra a senha atual a partir de uma sessão/token já
# válido (ex.: dispositivo compartilhado ou deixado aberto).
limitador_trocar_senha = LimitadorTaxa(max_tentativas=8, janela_segundos=300)

# Mitigação genérica de camada 7 (scraping/flood) para toda a API — aplicada
# como middleware em app.main, não por rota. Generoso o bastante para não
# atrapalhar o polling normal do chat (a cada 2.5s) mesmo com várias abas
# abertas, mas baixo o bastante para não ser um "buraco" de bot óbvio.
limitador_global_ip = LimitadorTaxa(max_tentativas=300, janela_segundos=60)
