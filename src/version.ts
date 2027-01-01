import { versionLabel } from './domain/version'

/** Nos testes unitários o build não preenche as constantes: usa valores neutros. */
export const APP_SHA = typeof __APP_SHA__ === 'string' ? __APP_SHA__ : ''
export const APP_BUILT_AT = typeof __APP_BUILT_AT__ === 'string' ? __APP_BUILT_AT__ : new Date(0).toISOString()
export const APP_VERSION = versionLabel(APP_BUILT_AT, APP_SHA)
