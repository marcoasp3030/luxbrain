"""Armazenamento de mídia do chat (áudio e anexos) — local ou S3 compatível.

Duas instâncias compartilham o mesmo backend/credenciais S3 (definidos uma
vez em Configuracoes) e só divergem na pasta local e no prefixo do objeto,
para não misturar áudios de voz com documentos/imagens anexados.
"""

from pathlib import Path

import boto3
from botocore.client import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.config import obter_configuracoes

config = obter_configuracoes()

_EXTENSAO_PARA_MEDIA_TYPE = {
    ".webm": "audio/webm",
    ".ogg": "audio/ogg",
    ".m4a": "audio/mp4",
    ".mp3": "audio/mpeg",
    ".pdf": "application/pdf",
    ".txt": "text/plain",
    ".csv": "text/csv",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
}


class AudioStorage:
    def __init__(self, pasta_local: Path, prefixo_s3: str) -> None:
        self.pasta_local = pasta_local
        self.backend = config.audio_storage_backend.strip().lower()
        if self.backend not in {"local", "s3"}:
            raise RuntimeError("AUDIO_STORAGE_BACKEND deve ser local ou s3")
        self._prefixo = prefixo_s3.strip("/")
        self._client = None
        if self.backend == "s3":
            if not config.audio_s3_bucket:
                raise RuntimeError("AUDIO_S3_BUCKET é obrigatório quando AUDIO_STORAGE_BACKEND=s3")
            estilo = "path" if config.audio_s3_force_path_style else "auto"
            self._client = boto3.client(
                "s3",
                region_name=config.audio_s3_region,
                endpoint_url=config.audio_s3_endpoint_url or None,
                aws_access_key_id=config.audio_s3_access_key_id or None,
                aws_secret_access_key=config.audio_s3_secret_access_key or None,
                config=Config(signature_version="s3v4", s3={"addressing_style": estilo}),
            )

    def _chave(self, nome: str, tenant_id: str) -> str:
        return f"{self._prefixo}/{tenant_id}/{nome}" if self._prefixo else f"{tenant_id}/{nome}"

    def salvar(self, nome: str, conteudo: bytes, media_type: str, tenant_id: str) -> None:
        if self.backend == "local":
            pasta = self.pasta_local / tenant_id
            pasta.mkdir(parents=True, exist_ok=True)
            (pasta / nome).write_bytes(conteudo)
            return
        assert self._client is not None
        self._client.put_object(
            Bucket=config.audio_s3_bucket,
            Key=self._chave(nome, tenant_id),
            Body=conteudo,
            ContentType=media_type,
            ServerSideEncryption="AES256",
        )

    def excluir(self, nome: str, tenant_id: str) -> None:
        (self.pasta_local / tenant_id / nome).unlink(missing_ok=True)
        (self.pasta_local / nome).unlink(missing_ok=True)  # layout antigo (pré-organização por tenant)
        if self.backend == "s3":
            assert self._client is not None
            self._client.delete_object(Bucket=config.audio_s3_bucket, Key=self._chave(nome, tenant_id))

    def url_download(
        self,
        nome: str,
        tenant_id: str,
        media_type: str,
        expires: int = 300,
        disposition: str | None = None,
    ) -> str | None:
        if self.backend == "local":
            return None
        assert self._client is not None
        params = {
            "Bucket": config.audio_s3_bucket,
            "Key": self._chave(nome, tenant_id),
            "ResponseContentType": media_type,
        }
        if disposition:
            params["ResponseContentDisposition"] = disposition
        return self._client.generate_presigned_url("get_object", Params=params, ExpiresIn=expires)

    def caminho_local(self, nome: str, tenant_id: str) -> Path:
        """Caminho local do arquivo, já organizado por empresa
        (`pasta/{tenant_id}/{nome}`). Cai para o layout antigo, plano (sem
        subpasta), se o arquivo ainda não passou pela migração — ver
        scripts/migrar_armazenamento_por_tenant.py."""
        caminho_por_tenant = self.pasta_local / tenant_id / nome
        if caminho_por_tenant.is_file():
            return caminho_por_tenant
        return self.pasta_local / nome

    def tamanho_arquivo(self, nome: str, tenant_id: str) -> int | None:
        """Tamanho em bytes do arquivo local, se existir (usado para
        preencher retroativamente o tamanho de áudios antigos que não
        tinham o tamanho salvo no banco)."""
        caminho = self.caminho_local(nome, tenant_id)
        return caminho.stat().st_size if caminho.is_file() else None

    def migrar_locais(self, tenant_por_nome: dict[str, str]) -> tuple[int, int]:
        """Copia arquivos locais conhecidos para S3 sem apagar os originais."""
        if self.backend != "s3" or not self.pasta_local.exists():
            return 0, 0
        migrados = falhas = 0
        for nome, tenant_id in tenant_por_nome.items():
            caminho = self.pasta_local / nome
            if not caminho.is_file():
                continue
            media_type = _EXTENSAO_PARA_MEDIA_TYPE.get(caminho.suffix.lower(), "application/octet-stream")
            try:
                self.salvar(nome, caminho.read_bytes(), media_type, tenant_id)
                migrados += 1
            except (OSError, BotoCoreError, ClientError):
                falhas += 1
        return migrados, falhas


audio_storage = AudioStorage(Path("/app/data/audios"), config.audio_s3_prefix)
anexo_storage = AudioStorage(Path("/app/data/anexos"), config.anexo_s3_prefix)
