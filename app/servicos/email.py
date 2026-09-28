"""Envio de e-mail via SMTP (recuperação de senha e teste)."""

from __future__ import annotations

import smtplib
import ssl
from email.message import EmailMessage
from typing import Any


class ErroSmtp(Exception):
    """Falha ao conectar ou enviar via SMTP."""


def _montar_mensagem(
    *,
    remetente_email: str,
    remetente_nome: str,
    destinatario: str,
    assunto: str,
    corpo_texto: str,
    corpo_html: str | None = None,
) -> EmailMessage:
    msg = EmailMessage()
    de = f"{remetente_nome} <{remetente_email}>" if remetente_nome.strip() else remetente_email
    msg["Subject"] = assunto
    msg["From"] = de
    msg["To"] = destinatario
    msg.set_content(corpo_texto)
    if corpo_html:
        msg.add_alternative(corpo_html, subtype="html")
    return msg


def enviar_email_smtp(
    config: dict[str, Any],
    *,
    destinatario: str,
    assunto: str,
    corpo_texto: str,
    corpo_html: str | None = None,
) -> None:
    """
    Envia e-mail usando a configuração SMTP persistida.
    Espera chaves: host, porta, usuario, senha, usar_tls, usar_ssl,
    email_remetente, nome_remetente.
    """
    host = (config.get("host") or "").strip()
    porta = int(config.get("porta") or 587)
    usuario = (config.get("usuario") or "").strip()
    senha = config.get("senha") or ""
    usar_tls = bool(config.get("usar_tls", True))
    usar_ssl = bool(config.get("usar_ssl", False))
    email_remetente = (config.get("email_remetente") or "").strip()
    nome_remetente = (config.get("nome_remetente") or "Luxbrain").strip()

    if not host:
        raise ErroSmtp("Servidor SMTP não configurado (host vazio).")
    if not email_remetente:
        raise ErroSmtp("E-mail remetente não configurado.")
    if not destinatario.strip():
        raise ErroSmtp("Destinatário inválido.")

    mensagem = _montar_mensagem(
        remetente_email=email_remetente,
        remetente_nome=nome_remetente,
        destinatario=destinatario.strip(),
        assunto=assunto,
        corpo_texto=corpo_texto,
        corpo_html=corpo_html,
    )

    contexto = ssl.create_default_context()

    try:
        if usar_ssl:
            with smtplib.SMTP_SSL(host, porta, timeout=30, context=contexto) as servidor:
                if usuario:
                    servidor.login(usuario, senha)
                servidor.send_message(mensagem)
        else:
            with smtplib.SMTP(host, porta, timeout=30) as servidor:
                servidor.ehlo()
                if usar_tls:
                    servidor.starttls(context=contexto)
                    servidor.ehlo()
                if usuario:
                    servidor.login(usuario, senha)
                servidor.send_message(mensagem)
    except ErroSmtp:
        raise
    except Exception as exc:  # noqa: BLE001 — mapear qualquer falha SMTP
        raise ErroSmtp(f"Falha SMTP: {exc}") from exc


def mensagem_recuperacao_senha(*, nome: str, link: str) -> tuple[str, str]:
    """Retorna (texto, html) do e-mail de recuperação."""
    texto = (
        f"Olá{', ' + nome if nome else ''},\n\n"
        "Recebemos uma solicitação para redefinir sua senha no Luxbrain.\n"
        f"Acesse o link abaixo (válido por 2 horas):\n\n{link}\n\n"
        "Se você não solicitou esta alteração, ignore este e-mail.\n\n"
        "— Equipe Luxbrain / Luxtia AI\n"
    )
    html = f"""\
<html>
  <body style="font-family:Segoe UI,Arial,sans-serif;color:#2e2340;line-height:1.5;">
    <p>Olá{', ' + nome if nome else ''},</p>
    <p>Recebemos uma solicitação para redefinir sua senha no <strong>Luxbrain</strong>.</p>
    <p>
      <a href="{link}" style="display:inline-block;padding:10px 18px;background:#2e2340;color:#fff;
         text-decoration:none;border-radius:8px;font-weight:600;">Redefinir senha</a>
    </p>
    <p style="font-size:13px;color:#666;">Ou copie o link:<br/>{link}</p>
    <p style="font-size:13px;color:#666;">O link expira em 2 horas. Se você não solicitou, ignore este e-mail.</p>
    <p style="font-size:12px;color:#999;">— Equipe Luxbrain / Luxtia AI</p>
  </body>
</html>
"""
    return texto, html


def mensagem_teste_smtp() -> tuple[str, str]:
    texto = (
        "Este é um e-mail de teste do Luxbrain.\n"
        "Se você recebeu esta mensagem, a configuração SMTP está funcionando.\n\n"
        "— Equipe Luxbrain / Luxtia AI\n"
    )
    html = """\
<html>
  <body style="font-family:Segoe UI,Arial,sans-serif;color:#2e2340;line-height:1.5;">
    <p>Este é um e-mail de <strong>teste</strong> do Luxbrain.</p>
    <p>Se você recebeu esta mensagem, a configuração SMTP está funcionando.</p>
    <p style="font-size:12px;color:#999;">— Equipe Luxbrain / Luxtia AI</p>
  </body>
</html>
"""
    return texto, html
