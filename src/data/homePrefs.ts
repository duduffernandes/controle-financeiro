import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { useViewer } from './viewer'
import { orderedBlocks, visibleSections, type HomeBlockKey, type HomeSectionKey } from '../domain/homeSections'
import { useToast } from '../components/Toast'

const prefsSchema = z.object({ home_hidden: z.array(z.string()), home_order: z.array(z.string()) })
type Prefs = { hidden: string[]; order: string[] }
const EMPTY: Prefs = { hidden: [], order: [] }

/** O que escondi e a ordem do Início. Segue o login (fica no banco); sem linha = padrão. */
export function useHomePrefs() {
  const { meId } = useViewer()
  const qc = useQueryClient()
  const toast = useToast()
  const key = ['user_preferences', meId]
  const q = useQuery({
    queryKey: key,
    enabled: meId !== null,
    queryFn: async (): Promise<Prefs> => {
      const { data, error } = await supabase.from('user_preferences').select('home_hidden, home_order').maybeSingle()
      if (error) throw new Error(error.message)
      if (!data) return EMPTY
      const p = prefsSchema.parse(data)
      return { hidden: p.home_hidden, order: p.home_order }
    },
  })
  const save = useMutation({
    mutationFn: async (next: Prefs) => {
      const { error } = await supabase.from('user_preferences')
        .upsert({ home_hidden: next.hidden, home_order: next.order }, { onConflict: 'owner_id' })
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
    reset: () => save.mutate(EMPTY),
    loading: q.isPending && meId !== null,
  }
}
