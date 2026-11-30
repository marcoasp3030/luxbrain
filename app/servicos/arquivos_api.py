"""API de armazenamento de arquivos (POST /api/files/upload) — tokens próprios,
validação de formato e gravação em disco.

Isolado de propósito do resto da plataforma:
- Os tokens daqui NÃO são JWT e não passam por app.dependencias — só valem
  para a API de arquivos (escopo `arquivos:upload`). Um token destes enviado
  a qualquer outra rota cai em `decodificar_token` e é recusado como inválido.
- Só o hash SHA-256 do token vai para o banco. SHA-256 simples (sem bcrypt)
  é suficiente porque o token tem 256 bits de entropia gerados por `secrets`
  — não há o que adivinhar por dicionário, e o hash precisa ser indexável
  para localizar o token em O(1) a cada requisição.
- Diretório próprio (ARQUIVOS_DIRETORIO, padrão /app/data/luxbrain_files),
  separado de áudios/anexos do chat; nada aqui lê, move ou apaga arquivos de
  outros módulos.
"""

import hashlib
import hmac
import io
import json
import os
import secrets
import uuid
import zipfile
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Callable

import filetype
from sqlalchemy import BigInteger, DateTime, ForeignKey, Text, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.config import obter_configuracoes
from app.database import Base, engine

ESCOPO_UPLOAD = "arquivos:upload"
PREFIXO_TOKEN = "lbf_"
# Quantos caracteres do início do token ficam visíveis na listagem (inclui o
# "lbf_") — o bastante para o usuário reconhecer qual token é qual, longe de
# ser suficiente para reconstruí-lo.
TAMANHO_PREFIXO_VISIVEL = 12


class TokenApiArquivos(Base):
    __tablename__ = "tokens_api_arquivos"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    empresa_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("empresas.id"), nullable=False)
    nome: Mapped[str] = mapped_column(Text, nullable=False)
    prefixo: Mapped[str] = mapped_column(Text, nullable=False)
    token_hash: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    escopo: Mapped[str] = mapped_column(Text, nullable=False, default=ESCOPO_UPLOAD)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="ativo")
    criado_por: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("usuarios.id"))
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    revogado_por: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("usuarios.id"))
    revogado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ultimo_uso_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ArquivoApi(Base):
    __tablename__ = "arquivos_api"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    empresa_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("empresas.id"), nullable=False)
    token_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("tokens_api_arquivos.id"))
    nome_original: Mapped[str] = mapped_column(Text, nullable=False)
    nome_armazenado: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    caminho_absoluto: Mapped[str] = mapped_column(Text, nullable=False)
    mime_type: Mapped[str] = mapped_column(Text, nullable=False)
    tamanho: Mapped[int] = mapped_column(BigInteger, nullable=False)
    sha256: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="armazenado")
    # Chave do link permanente de download (ver url_download).
    chave_acesso: Mapped[str] = mapped_column(Text, nullable=False, default=lambda: gerar_chave_acesso())
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


def garantir_estrutura_arquivos_api() -> None:
    """Cria as tabelas da API de arquivos (idempotente, mesmo padrão dos
    outros `garantir_*` chamados no boot — ver app/main.py). Só tabelas novas;
    nenhuma tabela existente é alterada."""
    statements = [
        """CREATE TABLE IF NOT EXISTS tokens_api_arquivos (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
            nome TEXT NOT NULL,
            prefixo TEXT NOT NULL,
            token_hash TEXT NOT NULL UNIQUE,
            escopo TEXT NOT NULL DEFAULT 'arquivos:upload',
            status TEXT NOT NULL DEFAULT 'ativo',
            criado_por UUID REFERENCES usuarios(id) ON DELETE SET NULL,
            criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            revogado_por UUID REFERENCES usuarios(id) ON DELETE SET NULL,
            revogado_em TIMESTAMPTZ,
            ultimo_uso_em TIMESTAMPTZ,
            CONSTRAINT ck_tokens_api_arquivos_status CHECK (status IN ('ativo', 'revogado'))
        )""",
        """CREATE INDEX IF NOT EXISTS idx_tokens_api_arquivos_empresa_criado
            ON tokens_api_arquivos (empresa_id, criado_em DESC)""",
        """CREATE TABLE IF NOT EXISTS arquivos_api (
            id UUID PRIMARY KEY,
            empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
            token_id UUID REFERENCES tokens_api_arquivos(id) ON DELETE SET NULL,
            nome_original TEXT NOT NULL,
            nome_armazenado TEXT NOT NULL UNIQUE,
            caminho_absoluto TEXT NOT NULL,
            mime_type TEXT NOT NULL,
            tamanho BIGINT NOT NULL,
            sha256 TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'armazenado',
            criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )""",
        """CREATE INDEX IF NOT EXISTS idx_arquivos_api_empresa_criado
            ON arquivos_api (empresa_id, criado_em DESC)""",
        # Link permanente: coluna adicionada depois da tabela; arquivos já
        # existentes recebem chave aleatória (2 UUIDv4 = 244 bits).
        "ALTER TABLE arquivos_api ADD COLUMN IF NOT EXISTS chave_acesso TEXT",
        """UPDATE arquivos_api
            SET chave_acesso = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
            WHERE chave_acesso IS NULL""",
        "ALTER TABLE arquivos_api ALTER COLUMN chave_acesso SET NOT NULL",
    ]
    with engine.begin() as conexao:
        for sql in statements:
            conexao.execute(text(sql))


