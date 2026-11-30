"""API de armazenamento de arquivos + gerenciamento dos tokens dela.

- `POST /api/files/upload`: autenticada SÓ pelos tokens próprios da API de
  arquivos (não aceita JWT de sessão, e o token daqui não é aceito em
  nenhuma outra rota). O token é validado antes de qualquer byte do corpo
  ser lido. A resposta traz `download_url` (link permanente).
- `GET /api/files/{id}/download?key=...`: sem token — vale só com a chave
  de acesso do arquivo, para abrir direto no navegador. Não expira.
- `GET /api/files/{id}/link`: consulta o link do arquivo (token da API de
  arquivos, só arquivos da mesma empresa do token).
- `/api/configuracoes/tokens-arquivos`: criação/listagem/revogação, mesma
  permissão das demais abas de Configurações (`exigir_admin_plataforma`).

Ver app/servicos/arquivos_api.py e docs/api-arquivos.md.
"""

import asyncio
import hashlib
from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import FileResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from starlette.datastructures import UploadFile
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.config import obter_configuracoes
from app.database import obter_sessao
from app.dependencias import exigir_admin_plataforma
from app.models import Empresa, Usuario
from app.schemas.arquivos_api import (
    ArquivoArmazenado,
    CriarTokenArquivosRequisicao,
    LinkDownloadResposta,
    TokenArquivosCriadoResposta,
    TokenArquivosResposta,
    UploadArquivoResposta,
)
from app.servicos.arquivos_api import (
    ESCOPO_UPLOAD,
    PREFIXO_TOKEN,
    ArquivoApi,
    FormatoNaoPermitido,
    TokenApiArquivos,
    caminho_no_host,
    chave_acesso_confere,
    diretorio_base,
    gerar_token,
    gravar_arquivo,
    hash_confere,
    hash_token,
    nome_original_seguro,
    prefixo_visivel,
    remover_arquivo,
    url_download,
    validar_conteudo,
)
from app.servicos.rate_limit import LimitadorTaxa, obter_ip_cliente

router = APIRouter(prefix="/files", tags=["arquivos"])
router_tokens = APIRouter(prefix="/configuracoes/tokens-arquivos", tags=["configuracoes"])

# Por token válido: teto de uploads. Por IP: teto de tentativas com token
# ausente/inválido (o token tem 256 bits — o limite é contra flood no banco,
# não contra adivinhação).
limitador_upload_token = LimitadorTaxa(max_tentativas=60, janela_segundos=60)
limitador_falha_auth_ip = LimitadorTaxa(max_tentativas=20, janela_segundos=300)

# Tipos que o navegador exibe em vez de baixar. Só formatos já validados
# por conteúdo no upload (nunca HTML/SVG), servidos com nosniff.
_TIPOS_INLINE = {"application/pdf", "image/png", "image/jpeg", "image/webp", "text/plain", "text/csv", "application/json"}

# Folga sobre o limite do arquivo para os cabeçalhos do multipart (boundary,
# Content-Disposition, nome do arquivo).
_FOLGA_MULTIPART_BYTES = 64 * 1024


def _log(evento: str, **campos: object) -> None:
    """Auditoria em stdout (docker logs), mesmo estilo do resto da API.
    Nunca recebe o valor do token — só id/prefixo."""
    detalhes = " ".join(f"{chave}={valor}" for chave, valor in campos.items())
    print(f"[arquivos] {evento} {detalhes}".rstrip())


def _nao_autorizado(request: Request, motivo: str, detalhe: str, **campos: object) -> HTTPException:
    ip = obter_ip_cliente(request)
    _log("auth_recusada", motivo=motivo, ip=ip, **campos)
    limitador_falha_auth_ip.verificar(f"ip:{ip}")
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detalhe,
        headers={"WWW-Authenticate": "Bearer"},
    )


def autenticar_token_arquivos(request: Request, sessao: Session) -> TokenApiArquivos:
    esquema, _, valor = request.headers.get("authorization", "").partition(" ")
    valor = valor.strip()
    if esquema.lower() != "bearer" or not valor:
        raise _nao_autorizado(request, "ausente", "Token de acesso ausente.")
    if not valor.startswith(PREFIXO_TOKEN) or len(valor) > 128:
        raise _nao_autorizado(request, "formato", "Token de acesso inválido ou revogado.")

    token = sessao.scalar(select(TokenApiArquivos).where(TokenApiArquivos.token_hash == hash_token(valor)))
    if token is None or not hash_confere(valor, token.token_hash):
        raise _nao_autorizado(request, "desconhecido", "Token de acesso inválido ou revogado.")
    if token.status != "ativo":
        raise _nao_autorizado(request, "revogado", "Token de acesso inválido ou revogado.", token_id=token.id)
    if token.escopo != ESCOPO_UPLOAD:
        _log("auth_recusada", motivo="escopo", token_id=token.id)
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Token sem permissão para envio de arquivos.")
    empresa = sessao.get(Empresa, token.empresa_id)
    if not empresa or empresa.status != "Ativa":
        _log("auth_recusada", motivo="empresa_inativa", token_id=token.id)
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Empresa inativa.")
    return token


