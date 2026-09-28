"""Rotas de usuários (Admin)."""

from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.database import engine, obter_sessao
from app.dependencias import exigir_admin
from app.models import Empresa, Usuario
from app.schemas.auth import AtualizarUsuarioRequisicao, CriarUsuarioRequisicao, UsuarioResposta
from app.seguranca import gerar_hash_senha

router = APIRouter(prefix="/usuarios", tags=["usuarios"])


def garantir_papel_colaborador() -> None:
    """Renomeia o papel de usuário 'Operacional' para 'Colaborador' —
    mesmo perfil e mesma permissão de sempre (não contrata agente), só o
    rótulo que muda pra ficar mais claro pra quem usa. Idempotente: roda a
    cada boot, sem custo depois da primeira vez (UPDATE afeta 0 linhas).
    """
    with engine.begin() as conexao:
        # O nome real da constraint no banco em produção é o autogerado do
        # Postgres (usuarios_papel_check) — o schema foi aplicado via SQL cru
        # (app/sql/001_schema_inicial.sql), não via SQLAlchemy metadata, então
        # não bate com o nome explícito do model (ck_usuarios_papel). Descobre
        # o nome de verdade em vez de chutar, pra funcionar em qualquer banco.
        conexao.execute(
            text(
                """
                DO $$
                DECLARE
                  nome_constraint text;
                BEGIN
                  SELECT conname INTO nome_constraint
                  FROM pg_constraint
                  WHERE conrelid = 'usuarios'::regclass
                    AND contype = 'c'
                    AND pg_get_constraintdef(oid) ILIKE '%papel%';
                  IF nome_constraint IS NOT NULL THEN
                    EXECUTE format('ALTER TABLE usuarios DROP CONSTRAINT %I', nome_constraint);
                  END IF;
                END $$;
                """
            )
        )
        conexao.execute(text("UPDATE usuarios SET papel = 'Colaborador' WHERE papel = 'Operacional'"))
        conexao.execute(
            text(
                """
                ALTER TABLE usuarios
                  ADD CONSTRAINT ck_usuarios_papel CHECK (papel IN ('Admin', 'Colaborador'))
                """
            )
        )
        conexao.execute(text("ALTER TABLE usuarios ALTER COLUMN papel SET DEFAULT 'Colaborador'"))


def _senha_forte(senha: str) -> bool:
    if len(senha) < 8 or len(senha) > 128:
        return False
    return any(c.isalpha() for c in senha) and any(c.isdigit() for c in senha)


@router.get("", response_model=list[UsuarioResposta])
def listar_usuarios(
    admin: Usuario = Depends(exigir_admin),
    sessao: Session = Depends(obter_sessao),
) -> list[UsuarioResposta]:
    usuarios = sessao.scalars(
        select(Usuario)
        .where(Usuario.empresa_id == admin.empresa_id)
        .order_by(Usuario.criado_em.desc())
    ).all()
    return [UsuarioResposta.model_validate(u) for u in usuarios]


@router.post("", response_model=UsuarioResposta, status_code=status.HTTP_201_CREATED)
def criar_usuario(
    dados: CriarUsuarioRequisicao,
    admin: Usuario = Depends(exigir_admin),
    sessao: Session = Depends(obter_sessao),
) -> UsuarioResposta:
    if dados.papel not in ("Admin", "Colaborador"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Papel inválido")
    if dados.status not in ("Ativo", "Inativo"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Status inválido")
    empresa = sessao.get(Empresa, admin.empresa_id)
    if not empresa or empresa.status != "Ativa":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Empresa inativa")
    if not _senha_forte(dados.senha):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Senha fraca. Use 8+ caracteres com letras e números.",
        )

    email = dados.email.strip().lower()
    existe = sessao.scalar(select(Usuario).where(Usuario.email == email))
    if existe:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email já cadastrado")

    usuario = Usuario(
        empresa_id=admin.empresa_id,
        email=email,
        senha_hash=gerar_hash_senha(dados.senha),
        nome_completo=dados.nome_completo.strip(),
        papel=dados.papel,
        status=dados.status,
        avatar_url=dados.avatar_url,
    )
    sessao.add(usuario)
    sessao.commit()
    sessao.refresh(usuario)
    return UsuarioResposta.model_validate(usuario)


@router.put("/{usuario_id}", response_model=UsuarioResposta)
def atualizar_usuario(
    usuario_id: UUID,
    dados: AtualizarUsuarioRequisicao,
    admin: Usuario = Depends(exigir_admin),
    sessao: Session = Depends(obter_sessao),
) -> UsuarioResposta:
    usuario = sessao.get(Usuario, usuario_id)
    if not usuario:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuário não encontrado")
    if usuario.empresa_id != admin.empresa_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuário não encontrado")

    if dados.papel not in ("Admin", "Colaborador"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Papel inválido")
    if dados.status not in ("Ativo", "Inativo"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Status inválido")

    email = dados.email.strip().lower()
    conflito = sessao.scalar(
        select(Usuario).where(Usuario.email == email, Usuario.id != usuario_id)
    )
    if conflito:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email já cadastrado")

    # Evita remover o último Admin ativo
    era_admin_ativo = usuario.papel == "Admin" and usuario.status == "Ativo"
    deixa_de_ser_admin_ativo = dados.papel != "Admin" or dados.status != "Ativo"
    if era_admin_ativo and deixa_de_ser_admin_ativo:
        total_admins_ativos = sessao.scalar(
            select(func.count())
            .select_from(Usuario)
            .where(
                Usuario.empresa_id == admin.empresa_id,
                Usuario.papel == "Admin",
                Usuario.status == "Ativo",
            )
        )
        if (total_admins_ativos or 0) <= 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Não é possível remover ou inativar o último Admin ativo.",
            )

    # Admin não pode se inativar sozinho pela própria edição
    if usuario.id == admin.id and dados.status != "Ativo":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Você não pode inativar a própria conta.",
        )

    nova_senha = (dados.senha or "").strip()
    if nova_senha:
        if not _senha_forte(nova_senha):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Senha fraca. Use 8+ caracteres com letras e números.",
            )
        usuario.senha_hash = gerar_hash_senha(nova_senha)
        # Encerra qualquer sessão (token JWT) emitida antes desta troca — sem
        # isso, um Admin trocando a senha de uma conta comprometida não tirava
        # o invasor que já tinha um token válido.
        usuario.senha_alterada_em = datetime.now(timezone.utc)

    usuario.email = email
    usuario.nome_completo = dados.nome_completo.strip()
    usuario.papel = dados.papel
    usuario.status = dados.status
    usuario.avatar_url = dados.avatar_url

    sessao.commit()
    sessao.refresh(usuario)
    return UsuarioResposta.model_validate(usuario)