# ---------------------------------------------------------------- tokens


def gerar_token() -> str:
    """Token opaco, 256 bits de `secrets` (CSPRNG)."""
    return PREFIXO_TOKEN + secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def hash_confere(token: str, hash_salvo: str) -> bool:
    return hmac.compare_digest(hash_token(token), hash_salvo)


def prefixo_visivel(token: str) -> str:
    return token[:TAMANHO_PREFIXO_VISIVEL]


# ---------------------------------------------------- formatos permitidos


def _magic(*extensoes: str) -> Callable[[bytes], bool]:
    def validar(conteudo: bytes) -> bool:
        detectado = filetype.guess(conteudo)
        return detectado is not None and detectado.extension in extensoes
    return validar


_OLE_MAGIC = bytes.fromhex("D0CF11E0A1B11AE1")


def _ole(conteudo: bytes) -> bool:
    """DOC/XLS legados (Compound File Binary)."""
    return conteudo.startswith(_OLE_MAGIC)


def _ooxml(parte_obrigatoria: str) -> Callable[[bytes], bool]:
    """DOCX/XLSX são ZIP; confere a assinatura e a presença da parte que
    caracteriza o tipo (só lê o índice do ZIP, não extrai nada)."""
    def validar(conteudo: bytes) -> bool:
        if not conteudo.startswith(b"PK\x03\x04"):
            return False
        try:
            with zipfile.ZipFile(io.BytesIO(conteudo)) as arquivo_zip:
                nomes = set(arquivo_zip.namelist())
        except (zipfile.BadZipFile, ValueError):
            return False
        return "[Content_Types].xml" in nomes and parte_obrigatoria in nomes
    return validar


def _texto(conteudo: bytes) -> bool:
    """TXT/CSV: texto UTF-8 sem byte nulo e que não seja um binário conhecido."""
    if b"\x00" in conteudo or filetype.guess(conteudo) is not None:
        return False
    try:
        conteudo.decode("utf-8")
    except UnicodeDecodeError:
        return False
    return True


def _json(conteudo: bytes) -> bool:
    if not _texto(conteudo):
        return False
    try:
        json.loads(conteudo.decode("utf-8-sig"))
    except ValueError:
        return False
    return True


@dataclass(frozen=True)
class Formato:
    mime_type: str
    validar: Callable[[bytes], bool]


# Registro ÚNICO dos formatos que a API sabe validar. Para habilitar menos
# formatos, use ARQUIVOS_EXTENSOES_PERMITIDAS (subconjunto destes). Para
# habilitar um formato novo, ele precisa entrar AQUI com um validador de
# conteúdo real — de propósito não há como liberar uma extensão só por
# configuração, sem conferir os bytes.
FORMATOS_SUPORTADOS: dict[str, Formato] = {
    ".pdf": Formato("application/pdf", _magic("pdf")),
    ".png": Formato("image/png", _magic("png")),
    ".jpg": Formato("image/jpeg", _magic("jpg")),
    ".jpeg": Formato("image/jpeg", _magic("jpg")),
    ".webp": Formato("image/webp", _magic("webp")),
    ".txt": Formato("text/plain", _texto),
    ".csv": Formato("text/csv", _texto),
    ".json": Formato("application/json", _json),
    ".doc": Formato("application/msword", _ole),
    ".xls": Formato("application/vnd.ms-excel", _ole),
    ".docx": Formato(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        _ooxml("word/document.xml"),
    ),
    ".xlsx": Formato(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        _ooxml("xl/workbook.xml"),
    ),
}


