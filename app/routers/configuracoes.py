"""Rotas de Configurações do sistema (Admin)."""

import json

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import engine, obter_sessao
from app.dependencias import exigir_admin, exigir_admin_plataforma
from app.models import ConfiguracaoSistema, Usuario
from app.schemas.configuracoes import (
    AtualizarEmailSmtpRequisicao,
    AtualizarPoliticasUsoRequisicao,
    AtualizarPrecosRequisicao,
    AtualizarRecaptchaRequisicao,
    AtualizarRegrasLiberacaoRequisicao,
    AtualizarRedesSociaisRequisicao,
    AtualizarUsuariosPerfisRequisicao,
    ConfiguracoesResposta,
    EmailSmtpConfig,
    PoliticasUsoConfig,
    PrecosConfig,
    RecaptchaConfig,
    RegrasLiberacaoConfig,
    RedesSociaisConfig,
    TestarSmtpRequisicao,
    TestarSmtpResposta,
    UsuariosPerfisConfig,
)
from app.servicos.email import ErroSmtp, enviar_email_smtp, mensagem_teste_smtp

router = APIRouter(prefix="/configuracoes", tags=["configuracoes"])

CHAVE_USUARIOS_PERFIS = "usuarios_perfis"
CHAVE_POLITICAS_USO = "politicas_uso"
CHAVE_REGRAS_LIBERACAO = "regras_liberacao"
CHAVE_EMAIL_SMTP = "email_smtp"
CHAVE_RECAPTCHA = "recaptcha"
CHAVE_REDES_SOCIAIS = "redes_sociais"
CHAVE_PRECOS = "precos"


