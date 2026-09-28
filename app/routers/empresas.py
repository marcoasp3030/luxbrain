"""Administração global dos tenants da plataforma."""

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import obter_sessao
from app.dependencias import exigir_admin_plataforma
from app.models import AgenteContratado, Empresa, Usuario
from app.schemas.empresas import AtualizarEmpresaRequisicao, CriarEmpresaRequisicao, EmpresaResposta
from app.seguranca import gerar_hash_senha

router = APIRouter(prefix="/empresas", tags=["empresas"])


def _resposta(sessao: Session, empresa: Empresa) -> EmpresaResposta:
    usuarios = sessao.scalar(select(func.count()).select_from(Usuario).where(Usuario.empresa_id == empresa.id)) or 0
    agentes = sessao.scalar(select(func.count()).select_from(AgenteContratado).where(AgenteContratado.empresa_id == empresa.id)) or 0
    return EmpresaResposta(id=empresa.id, nome=empresa.nome, slug=empresa.slug, status=empresa.status, criado_em=empresa.criado_em, total_usuarios=usuarios, total_agentes=agentes)


@router.get("", response_model=list[EmpresaResposta])
def listar_empresas(_admin: Usuario = Depends(exigir_admin_plataforma), sessao: Session = Depends(obter_sessao)) -> list[EmpresaResposta]:
    return [_resposta(sessao, empresa) for empresa in sessao.scalars(select(Empresa).order_by(Empresa.nome)).all()]


@router.post("", response_model=EmpresaResposta, status_code=status.HTTP_201_CREATED)
def criar_empresa(dados: CriarEmpresaRequisicao, _admin: Usuario = Depends(exigir_admin_plataforma), sessao: Session = Depends(obter_sessao)) -> EmpresaResposta:
    slug = dados.slug.strip().lower()
    email = dados.admin_email.strip().lower()
    if sessao.scalar(select(Empresa).where(Empresa.slug == slug)):
        raise HTTPException(status_code=400, detail="Slug já utilizado")
    if sessao.scalar(select(Usuario).where(Usuario.email == email)):
        raise HTTPException(status_code=400, detail="Email do administrador já cadastrado")
    if not any(c.isalpha() for c in dados.admin_senha) or not any(c.isdigit() for c in dados.admin_senha):
        raise HTTPException(status_code=400, detail="A senha deve conter letras e números")
    empresa = Empresa(nome=dados.nome.strip(), slug=slug, status="Ativa")
    sessao.add(empresa)
    sessao.flush()
    sessao.add(Usuario(empresa_id=empresa.id, email=email, senha_hash=gerar_hash_senha(dados.admin_senha), nome_completo=dados.admin_nome.strip(), papel="Admin", status="Ativo"))
    sessao.commit()
    sessao.refresh(empresa)
    return _resposta(sessao, empresa)


@router.put("/{empresa_id}", response_model=EmpresaResposta)
def atualizar_empresa(empresa_id: UUID, dados: AtualizarEmpresaRequisicao, admin: Usuario = Depends(exigir_admin_plataforma), sessao: Session = Depends(obter_sessao)) -> EmpresaResposta:
    empresa = sessao.get(Empresa, empresa_id)
    if not empresa:
        raise HTTPException(status_code=404, detail="Empresa não encontrada")
    if dados.status not in ("Ativa", "Inativa"):
        raise HTTPException(status_code=400, detail="Status inválido")
    if empresa.id == admin.empresa_id and dados.status == "Inativa":
        raise HTTPException(status_code=400, detail="A empresa do administrador da plataforma não pode ser inativada")
    slug = dados.slug.strip().lower()
    if sessao.scalar(select(Empresa).where(Empresa.slug == slug, Empresa.id != empresa_id)):
        raise HTTPException(status_code=400, detail="Slug já utilizado")
    empresa.nome, empresa.slug, empresa.status = dados.nome.strip(), slug, dados.status
    sessao.commit()
    sessao.refresh(empresa)
    return _resposta(sessao, empresa)
