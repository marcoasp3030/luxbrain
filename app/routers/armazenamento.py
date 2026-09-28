"""Visão de armazenamento do chat por empresa (Admin da plataforma).

Cobre só áudio e anexo — o que realmente acumula com o uso (uma mensagem por
upload, sem limite). Avatar de agente fica de fora de propósito: é um por
agente contratado, baixo volume, não cresce com o uso do chat.
"""

from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.database import obter_sessao
from app.dependencias import exigir_admin_plataforma
from app.models import Empresa, MensagemChat, Usuario
from app.schemas.armazenamento import (
    ContagemArmazenamento,
    EmpresaArmazenamentoResposta,
    LimpezaResposta,
    PreviewLimpezaResposta,
)
from app.servicos.audio_storage import anexo_storage, audio_storage

router = APIRouter(prefix="/administracao/armazenamento", tags=["administracao"])

# Mesma classificação usada em app/routers/chat.py: anexo é identificado por
# ter anexo_nome_arquivo preenchido; áudio, pelo marcador de texto
# "[[audio:...]]". As duas colunas de anexo_tamanho (reaproveitada pro áudio,
# ver enviar_audio) são o que entra na soma de bytes.
_TIPO_MIDIA = case(
    (MensagemChat.anexo_nome_arquivo.is_not(None), "anexo"),
    (MensagemChat.texto.like("[[audio:/api/chat/audios/%]]"), "audio"),
    else_=None,
)


def _nome_audio(texto: str) -> str | None:
    if not (texto.startswith("[[audio:/api/chat/audios/") and texto.endswith("]]")):
        return None
    nome = Path(texto[8:-2]).name
    return nome if nome and nome == Path(nome).name else None


@router.get("", response_model=list[EmpresaArmazenamentoResposta])
def listar_armazenamento_por_empresa(
    _admin: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> list[EmpresaArmazenamentoResposta]:
    linhas = sessao.execute(
        select(
            MensagemChat.empresa_id,
            _TIPO_MIDIA.label("tipo"),
            func.count().label("arquivos"),
            func.coalesce(func.sum(MensagemChat.anexo_tamanho), 0).label("bytes"),
            func.min(MensagemChat.criado_em).label("mais_antigo"),
        )
        .where(MensagemChat.anexo_tamanho.is_not(None))
        .group_by(MensagemChat.empresa_id, _TIPO_MIDIA)
    ).all()

    por_empresa: dict[UUID, dict] = {}
    for empresa_id, tipo, arquivos, bytes_total, mais_antigo in linhas:
        if tipo not in ("audio", "anexo"):
            continue
        registro = por_empresa.setdefault(
            empresa_id,
            {"audio": ContagemArmazenamento(), "anexo": ContagemArmazenamento(), "mais_antigo": None},
        )
        registro[tipo] = ContagemArmazenamento(arquivos=arquivos, bytes=int(bytes_total))
        if registro["mais_antigo"] is None or (mais_antigo and mais_antigo < registro["mais_antigo"]):
            registro["mais_antigo"] = mais_antigo

    if not por_empresa:
        return []

    nomes = dict(sessao.execute(select(Empresa.id, Empresa.nome).where(Empresa.id.in_(por_empresa.keys()))).all())

    resultado = [
        EmpresaArmazenamentoResposta(
            empresa_id=empresa_id,
            nome=nomes.get(empresa_id, "(empresa removida)"),
            total_arquivos=registro["audio"].arquivos + registro["anexo"].arquivos,
            total_bytes=registro["audio"].bytes + registro["anexo"].bytes,
            audio=registro["audio"],
            anexo=registro["anexo"],
            arquivo_mais_antigo=registro["mais_antigo"],
        )
        for empresa_id, registro in por_empresa.items()
    ]
    resultado.sort(key=lambda item: item.total_bytes, reverse=True)
    return resultado


def _mensagens_midia_antigas(sessao: Session, empresa_id: UUID, cutoff: datetime) -> list[MensagemChat]:
    return list(
        sessao.execute(
            select(MensagemChat).where(
                MensagemChat.empresa_id == empresa_id,
                MensagemChat.anexo_tamanho.is_not(None),
                MensagemChat.criado_em < cutoff,
            )
        )
        .scalars()
        .all()
    )


@router.get("/{empresa_id}/preview", response_model=PreviewLimpezaResposta)
def preview_limpeza(
    empresa_id: UUID,
    dias: int = Query(..., ge=1, le=3650),
    _admin: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> PreviewLimpezaResposta:
    """Só conta o que seria removido — não apaga nada. Usado pra confirmar
    antes do botão de limpeza de verdade."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=dias)
    mensagens = _mensagens_midia_antigas(sessao, empresa_id, cutoff)
    return PreviewLimpezaResposta(
        empresa_id=empresa_id,
        dias=dias,
        arquivos_afetados=len(mensagens),
        bytes_liberados=sum(m.anexo_tamanho or 0 for m in mensagens),
    )


@router.delete("/{empresa_id}/limpeza", response_model=LimpezaResposta)
def limpar_midia_antiga(
    empresa_id: UUID,
    dias: int = Query(..., ge=1, le=3650),
    _admin: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> LimpezaResposta:
    """Apaga o arquivo físico de áudio/anexo mais antigo que `dias` e limpa a
    referência na mensagem — a mensagem em si (e a conversa) continua
    existindo, só sem o arquivo, pra não apagar histórico de conversa junto
    com o espaço liberado."""
    if not sessao.get(Empresa, empresa_id):
        raise HTTPException(status_code=404, detail="Empresa não encontrada")
    cutoff = datetime.now(timezone.utc) - timedelta(days=dias)
    mensagens = _mensagens_midia_antigas(sessao, empresa_id, cutoff)

    removidos = falhas = 0
    bytes_liberados = 0
    for mensagem in mensagens:
        tenant_id = str(mensagem.empresa_id)
        try:
            if mensagem.anexo_nome_arquivo:
                anexo_storage.excluir(mensagem.anexo_nome_arquivo, tenant_id)
                mensagem.texto = "[Anexo removido — política de retenção de armazenamento]"
                mensagem.anexo_nome_original = None
                mensagem.anexo_nome_arquivo = None
                mensagem.anexo_tipo = None
            else:
                nome = _nome_audio(mensagem.texto)
                if nome:
                    audio_storage.excluir(nome, tenant_id)
                mensagem.texto = "[Áudio removido — política de retenção de armazenamento]"
            bytes_liberados += mensagem.anexo_tamanho or 0
            mensagem.anexo_tamanho = None
            removidos += 1
        except Exception:
            falhas += 1

    sessao.commit()
    return LimpezaResposta(
        empresa_id=empresa_id,
        dias=dias,
        arquivos_removidos=removidos,
        bytes_liberados=bytes_liberados,
        falhas=falhas,
    )