def garantir_tabela_configuracoes() -> None:
    """Cria a tabela se o banco já existia antes da migration 002."""
    with engine.begin() as conexao:
        conexao.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS configuracoes_sistema (
                  chave TEXT PRIMARY KEY,
                  valor TEXT NOT NULL DEFAULT '',
                  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
                """
            )
        )


def _ler_json(sessao: Session, chave: str) -> dict | None:
    linha = sessao.get(ConfiguracaoSistema, chave)
    if not linha or not linha.valor.strip():
        return None
    try:
        dados = json.loads(linha.valor)
        return dados if isinstance(dados, dict) else None
    except json.JSONDecodeError:
        return None


def _gravar_json(sessao: Session, chave: str, dados: dict) -> None:
    linha = sessao.get(ConfiguracaoSistema, chave)
    payload = json.dumps(dados, ensure_ascii=False)
    if linha:
        linha.valor = payload
    else:
        sessao.add(ConfiguracaoSistema(chave=chave, valor=payload))
    sessao.commit()


def _smtp_para_resposta(raw: dict | None) -> EmailSmtpConfig:
    dados = dict(raw or {})
    senha = str(dados.pop("senha", "") or "")
    dados.pop("senha_configurada", None)
    return EmailSmtpConfig(
        **{
            k: v
            for k, v in dados.items()
            if k
            in {
                "recuperacao_habilitada",
                "host",
                "porta",
                "usuario",
                "usar_tls",
                "usar_ssl",
                "email_remetente",
                "nome_remetente",
            }
        },
        senha_configurada=bool(senha),
    )


def obter_smtp_interno(sessao: Session) -> dict:
    """Config SMTP completa (com senha) para uso interno no envio."""
    raw = _ler_json(sessao, CHAVE_EMAIL_SMTP) or {}
    return {
        "recuperacao_habilitada": bool(raw.get("recuperacao_habilitada", False)),
        "host": str(raw.get("host") or ""),
        "porta": int(raw.get("porta") or 587),
        "usuario": str(raw.get("usuario") or ""),
        "senha": str(raw.get("senha") or ""),
        "usar_tls": bool(raw.get("usar_tls", True)),
        "usar_ssl": bool(raw.get("usar_ssl", False)),
        "email_remetente": str(raw.get("email_remetente") or ""),
        "nome_remetente": str(raw.get("nome_remetente") or "Luxbrain"),
    }


def _recaptcha_para_resposta(raw: dict | None) -> RecaptchaConfig:
    dados = dict(raw or {})
    secret = str(dados.get("secret_key") or "")
    return RecaptchaConfig(
        habilitado=bool(dados.get("habilitado", False)),
        site_key=str(dados.get("site_key") or ""),
        secret_configurada=bool(secret),
    )


def obter_recaptcha_interno(sessao: Session) -> dict:
    """Config completa (com secret) para uso interno na verificação do login/esqueci-senha."""
    raw = _ler_json(sessao, CHAVE_RECAPTCHA) or {}
    return {
        "habilitado": bool(raw.get("habilitado", False)),
        "site_key": str(raw.get("site_key") or ""),
        "secret_key": str(raw.get("secret_key") or ""),
    }


def obter_configuracoes_completas(sessao: Session) -> ConfiguracoesResposta:
    usuarios_raw = _ler_json(sessao, CHAVE_USUARIOS_PERFIS)
    politicas_raw = _ler_json(sessao, CHAVE_POLITICAS_USO)
    regras_raw = _ler_json(sessao, CHAVE_REGRAS_LIBERACAO)
    smtp_raw = _ler_json(sessao, CHAVE_EMAIL_SMTP)
    recaptcha_raw = _ler_json(sessao, CHAVE_RECAPTCHA)
    redes_raw = _ler_json(sessao, CHAVE_REDES_SOCIAIS)
    precos_raw = _ler_json(sessao, CHAVE_PRECOS)

    return ConfiguracoesResposta(
        usuarios_perfis=UsuariosPerfisConfig(**(usuarios_raw or {})),
        politicas_uso=PoliticasUsoConfig(**(politicas_raw or {})),
        regras_liberacao=RegrasLiberacaoConfig(**(regras_raw or {})),
        email_smtp=_smtp_para_resposta(smtp_raw),
        recaptcha=_recaptcha_para_resposta(recaptcha_raw),
        redes_sociais=RedesSociaisConfig(**(redes_raw or {})),
        precos=PrecosConfig(**(precos_raw or {})),
    )


@router.get("/publicas/redes-sociais", response_model=RedesSociaisConfig)
def obter_redes_sociais_publicas(
    sessao: Session = Depends(obter_sessao),
) -> RedesSociaisConfig:
    """Expõe somente os links destinados à página pública de login."""
    return RedesSociaisConfig(**(_ler_json(sessao, CHAVE_REDES_SOCIAIS) or {}))


@router.get("/publicas/recaptcha", response_model=RecaptchaConfig)
def obter_recaptcha_publico(
    sessao: Session = Depends(obter_sessao),
) -> RecaptchaConfig:
    """Expõe só o necessário pro widget renderizar nas telas de login e
    esqueci-senha (habilitado + site key — a site key é pública por natureza,
    é a mesma que vai no HTML do navegador; a secret nunca sai daqui)."""
    return _recaptcha_para_resposta(_ler_json(sessao, CHAVE_RECAPTCHA))


def obter_precos(sessao: Session) -> PrecosConfig:
    return PrecosConfig(**(_ler_json(sessao, CHAVE_PRECOS) or {}))


@router.get("/precos", response_model=PrecosConfig)
def listar_precos(
    _: Usuario = Depends(exigir_admin),
    sessao: Session = Depends(obter_sessao),
) -> PrecosConfig:
    return obter_precos(sessao)


def obter_regras_liberacao(sessao: Session) -> RegrasLiberacaoConfig:
    return RegrasLiberacaoConfig(**(_ler_json(sessao, CHAVE_REGRAS_LIBERACAO) or {}))


@router.get("/regras-liberacao", response_model=RegrasLiberacaoConfig)
def listar_regras_liberacao(
    _: Usuario = Depends(exigir_admin),
    sessao: Session = Depends(obter_sessao),
) -> RegrasLiberacaoConfig:
    """Leitura das regras de liberação para Admins de empresa (ex.: página de Governança).

    A gravação (PUT /regras-liberacao) e o restante de /configuracoes continuam
    restritos ao administrador da plataforma — este GET expõe só o que a
    Governança de cada empresa precisa ler.
    """
    return obter_regras_liberacao(sessao)


@router.put("/precos", response_model=PrecosConfig)
def atualizar_precos(
    dados: AtualizarPrecosRequisicao,
    _: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> PrecosConfig:
    config = PrecosConfig.model_validate(dados.model_dump())
    _gravar_json(sessao, CHAVE_PRECOS, config.model_dump())
    return config


@router.get("", response_model=ConfiguracoesResposta)
def obter_configuracoes(
    _: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> ConfiguracoesResposta:
    return obter_configuracoes_completas(sessao)


@router.put("/usuarios-perfis", response_model=UsuariosPerfisConfig)
def atualizar_usuarios_perfis(
    dados: AtualizarUsuariosPerfisRequisicao,
    _: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> UsuariosPerfisConfig:
    config = UsuariosPerfisConfig.model_validate(dados.model_dump())
    _gravar_json(sessao, CHAVE_USUARIOS_PERFIS, config.model_dump())
    return config


@router.put("/politicas-uso", response_model=PoliticasUsoConfig)
def atualizar_politicas_uso(
    dados: AtualizarPoliticasUsoRequisicao,
    _: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> PoliticasUsoConfig:
    config = PoliticasUsoConfig.model_validate(dados.model_dump())
    _gravar_json(sessao, CHAVE_POLITICAS_USO, config.model_dump())
    return config


@router.put("/regras-liberacao", response_model=RegrasLiberacaoConfig)
def atualizar_regras_liberacao(
    dados: AtualizarRegrasLiberacaoRequisicao,
    _: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> RegrasLiberacaoConfig:
    config = RegrasLiberacaoConfig.model_validate(dados.model_dump())
    _gravar_json(sessao, CHAVE_REGRAS_LIBERACAO, config.model_dump())
    return config


@router.put("/redes-sociais", response_model=RedesSociaisConfig)
def atualizar_redes_sociais(
    dados: AtualizarRedesSociaisRequisicao,
    _: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> RedesSociaisConfig:
    config = RedesSociaisConfig.model_validate(dados.model_dump())
    _gravar_json(sessao, CHAVE_REDES_SOCIAIS, config.model_dump())
    return config


@router.put("/email-smtp", response_model=EmailSmtpConfig)
def atualizar_email_smtp(
    dados: AtualizarEmailSmtpRequisicao,
    _: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> EmailSmtpConfig:
    atual = _ler_json(sessao, CHAVE_EMAIL_SMTP) or {}
    senha_atual = str(atual.get("senha") or "")
    nova_senha = dados.senha.strip() if dados.senha else ""
    senha_final = nova_senha if nova_senha else senha_atual

    if dados.recuperacao_habilitada:
        if not dados.host.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Informe o host SMTP para habilitar a recuperação.",
            )
        if not dados.email_remetente.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Informe o e-mail remetente para habilitar a recuperação.",
            )
        if not senha_final and dados.usuario.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Informe a senha SMTP (ou mantenha a já salva).",
            )

    payload = {
        "recuperacao_habilitada": dados.recuperacao_habilitada,
        "host": dados.host.strip(),
        "porta": dados.porta,
        "usuario": dados.usuario.strip(),
        "senha": senha_final,
        "usar_tls": dados.usar_tls,
        "usar_ssl": dados.usar_ssl,
        "email_remetente": dados.email_remetente.strip(),
        "nome_remetente": dados.nome_remetente.strip() or "Luxbrain",
    }
    _gravar_json(sessao, CHAVE_EMAIL_SMTP, payload)
    return _smtp_para_resposta(payload)


@router.put("/recaptcha", response_model=RecaptchaConfig)
def atualizar_recaptcha(
    dados: AtualizarRecaptchaRequisicao,
    _: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> RecaptchaConfig:
    atual = _ler_json(sessao, CHAVE_RECAPTCHA) or {}
    secret_atual = str(atual.get("secret_key") or "")
    nova_secret = dados.secret_key.strip() if dados.secret_key else ""
    secret_final = nova_secret if nova_secret else secret_atual

    if dados.habilitado:
        if not dados.site_key.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Informe a chave do site (site key) para habilitar o reCAPTCHA.",
            )
        if not secret_final:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Informe a chave secreta (ou mantenha a já salva) para habilitar o reCAPTCHA.",
            )

    payload = {
        "habilitado": dados.habilitado,
        "site_key": dados.site_key.strip(),
        "secret_key": secret_final,
    }
    _gravar_json(sessao, CHAVE_RECAPTCHA, payload)
    return _recaptcha_para_resposta(payload)


@router.post("/testar-smtp", response_model=TestarSmtpResposta)
def testar_smtp(
    dados: TestarSmtpRequisicao,
    _: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> TestarSmtpResposta:
    smtp = obter_smtp_interno(sessao)
    if not smtp.get("host"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Salve a configuração SMTP antes de testar.",
        )
    texto, html = mensagem_teste_smtp()
    try:
        enviar_email_smtp(
            smtp,
            destinatario=str(dados.email_destino),
            assunto="Luxbrain — teste de SMTP",
            corpo_texto=texto,
            corpo_html=html,
        )
    except ErroSmtp as exc:
        return TestarSmtpResposta(sucesso=False, mensagem=str(exc))
    return TestarSmtpResposta(
        sucesso=True,
        mensagem=f"E-mail de teste enviado para {dados.email_destino}.",
    )
