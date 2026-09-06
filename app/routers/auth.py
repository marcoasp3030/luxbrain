"""Rotas de autenticação."""

import secrets
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.config import obter_configuracoes
from app.database import engine, obter_sessao
from app.dependencias import obter_usuario_atual
from app.models import Usuario
from app.routers.configuracoes import obter_recaptcha_interno, obter_smtp_interno
from app.schemas.auth import (
    AceitarPoliticaResposta,
    EsqueciSenhaRequisicao,
    LoginRequisicao,
    MensagemResposta,
    PoliticaUsoResposta,
    RedefinirSenhaRequisicao,
    TokenResposta,
    UsuarioResposta,
)
from app.seguranca import criar_token_acesso, gerar_hash_senha, verificar_senha
from app.servicos.email import ErroSmtp, enviar_email_smtp, mensagem_recuperacao_senha
from app.servicos.politica_uso import (
    hash_politica,
    obter_texto_politica_vigente,
    usuario_precisa_aceitar_politica,
)
from app.servicos.rate_limit import (
    limitador_esqueci_senha_email,
    limitador_esqueci_senha_ip,
    limitador_login_email,
    limitador_login_ip,
    limitador_redefinir_senha_ip,
    obter_ip_cliente,
)
from app.servicos.recaptcha import ErroRecaptcha, verificar_recaptcha
from app.servicos.regras_acesso import motivo_bloqueio_login

router = APIRouter(prefix="/auth", tags=["autenticacao"])


def _validar_recaptcha_se_habilitado(sessao: Session, token: str | None, ip_cliente: str) -> None:
    """Bloqueia com 400 se o reCAPTCHA estiver habilitado e o token vier
    ausente/inválido. Se o Google estiver inacessível (rede/timeout), deixa
    passar — não faz sentido essa camada extra virar motivo de ninguém
    conseguir logar na plataforma; o rate limiting por IP/e-mail continua
    valendo de qualquer forma."""
    recaptcha = obter_recaptcha_interno(sessao)
    if not recaptcha["habilitado"]:
        return
    try:
        valido = verificar_recaptcha(recaptcha["secret_key"], token or "", ip_cliente)
    except ErroRecaptcha as exc:
        print(f"[auth] reCAPTCHA indisponível, deixando passar desta vez: {exc}")
        return
    if not valido:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Verificação reCAPTCHA inválida ou expirada")


def garantir_colunas_aceite_politica() -> None:
    """Garante colunas de aceite em bancos já existentes."""
    with engine.begin() as conexao:
        conexao.execute(
            text("ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS politica_hash_aceita TEXT")
        )
        conexao.execute(
            text("ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS politica_aceita_em TIMESTAMPTZ")
        )


def garantir_coluna_senha_alterada_em() -> None:
    """Garante a coluna usada para invalidar tokens JWT após troca de senha."""
    with engine.begin() as conexao:
        conexao.execute(
            text("ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS senha_alterada_em TIMESTAMPTZ")
        )


def _senha_forte(senha: str) -> bool:
    if len(senha) < 8 or len(senha) > 128:
        return False
    tem_letra = any(c.isalpha() for c in senha)
    tem_numero = any(c.isdigit() for c in senha)
    return tem_letra and tem_numero


def _usuario_resposta(usuario: Usuario, sessao: Session) -> UsuarioResposta:
    config = obter_configuracoes()
    base = UsuarioResposta.model_validate(usuario)
    return base.model_copy(
        update={
            "empresa_nome": usuario.empresa.nome if usuario.empresa else None,
            "precisa_aceitar_politica": usuario_precisa_aceitar_politica(usuario, sessao),
            "politica_aceita_em": getattr(usuario, "politica_aceita_em", None),
            "admin_plataforma": usuario.papel == "Admin" and usuario.email.lower() == config.admin_email.strip().lower(),
        }
    )


@router.post("/login", response_model=TokenResposta)
def login(dados: LoginRequisicao, request: Request, sessao: Session = Depends(obter_sessao)) -> TokenResposta:
    email = dados.email.strip().lower()
    # Por IP (força bruta de um único atacante contra várias contas) e por
    # e-mail alvo (ataque distribuído/botnet contra UMA conta) — os dois
    # verificados antes de tocar o banco.
    ip_cliente = obter_ip_cliente(request)
    limitador_login_ip.verificar(f"ip:{ip_cliente}")
    limitador_login_email.verificar(f"email:{email}")
    _validar_recaptcha_se_habilitado(sessao, dados.recaptcha_token, ip_cliente)
    usuario = sessao.scalar(select(Usuario).where(Usuario.email == email))
    if not usuario or not verificar_senha(dados.senha, usuario.senha_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Email ou senha inválidos")
    if not usuario.empresa or usuario.empresa.status != "Ativa":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Empresa inativa")
    motivo_bloqueio = motivo_bloqueio_login(usuario, sessao)
    if motivo_bloqueio:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=motivo_bloqueio)

    token = criar_token_acesso(
        {
            "sub": str(usuario.id),
            "email": usuario.email,
            "papel": usuario.papel,
            "empresa_id": str(usuario.empresa_id),
            # Snapshot da última troca de senha: se a senha for trocada depois
            # (ex.: conta comprometida), este token some junto — ver
            # app.dependencias.obter_usuario_atual.
            "pwd_ts": int(usuario.senha_alterada_em.timestamp()) if usuario.senha_alterada_em else None,
        }
    )
    return TokenResposta(access_token=token, usuario=_usuario_resposta(usuario, sessao))


@router.get("/eu", response_model=UsuarioResposta)
def usuario_atual(
    usuario: Usuario = Depends(obter_usuario_atual),
    sessao: Session = Depends(obter_sessao),
) -> UsuarioResposta:
    return _usuario_resposta(usuario, sessao)


