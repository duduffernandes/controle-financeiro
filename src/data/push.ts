import { supabase } from '../lib/supabase'

/** O aparelho consegue receber lembretes? (no iPhone, só com o app instalado na tela de início) */
export function pushSupport(): 'ok' | 'ios-install' | 'unsupported' {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
  if (ios && !standalone) return 'ios-install'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported'
  return 'ok'
}

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const b64 = (b64url + '='.repeat((4 - (b64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(b64)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

async function call(action: 'public-key' | 'test'): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.functions.invoke<Record<string, unknown>>('financas-lembretes', { body: { action } })
  if (error || !data) throw new Error('Não foi possível falar com o servidor de lembretes.')
  return data
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== 'ok') return null
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

/** Pede permissão, inscreve este aparelho e guarda só o endereço e as chaves públicas da inscrição. */
export async function enablePush(): Promise<void> {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Permissão de notificações negada. Libere nas configurações do navegador.')
  const { publicKey } = await call('public-key')
  if (typeof publicKey !== 'string') throw new Error('Servidor de lembretes indisponível.')
  const reg = await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })
  const j = sub.toJSON()
  const { error } = await supabase.from('push_subscriptions').upsert(
    { endpoint: sub.endpoint, p256dh: j.keys?.p256dh ?? '', auth: j.keys?.auth ?? '' }, { onConflict: 'endpoint', ignoreDuplicates: true })
  if (error) throw new Error('Não foi possível ligar os lembretes neste aparelho.')
}

/** Para de receber neste aparelho (também chamado ao sair). */
export async function disablePush(): Promise<void> {
  const sub = await currentSubscription()
  if (!sub) return
  await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
  await sub.unsubscribe()
}

export async function testPush(): Promise<number> {
  const r = await call('test')
  return typeof r.sent === 'number' ? r.sent : 0
}
