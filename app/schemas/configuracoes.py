"""Schemas de Configurações do sistema."""

from datetime import time

from pydantic import BaseModel, EmailStr, Field, field_validator


class PrecosConfig(BaseModel):
    setup: float = Field(default=15000, ge=0)
    plataforma_starter: float = Field(default=2000, ge=0)
    plataforma_pro: float = Field(default=4000, ge=0)
    plataforma_max: float = Field(default=6000, ge=0)
    agente_assistente: float = Field(default=1200, ge=0)
    agente_analista: float = Field(default=2400, ge=0)
    agente_especialista: float = Field(default=3600, ge=0)


class AtualizarPrecosRequisicao(PrecosConfig):
    pass


def _validar_horario(valor: str) -> str:
    try:
        time.fromisoformat(valor)
    except ValueError as exc:
        raise ValueError("Use um horário válido no formato HH:MM") from exc
    if len(valor) != 5:
        raise ValueError("Use o formato HH:MM")
    return valor


class UsuariosPerfisConfig(BaseModel):
    descricao_admin: str = Field(
        default="Acesso total: usuários, agentes, financeiro e configurações."
    )
    descricao_operacional: str = Field(
        default="Acesso operacional: dashboard, agentes liberados e chat."
    )
    permitir_auto_cadastro: bool = False


class PoliticasUsoConfig(BaseModel):
    texto: str = Field(
        default=(
            "O uso da plataforma Luxbrain / Luxtia AI deve respeitar a confidencialidade "
            "dos dados da empresa, as políticas internas e a legislação vigente. "
            "É proibido compartilhar credenciais, extrair dados sensíveis sem autorização "
            "ou utilizar os agentes para fins ilícitos."
        )
    )


class RegrasLiberacaoConfig(BaseModel):
    bloquear_usuarios_inativos: bool = True
    exigir_aprovacao_admin: bool = True
    bloquear_acesso_fora_horario: bool = False
    horario_inicio: str = "08:00"
    horario_fim: str = "18:00"
    dias_uteis_apenas: bool = True
    mensagem_bloqueio: str = Field(
        default="Seu acesso está temporariamente bloqueado. Contate o administrador."
    )

    _horarios_validos = field_validator("horario_inicio", "horario_fim")(_validar_horario)


class EmailSmtpConfig(BaseModel):
    """Configuração SMTP + recuperação de senha (senha nunca retornada na leitura)."""

    recuperacao_habilitada: bool = False
    host: str = ""
    porta: int = Field(default=587, ge=1, le=65535)
    usuario: str = ""
    usar_tls: bool = True
    usar_ssl: bool = False
    email_remetente: str = ""
    nome_remetente: str = "Luxbrain"
    senha_configurada: bool = False


class RecaptchaConfig(BaseModel):
    """Google reCAPTCHA v2 (checkbox) no login e no esqueci-senha. A chave
    secreta nunca é retornada na leitura — só um booleano dizendo se já foi
    configurada, mesmo padrão do EmailSmtpConfig."""

    habilitado: bool = False
    site_key: str = ""
    secret_configurada: bool = False


class RedeSocialConfig(BaseModel):
    ativa: bool = False
    url: str = Field(default="", max_length=500)

    @field_validator("url")
    @classmethod
    def validar_url(cls, valor: str) -> str:
        valor = valor.strip()
        if valor and not valor.lower().startswith(("https://", "http://")):
            raise ValueError("A URL deve começar com http:// ou https://")
        return valor


class RedesSociaisConfig(BaseModel):
    facebook: RedeSocialConfig = Field(default_factory=RedeSocialConfig)
    instagram: RedeSocialConfig = Field(default_factory=RedeSocialConfig)
    linkedin: RedeSocialConfig = Field(default_factory=RedeSocialConfig)
    youtube: RedeSocialConfig = Field(default_factory=RedeSocialConfig)
    whatsapp: RedeSocialConfig = Field(default_factory=RedeSocialConfig)


class ConfiguracoesResposta(BaseModel):
    usuarios_perfis: UsuariosPerfisConfig
    politicas_uso: PoliticasUsoConfig
    regras_liberacao: RegrasLiberacaoConfig
    email_smtp: EmailSmtpConfig
    recaptcha: RecaptchaConfig
    redes_sociais: RedesSociaisConfig
    precos: PrecosConfig


class AtualizarUsuariosPerfisRequisicao(BaseModel):
    descricao_admin: str = Field(min_length=1, max_length=2000)
    descricao_operacional: str = Field(min_length=1, max_length=2000)
    permitir_auto_cadastro: bool = False


class AtualizarPoliticasUsoRequisicao(BaseModel):
    texto: str = Field(min_length=1, max_length=20000)


class AtualizarRegrasLiberacaoRequisicao(BaseModel):
    bloquear_usuarios_inativos: bool = True
    exigir_aprovacao_admin: bool = True
    bloquear_acesso_fora_horario: bool = False
    horario_inicio: str = Field(default="08:00", max_length=5)
    horario_fim: str = Field(default="18:00", max_length=5)
    dias_uteis_apenas: bool = True
    mensagem_bloqueio: str = Field(min_length=1, max_length=2000)

    _horarios_validos = field_validator("horario_inicio", "horario_fim")(_validar_horario)


class AtualizarEmailSmtpRequisicao(BaseModel):
    recuperacao_habilitada: bool = False
    host: str = Field(default="", max_length=255)
    porta: int = Field(default=587, ge=1, le=65535)
    usuario: str = Field(default="", max_length=255)
    senha: str = Field(default="", max_length=512)
    usar_tls: bool = True
    usar_ssl: bool = False
    email_remetente: str = Field(default="", max_length=255)
    nome_remetente: str = Field(default="Luxbrain", max_length=120)


class AtualizarRedesSociaisRequisicao(RedesSociaisConfig):
    pass


class AtualizarRecaptchaRequisicao(BaseModel):
    habilitado: bool = False
    site_key: str = Field(default="", max_length=255)
    secret_key: str = Field(default="", max_length=255)


class TestarSmtpRequisicao(BaseModel):
    email_destino: EmailStr


class TestarSmtpResposta(BaseModel):
    sucesso: bool
    mensagem: str
