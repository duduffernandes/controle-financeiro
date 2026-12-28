import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { useViewer } from './viewer'
import { orderedBlocks, visibleSections, type HomeBlockKey, type HomeSectionKey } from '../domain/homeSections'
import { useToast } from '../components/Toast'

const prefsSchema = z.object({ home_hidden: z.array(z.string()), home_order: z.array(z.string()), dismissed: z.array(z.string()) })
type Prefs = { hidden: string[]; order: string[]; dismissed: string[] }
const EMPTY: Prefs = { hidden: [], order: [], dismissed: [] }
/** O banco guarda até 200 sugestões dispensadas: as mais antigas saem primeiro. */
const MAX_DISMISSED = 200

/** O que escondi e a ordem do Início; sugestões que dispensei ("Agora não"). Segue o login (fica no banco); sem linha = padrão. */
export function useHomePrefs() {
  const { meId } = useViewer()
  const qc = useQueryClient()
  const toast = useToast()
  const key = ['user_preferences', meId]
  const q = useQuery({
    queryKey: key,
    enabled: meId !== null,
    queryFn: async (): Promise<Prefs> => {
      const { data, error } = await supabase.from('user_preferences').select('home_hidden, home_order, dismissed').maybeSingle()
      if (error) throw new Error(error.message)
      if (!data) return EMPTY
      const p = prefsSchema.parse(data)
      return { hidden: p.home_hidden, order: p.home_order, dismissed: p.dismissed }
    },
  })
  const save = useMutation({
    mutationFn: async (next: Prefs) => {
      const { error } = await supabase.from('user_preferences')
        .upsert({ home_hidden: next.hidden, home_order: next.order, dismissed: next.dismissed }, { onConflict: 'owner_id' })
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
    reset: () => save.mutate({ ...EMPTY, dismissed: prefs.dismissed }),
    dismissed: new Set(prefs.dismissed),
    dismiss: (key: string) => save.mutate({ ...prefs, dismissed: [...prefs.dismissed.filter((k) => k !== key), key].slice(-MAX_DISMISSED) }),
    loading: q.isPending && meId !== null,
  }
}