@router.post("/upload", status_code=status.HTTP_201_CREATED, response_model=UploadArquivoResposta)
async def enviar_arquivo(request: Request, sessao: Session = Depends(obter_sessao)) -> UploadArquivoResposta:
    # Sem `UploadFile = File(...)` na assinatura de propósito: o FastAPI
    # leria/gravaria o corpo inteiro em arquivo temporário ANTES de resolver
    # dependências, ou seja, antes de validar o token.
    token = autenticar_token_arquivos(request, sessao)
    limitador_upload_token.verificar(f"token:{token.id}")

    limite = obter_configuracoes().arquivos_max_bytes
    tipo = request.headers.get("content-type", "").lower()
    if not tipo.startswith("multipart/form-data"):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Envie o arquivo como multipart/form-data no campo 'file'.",
        )
    tamanho_declarado = request.headers.get("content-length")
    if tamanho_declarado is None or not tamanho_declarado.isdigit():
        raise HTTPException(status_code=status.HTTP_411_LENGTH_REQUIRED, detail="Cabeçalho Content-Length obrigatório.")
    # O servidor HTTP (h11/httptools) não deixa o corpo passar do
    # Content-Length declarado, então este teste é um teto real.
    if int(tamanho_declarado) > limite + _FOLGA_MULTIPART_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"O arquivo deve ter no máximo {limite // (1024 * 1024)} MB.",
        )

    try:
        formulario = await request.form(max_files=1, max_fields=10)
    except StarletteHTTPException as exc:
        raise HTTPException(status_code=422, detail="Requisição multipart inválida.") from exc
    try:
        arquivo = formulario.get("file")
        if not isinstance(arquivo, UploadFile):
            raise HTTPException(status_code=422, detail="Envie o arquivo no campo 'file'.")
        conteudo = await arquivo.read(limite + 1)
        nome_enviado = arquivo.filename
    finally:
        await formulario.close()

    if not conteudo:
        raise HTTPException(status_code=422, detail="Arquivo vazio.")
    if len(conteudo) > limite:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"O arquivo deve ter no máximo {limite // (1024 * 1024)} MB.",
        )

    nome_original = nome_original_seguro(nome_enviado)
    try:
        extensao, formato = validar_conteudo(nome_original, conteudo)
    except FormatoNaoPermitido as exc:
        _log("upload_recusado", motivo="formato", token_id=token.id, extensao=repr(nome_original.rpartition(".")[2][:10]))
        raise HTTPException(status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail=str(exc)) from exc

    try:
        arquivo_id, caminho = await asyncio.to_thread(gravar_arquivo, str(token.empresa_id), extensao, conteudo)
    except OSError as exc:
        _log("upload_falhou", etapa="gravacao", token_id=token.id, erro=type(exc).__name__)
        raise HTTPException(status_code=500, detail="Não foi possível armazenar o arquivo.") from exc

    registro = ArquivoApi(
        id=arquivo_id,
        empresa_id=token.empresa_id,
        token_id=token.id,
        nome_original=nome_original,
        nome_armazenado=caminho.name,
        caminho_absoluto=str(caminho),
        mime_type=formato.mime_type,
        tamanho=len(conteudo),
        sha256=hashlib.sha256(conteudo).hexdigest(),
    )
    token.ultimo_uso_em = func.now()
    sessao.add(registro)
    try:
        sessao.commit()
        sessao.refresh(registro)
    except Exception as exc:
        # Compensação: sem metadado no banco, o arquivo em disco viraria
        # órfão — remove antes de responder erro.
        sessao.rollback()
        remover_arquivo(caminho)
        _log("upload_falhou", etapa="banco", token_id=token.id, erro=type(exc).__name__)
        raise HTTPException(status_code=500, detail="Não foi possível armazenar o arquivo.") from exc

    _log("upload_ok", token_id=token.id, arquivo_id=registro.id, bytes=registro.tamanho, mime=registro.mime_type)
    return UploadArquivoResposta(
        file=ArquivoArmazenado(
            id=registro.id,
            original_name=registro.nome_original,
            stored_name=registro.nome_armazenado,
            mime_type=registro.mime_type,
            size=registro.tamanho,
            sha256=registro.sha256,
            storage_path=registro.caminho_absoluto,
            host_path=caminho_no_host(caminho),
            created_at=registro.criado_em,
            download_url=url_download(registro.id, registro.chave_acesso),
        )
    )


