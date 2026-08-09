/// <reference types="vite/client" />

declare const __APP_VERSION__: string

interface ImportMetaEnv {
  readonly VITE_SOURCE_URL?: string
  readonly VITE_SOURCE_REVISION?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
