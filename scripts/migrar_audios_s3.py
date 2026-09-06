"""Copia áudios locais conhecidos para o S3 configurado, sem apagar a origem."""

import argparse
from pathlib import Path

from sqlalchemy import select

from app.database import SessionLocal
from app.models import MensagemChat
from app.servicos.audio_storage import audio_storage


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--confirmar", action="store_true", help="Confirma o envio dos áudios ao bucket configurado")
    args = parser.parse_args()
    if audio_storage.backend != "s3":
        raise SystemExit("Configure AUDIO_STORAGE_BACKEND=s3 antes de executar.")
    if not args.confirmar:
        raise SystemExit("Nenhum arquivo enviado. Execute novamente com --confirmar.")

    with SessionLocal() as sessao:
        linhas = sessao.execute(
            select(MensagemChat.texto, MensagemChat.empresa_id).where(
                MensagemChat.texto.like("[[audio:/api/chat/audios/%]]")
            )
        ).all()
    tenant_por_nome = {
        Path(texto_audio[8:-2]).name: str(empresa_id)
        for texto_audio, empresa_id in linhas
    }
    migrados, falhas = audio_storage.migrar_locais(tenant_por_nome)
    print(f"Migração concluída: {migrados} copiados, {falhas} falhas. Originais locais preservados.")


if __name__ == "__main__":
    main()
