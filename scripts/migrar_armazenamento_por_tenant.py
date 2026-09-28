"""Reorganiza áudios/anexos do chat já salvos localmente (backend "local")
para dentro de uma subpasta por empresa (`data/audios/{empresa_id}/arquivo`,
`data/anexos/{empresa_id}/arquivo`) — mesmo layout que o backend S3 já usa
(ver app/servicos/audio_storage.py). Sem isso, os dois ficam com todos os
arquivos de todas as empresas numa pasta só, sem organização nenhuma.

Também preenche retroativamente `anexo_tamanho` das mensagens de áudio
antigas que não tinham o tamanho salvo (a coluna só passou a ser preenchida
no upload de áudio numa correção posterior) — sem isso a visão de
armazenamento por empresa (GET /api/administracao/armazenamento) subestima
o espaço usado por áudio até essa migração rodar.

Não apaga nada, não sobrescreve arquivo existente no destino — só move (os
originais em `data/{audios,anexos}/{arquivo}` desaparecem só depois de
confirmados no destino). Dry-run por padrão, como scripts/migrar_audios_s3.py.
"""

import argparse
from pathlib import Path

from sqlalchemy import select

from app.database import SessionLocal
from app.models import MensagemChat
from app.servicos.audio_storage import anexo_storage, audio_storage


def _nome_audio(texto: str) -> str | None:
    if not (texto.startswith("[[audio:/api/chat/audios/") and texto.endswith("]]")):
        return None
    nome = Path(texto[8:-2]).name
    return nome if nome and nome == Path(nome).name else None


def _organizar(storage, itens: list[tuple[str, str]], rotulo: str, confirmar: bool) -> tuple[int, int, int]:
    """itens: lista de (nome_arquivo, empresa_id). Retorna (movidos, já_organizados, não_encontrados)."""
    movidos = ja_organizados = nao_encontrados = 0
    for nome, tenant_id in itens:
        origem_flat = storage.pasta_local / nome
        destino = storage.pasta_local / tenant_id / nome
        if destino.is_file():
            ja_organizados += 1
            continue
        if not origem_flat.is_file():
            nao_encontrados += 1
            print(f"  [{rotulo}] arquivo não encontrado (nem no layout antigo nem no novo): {nome}")
            continue
        movidos += 1
        if confirmar:
            destino.parent.mkdir(parents=True, exist_ok=True)
            origem_flat.rename(destino)
        else:
            print(f"  [{rotulo}] moveria {origem_flat} -> {destino}")
    return movidos, ja_organizados, nao_encontrados


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--confirmar", action="store_true", help="Aplica as mudanças (mover arquivos + salvar tamanho retroativo). Sem isso, só mostra o que faria.")
    args = parser.parse_args()

    if audio_storage.backend != "local":
        raise SystemExit(f"Backend configurado é '{audio_storage.backend}', não 'local' — este script só se aplica ao armazenamento local (S3 já organiza por tenant).")

    with SessionLocal() as sessao:
        linhas_audio = sessao.execute(
            select(MensagemChat.id, MensagemChat.texto, MensagemChat.empresa_id, MensagemChat.anexo_tamanho).where(
                MensagemChat.texto.like("[[audio:/api/chat/audios/%]]")
            )
        ).all()
        linhas_anexo = sessao.execute(
            select(MensagemChat.anexo_nome_arquivo, MensagemChat.empresa_id).where(
                MensagemChat.anexo_nome_arquivo.is_not(None)
            )
        ).all()

        itens_audio = [(_nome_audio(texto), str(empresa_id)) for _id, texto, empresa_id, _tam in linhas_audio]
        itens_audio = [(nome, tenant_id) for nome, tenant_id in itens_audio if nome]
        itens_anexo = [(nome, str(empresa_id)) for nome, empresa_id in linhas_anexo]

        print(f"Encontradas {len(itens_audio)} mensagens de áudio e {len(itens_anexo)} de anexo.")
        print("Organizando áudios por empresa:" if args.confirmar else "Áudios que seriam organizados (dry-run):")
        mov_a, ok_a, falta_a = _organizar(audio_storage, itens_audio, "áudio", args.confirmar)
        print("Organizando anexos por empresa:" if args.confirmar else "Anexos que seriam organizados (dry-run):")
        mov_x, ok_x, falta_x = _organizar(anexo_storage, itens_anexo, "anexo", args.confirmar)

        print("\nPreenchendo tamanho retroativo de mensagens de áudio sem anexo_tamanho:")
        pendentes = [(mid, _nome_audio(texto), empresa_id) for mid, texto, empresa_id, tamanho in linhas_audio if tamanho is None]
        pendentes = [(mid, nome, empresa_id) for mid, nome, empresa_id in pendentes if nome]
        preenchidos = sem_arquivo = 0
        for mensagem_id, nome, empresa_id in pendentes:
            tamanho = audio_storage.tamanho_arquivo(nome, str(empresa_id))
            if tamanho is None:
                sem_arquivo += 1
                continue
            preenchidos += 1
            if args.confirmar:
                sessao.execute(
                    MensagemChat.__table__.update().where(MensagemChat.id == mensagem_id).values(anexo_tamanho=tamanho)
                )
            else:
                print(f"  preencheria anexo_tamanho={tamanho} na mensagem {mensagem_id}")

        if args.confirmar:
            sessao.commit()

    print(
        f"\nÁudio: {mov_a} movido(s), {ok_a} já organizado(s), {falta_a} não encontrado(s).\n"
        f"Anexo: {mov_x} movido(s), {ok_x} já organizado(s), {falta_x} não encontrado(s).\n"
        f"Tamanho retroativo: {preenchidos} preenchido(s), {sem_arquivo} sem arquivo local pra medir."
    )
    if not args.confirmar:
        print("\nNenhuma mudança foi aplicada (dry-run). Execute novamente com --confirmar.")


if __name__ == "__main__":
    main()