def extensoes_permitidas() -> dict[str, Formato]:
    config = obter_configuracoes()
    pedidas = {
        f".{ext.strip().lower().lstrip('.')}"
        for ext in config.arquivos_extensoes_permitidas.split(",")
        if ext.strip()
    }
    if not pedidas:
        return dict(FORMATOS_SUPORTADOS)
    return {ext: fmt for ext, fmt in FORMATOS_SUPORTADOS.items() if ext in pedidas}


class FormatoNaoPermitido(Exception):
    pass


def validar_conteudo(nome_original: str, conteudo: bytes) -> tuple[str, Formato]:
    """Devolve (extensão, formato) se a extensão é permitida E os bytes reais
    batem com ela. O Content-Type enviado pelo cliente é ignorado de
    propósito — é só um header, forjável."""
    extensao = Path(nome_original).suffix.lower()
    formato = extensoes_permitidas().get(extensao)
    if formato is None:
        raise FormatoNaoPermitido("Formato de arquivo não permitido.")
    if not formato.validar(conteudo):
        raise FormatoNaoPermitido("O conteúdo do arquivo não corresponde à extensão informada.")
    return extensao, formato


def nome_original_seguro(nome: str | None) -> str:
    """Nome original tratado só como metadado: sem diretórios (nem `/` nem
    `\\`), sem caracteres de controle, tamanho limitado. Nunca é usado para
    montar o caminho físico."""
    base = (nome or "").replace("\\", "/").split("/")[-1]
    base = "".join(ch for ch in base if ch.isprintable() and ch not in '<>:"|?*').strip(" .")
    if not base:
        base = "arquivo"
    if len(base) > 200:
        raiz, ext = os.path.splitext(base)
        base = raiz[: 200 - len(ext)] + ext
    return base


# ------------------------------------------------- link de download


def gerar_chave_acesso() -> str:
    """Chave aleatória por arquivo (256 bits, CSPRNG) do link permanente.
    Fica no banco, e não derivada de um segredo da aplicação, de propósito:
    o link precisa valer por anos e não pode quebrar se JWT_SECRET/segredos
    forem trocados. Revogar um link = trocar a chave daquele arquivo."""
    return secrets.token_urlsafe(32)


def url_download(arquivo_id: uuid.UUID, chave_acesso: str) -> str:
    """URL absoluta permanente (abre direto no navegador, sem token)."""
    base = obter_configuracoes().url_publica.rstrip("/")
    return f"{base}/api/files/{arquivo_id}/download?key={chave_acesso}"


def chave_acesso_confere(chave_informada: str, chave_salva: str) -> bool:
    return hmac.compare_digest(chave_informada.encode("utf-8"), chave_salva.encode("utf-8"))


# ------------------------------------------------------------- disco


def diretorio_base() -> Path:
    return Path(obter_configuracoes().arquivos_diretorio).resolve()


def caminho_no_host(caminho: Path) -> str | None:
    """Mesmo arquivo visto pelo host do Docker, se ARQUIVOS_DIRETORIO_HOST
    estiver configurado (o processo da API enxerga /app/data/...; no
    servidor o mesmo arquivo fica no diretório montado em ./data)."""
    host = obter_configuracoes().arquivos_diretorio_host.strip()
    if not host:
        return None
    return str(Path(host) / caminho.relative_to(diretorio_base()))


def gravar_arquivo(empresa_id: str, extensao: str, conteudo: bytes) -> tuple[uuid.UUID, Path]:
    """Grava com nome interno único (UUID4) dentro de
    `{base}/{empresa_id}/`. O_EXCL garante que nunca sobrescreve: se o nome
    já existir, a gravação falha em vez de substituir. Em erro no meio da
    escrita, remove o arquivo parcial."""
    base = diretorio_base()
    arquivo_id = uuid.uuid4()
    pasta = (base / str(uuid.UUID(empresa_id))).resolve()
    destino = (pasta / f"{arquivo_id.hex}{extensao}").resolve()
    if not destino.is_relative_to(base):
        raise PermissionError("Destino fora do diretório autorizado.")
    pasta.mkdir(mode=0o750, parents=True, exist_ok=True)
    fd = os.open(destino, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0), 0o640)
    try:
        with os.fdopen(fd, "wb") as saida:
            saida.write(conteudo)
            saida.flush()
            os.fsync(saida.fileno())
    except BaseException:
        destino.unlink(missing_ok=True)
        raise
    return arquivo_id, destino


def remover_arquivo(caminho: Path) -> None:
    """Compensação: só remove se estiver dentro do diretório da API de arquivos."""
    alvo = caminho.resolve()
    if alvo.is_relative_to(diretorio_base()):
        alvo.unlink(missing_ok=True)