@router.get("/{arquivo_id}/link", response_model=LinkDownloadResposta)
def gerar_link_download(
    arquivo_id: UUID, request: Request, sessao: Session = Depends(obter_sessao)
) -> LinkDownloadResposta:
    token = autenticar_token_arquivos(request, sessao)
    limitador_upload_token.verificar(f"token:{token.id}")
    registro = sessao.get(ArquivoApi, arquivo_id)
    # Arquivo de outra empresa responde igual a inexistente (não confirma id).
    if registro is None or registro.empresa_id != token.empresa_id or registro.status != "armazenado":
        raise HTTPException(status_code=404, detail="Arquivo não encontrado.")
    _log("link_consultado", token_id=token.id, arquivo_id=registro.id)
    return LinkDownloadResposta(id=registro.id, download_url=url_download(registro.id, registro.chave_acesso))


@router.get("/{arquivo_id}/download", include_in_schema=False)
def baixar_arquivo(
    arquivo_id: UUID,
    request: Request,
    key: str = Query(..., min_length=20, max_length=128),
    sessao: Session = Depends(obter_sessao),
) -> FileResponse:
    registro = sessao.get(ArquivoApi, arquivo_id)
    # Chave é por arquivo: a de um arquivo nunca abre outro.
    if registro is None or not chave_acesso_confere(key, registro.chave_acesso):
        ip = obter_ip_cliente(request)
        _log("download_recusado", ip=ip, arquivo_id=arquivo_id)
        limitador_falha_auth_ip.verificar(f"ip:{ip}")
        raise HTTPException(status_code=403, detail="Link de download inválido.")
    caminho = Path(registro.caminho_absoluto).resolve()
    if registro.status != "armazenado" or not caminho.is_relative_to(diretorio_base()) or not caminho.is_file():
        raise HTTPException(status_code=404, detail="Arquivo não encontrado.")
    return FileResponse(
        caminho,
        media_type=registro.mime_type,
        filename=registro.nome_original,
        content_disposition_type="inline" if registro.mime_type in _TIPOS_INLINE else "attachment",
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )


# ------------------------------------------------- gerenciamento (aba Token)


def _token_para_resposta(token: TokenApiArquivos) -> TokenArquivosResposta:
    return TokenArquivosResposta.model_validate(token, from_attributes=True)


@router_tokens.get("", response_model=list[TokenArquivosResposta])
def listar_tokens(
    admin: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> list[TokenArquivosResposta]:
    tokens = sessao.scalars(
        select(TokenApiArquivos)
        .where(TokenApiArquivos.empresa_id == admin.empresa_id)
        .order_by(TokenApiArquivos.criado_em.desc())
    ).all()
    return [_token_para_resposta(token) for token in tokens]


@router_tokens.post("", response_model=TokenArquivosCriadoResposta, status_code=status.HTTP_201_CREATED)
def criar_token(
    dados: CriarTokenArquivosRequisicao,
    admin: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> TokenArquivosCriadoResposta:
    nome = dados.nome.strip()
    if not nome:
        raise HTTPException(status_code=422, detail="Informe um nome para o token.")
    valor = gerar_token()
    token = TokenApiArquivos(
        empresa_id=admin.empresa_id,
        nome=nome,
        prefixo=prefixo_visivel(valor),
        token_hash=hash_token(valor),
        escopo=ESCOPO_UPLOAD,
        status="ativo",
        criado_por=admin.id,
    )
    sessao.add(token)
    sessao.commit()
    sessao.refresh(token)
    _log("token_criado", token_id=token.id, usuario_id=admin.id)
    return TokenArquivosCriadoResposta(**_token_para_resposta(token).model_dump(), token=valor)


@router_tokens.post("/{token_id}/revogar", response_model=TokenArquivosResposta)
def revogar_token(
    token_id: UUID,
    admin: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> TokenArquivosResposta:
    token = sessao.get(TokenApiArquivos, token_id)
    if token is None or token.empresa_id != admin.empresa_id:
        raise HTTPException(status_code=404, detail="Token não encontrado.")
    if token.status != "revogado":
        token.status = "revogado"
        token.revogado_em = func.now()
        token.revogado_por = admin.id
        sessao.commit()
        sessao.refresh(token)
        _log("token_revogado", token_id=token.id, usuario_id=admin.id)
    return _token_para_resposta(token)
