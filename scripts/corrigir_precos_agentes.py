"""Reconcilia preços legados com o nível comercial e a tabela do Financeiro.

Por padrão apenas lista divergências. Use --apply para salvar em uma transação.
Execute no container: python -m scripts.corrigir_precos_agentes --apply
"""
import argparse
import json
from decimal import Decimal

from sqlalchemy import select

from app.database import SessionLocal
from app.models import AgenteContratado, ConexaoAgente
from app.routers.configuracoes import obter_precos


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    with SessionLocal() as sessao:
        config = obter_precos(sessao)
        precos = {
            'Assistente': Decimal(str(config.agente_assistente)),
            'Analista': Decimal(str(config.agente_analista)),
            'Especialista': Decimal(str(config.agente_especialista)),
        }
        conexoes = {c.id: c for c in sessao.scalars(select(ConexaoAgente))}
        alteracoes = []
        registros = list(conexoes.values()) + list(sessao.scalars(select(AgenteContratado)))
        for registro in registros:
            conexao = registro if isinstance(registro, ConexaoAgente) else conexoes.get(registro.agente_id)
            if conexao is None:
                continue
            esperado = precos[conexao.nivel_comercial]
            if registro.preco_mensal == esperado:
                continue
            alteracoes.append(dict(tabela=registro.__tablename__, id=str(registro.id),
                nome=registro.nome_agente, anterior=str(registro.preco_mensal), novo=str(esperado)))
            registro.preco_mensal = esperado
        print(json.dumps(alteracoes, ensure_ascii=False, indent=2))
        if args.apply:
            sessao.commit()
        else:
            sessao.rollback()
        print(f'{len(alteracoes)} divergências; aplicado={args.apply}')


if __name__ == '__main__':
    main()
