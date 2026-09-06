/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base da API; vazio = mesma origem (https://luxbrain.luxtia.ia.br) */
  readonly VITE_API_URL?: string}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
