import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { useViewer } from './viewer'
import { orderedBlocks, visibleSections, type HomeBlockKey, type HomeSectionKey } from '../domain/homeSections'
import { useToast } from '../components/Toast'
import { parseImportSettings, type ImportSettings } from '../domain/importSettings'

const prefsSchema = z.object({
  home_hidden: z.array(z.string()), home_order: z.array(z.string()), dismissed: z.array(z.string()),
  weather_city: z.string().nullable(), muted_notices: z.array(z.string()), seen_notices: z.array(z.string()),
  last_backup_at: z.string().nullable(), import_settings: z.unknown().optional(),
})
type Prefs = {
  hidden: string[]; order: string[]; dismissed: string[]
  weatherCity: string | null; muted: string[]; seen: string[]; lastBackupAt: string | null
  importSettings: ImportSettings
}
const EMPTY: Prefs = { hidden: [], order: [], dismissed: [], weatherCity: null, muted: [], seen: [], lastBackupAt: null, importSettings: parseImportSettings({}) }
/** O banco guarda até 500 sugestões dispensadas e 300 avisos vistos: os mais antigos saem primeiro. */
const MAX_DISMISSED = 500
const MAX_SEEN = 300
const COLS = 'home_hidden, home_order, dismissed, weather_city, muted_notices, seen_notices, last_backup_at, import_settings'

/**
 * Preferências do login (ficam no banco; sem linha = padrão): o que escondi e a ordem do Início, sugestões
 * que dispensei, cidade do clima, avisos desligados e vistos, data da última cópia baixada.
 */
export function useHomePrefs() {
  const { meId } = useViewer()
  const qc = useQueryClient()
  const toast = useToast()
  const key = ['user_preferences', meId]
  const q = useQuery({
    queryKey: key,
    enabled: meId !== null,
    queryFn: async (): Promise<Prefs> => {
      const { data, error } = await supabase.from('user_preferences').select(COLS).maybeSingle()
      if (error) throw new Error(error.message)
      if (!data) return EMPTY
      const p = prefsSchema.parse(data)
      return {
        hidden: p.home_hidden, order: p.home_order, dismissed: p.dismissed,
        weatherCity: p.weather_city, muted: p.muted_notices, seen: p.seen_notices, lastBackupAt: p.last_backup_at,
        importSettings: parseImportSettings(p.import_settings),
      }
    },
  })
  const save = useMutation({
    mutationFn: async (next: Prefs) => {
      const { error } = await supabase.from('user_preferences')
        .upsert({
          home_hidden: next.hidden, home_order: next.order, dismissed: next.dismissed, weather_city: next.weatherCity,
          muted_notices: next.muted, seen_notices: next.seen, last_backup_at: next.lastBackupAt,
          import_settings: next.importSettings,
        }, { onConflict: 'owner_id' })
      if (error) throw new Error(error.message)
    },
    onMutate: async (next) => {
      await qc.cancelQueries({ queryKey: key })
      const before = qc.getQueryData<Prefs>(key)
      qc.setQueryData(key, next)
      return { before }
    },
    onError: (_e, _next, ctx) => {
      qc.setQueryData(key, ctx?.before ?? EMPTY)
      toast({ message: 'Não foi possível salvar a escolha. Tente de novo.' })
    },
  })
  // Erro de leitura ou sem rede: mostra tudo, na ordem padrão
  const prefs = q.data ?? EMPTY
  const visible = visibleSections(prefs.hidden)
  return {
    hidden: prefs.hidden,
    order: orderedBlocks(prefs.order) as HomeBlockKey[],
    isVisible: (k: HomeSectionKey) => visible.has(k),
    setHidden: (hidden: string[]) => save.mutate({ ...prefs, hidden }),
    setOrder: (order: string[]) => save.mutate({ ...prefs, order }),
    // Restaurar o padrão do Início não mexe no resto
    reset: () => save.mutate({ ...prefs, hidden: [], order: [] }),
    dismissed: new Set(prefs.dismissed),
    dismiss: (key: string) => save.mutate({ ...prefs, dismissed: [...prefs.dismissed.filter((k) => k !== key), key].slice(-MAX_DISMISSED) }),
    weatherCity: prefs.weatherCity,
    setWeatherCity: (city: string | null) => save.mutate({ ...prefs, weatherCity: city?.trim() ? city.trim().slice(0, 80) : null }),
    muted: new Set(prefs.muted),
    setMuted: (muted: string[]) => save.mutate({ ...prefs, muted }),
    seen: new Set(prefs.seen),
    markSeen: (keys: string[]) => {
      const add = keys.filter((k) => !prefs.seen.includes(k))
      if (add.length) save.mutate({ ...prefs, seen: [...prefs.seen, ...add].slice(-MAX_SEEN) })
    },
    lastBackupAt: prefs.lastBackupAt,
    setLastBackupAt: (iso: string) => save.mutate({ ...prefs, lastBackupAt: iso }),
    /** Limites da importação (Ajustes → Importação) */
    importSettings: prefs.importSettings,
    setImportSettings: (importSettings: ImportSettings) => save.mutate({ ...prefs, importSettings }),
    loading: q.isPending && meId !== null,
  }
}