@router.get("/politica-uso", response_model=PoliticaUsoResposta)
def obter_politica_uso(
    usuario: Usuario = Depends(obter_usuario_atual),
    sessao: Session = Depends(obter_sessao),
) -> PoliticaUsoResposta:
    texto = obter_texto_politica_vigente(sessao)
    return PoliticaUsoResposta(
        texto=texto,
        hash=hash_politica(texto),
        precisa_aceitar=usuario_precisa_aceitar_politica(usuario, sessao),
        politica_aceita_em=getattr(usuario, "politica_aceita_em", None),
    )


@router.post("/aceitar-politica", response_model=AceitarPoliticaResposta)
def aceitar_politica(
    usuario: Usuario = Depends(obter_usuario_atual),
    sessao: Session = Depends(obter_sessao),
) -> AceitarPoliticaResposta:
    config = obter_configuracoes()
    texto = obter_texto_politica_vigente(sessao)
    hash_atual = hash_politica(texto)
    agora = datetime.now(ZoneInfo(config.fuso_horario))

    usuario.politica_hash_aceita = hash_atual
    usuario.politica_aceita_em = agora
    sessao.commit()
    sessao.refresh(usuario)

    return AceitarPoliticaResposta(
        mensagem="Política de uso aceita com sucesso.",
        politica_aceita_em=agora,
        hash=hash_atual,
    )


@router.post("/esqueci-senha", response_model=MensagemResposta)
def esqueci_senha(
    dados: EsqueciSenhaRequisicao, request: Request, sessao: Session = Depends(obter_sessao)
) -> MensagemResposta:
    """Gera token de redefinição e envia por e-mail quando SMTP estiver habilitado."""
    config = obter_configuracoes()
    email = dados.email.strip().lower()
    ip_cliente = obter_ip_cliente(request)
    limitador_esqueci_senha_ip.verificar(f"ip:{ip_cliente}")
    limitador_esqueci_senha_email.verificar(f"email:{email}")
    _validar_recaptcha_se_habilitado(sessao, dados.recaptcha_token, ip_cliente)
    usuario = sessao.scalar(select(Usuario).where(Usuario.email == email))
    # Resposta genérica para não enumerar emails
    mensagem_ok = "Se o email existir, enviamos instruções para redefinir a senha."
    if not usuario:
        return MensagemResposta(mensagem=mensagem_ok)

    token = secrets.token_urlsafe(32)
    expira = datetime.now(ZoneInfo(config.fuso_horario)) + timedelta(hours=2)
    sessao.execute(
        text(
            """
            INSERT INTO tokens_redefinicao_senha (usuario_id, token, expira_em)
            VALUES (:usuario_id, :token, :expira_em)
            """
        ),
        {"usuario_id": str(usuario.id), "token": token, "expira_em": expira},
    )
    sessao.commit()

    link = f"{config.url_publica.rstrip('/')}/redefinir-senha?token={token}"
    smtp = obter_smtp_interno(sessao)

    if smtp.get("recuperacao_habilitada"):
        texto, html = mensagem_recuperacao_senha(nome=usuario.nome_completo or "", link=link)
        try:
            enviar_email_smtp(
                smtp,
                destinatario=email,
                assunto="Luxbrain — redefinição de senha",
                corpo_texto=texto,
                corpo_html=html,
            )
        except ErroSmtp as exc:
            # Nunca logar `link`/`token`: sozinho ele permite trocar a senha de
            # qualquer conta por até 2h (POST /auth/redefinir-senha só pede o
            # token). Quem tiver acesso ao log do container não pode virar um
            # caminho de account takeover.
            print(f"[esqueci-senha] falha ao enviar e-mail para {email}: {exc}")
    else:
        print(f"[esqueci-senha] recuperação por e-mail desabilitada; nenhum link foi enviado para {email}.")

    return MensagemResposta(mensagem=mensagem_ok)


@router.post("/redefinir-senha", response_model=MensagemResposta)
def redefinir_senha(
    dados: RedefinirSenhaRequisicao, request: Request, sessao: Session = Depends(obter_sessao)
) -> MensagemResposta:
    # O token tem 256 bits de entropia — inviável de adivinhar por força
    # bruta mesmo sem limite — mas um teto por IP evita flood/automação
    # grosseira contra o endpoint.
    limitador_redefinir_senha_ip.verificar(f"ip:{obter_ip_cliente(request)}")
    if not _senha_forte(dados.nova_senha):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Senha fraca. Use 8+ caracteres com letras e números.",
        )

    config = obter_configuracoes()
    agora = datetime.now(ZoneInfo(config.fuso_horario))
    linha = sessao.execute(
        text(
            """
            SELECT id, usuario_id, expira_em, usado_em
            FROM tokens_redefinicao_senha
            WHERE token = :token
            LIMIT 1
            """
        ),
        {"token": dados.token},
    ).mappings().first()

    if not linha or linha["usado_em"] is not None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Token inválido ou já utilizado")

    expira_em = linha["expira_em"]
    if getattr(expira_em, "tzinfo", None) is None:
        expira_em = expira_em.replace(tzinfo=ZoneInfo(config.fuso_horario))
    if expira_em < agora:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Token expirado")

    usuario = sessao.get(Usuario, linha["usuario_id"])
    if not usuario:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Token inválido")

    usuario.senha_hash = gerar_hash_senha(dados.nova_senha)
    usuario.senha_alterada_em = agora
    sessao.execute(
        text("UPDATE tokens_redefinicao_senha SET usado_em = :agora WHERE id = :id"),
        {"agora": agora, "id": str(linha["id"])},
    )
    sessao.commit()
    return MensagemResposta(mensagem="Senha redefinida com sucesso. Faça login novamente.")
