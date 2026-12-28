import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { useViewer } from './viewer'
import { visibleSections, type HomeSectionKey } from '../domain/homeSections'
import { useToast } from '../components/Toast'

const prefsSchema = z.object({ home_hidden: z.array(z.string()) })

/** O que eu escondi no Início. Segue o login (fica no banco); sem linha = tudo aparece. */
export function useHomePrefs() {
  const { meId } = useViewer()
  const qc = useQueryClient()
  const toast = useToast()
  const key = ['user_preferences', meId]
  const q = useQuery({
    queryKey: key,
    enabled: meId !== null,
    queryFn: async () => {
      const { data, error } = await supabase.from('user_preferences').select('home_hidden').maybeSingle()
      if (error) throw new Error(error.message)
      return data ? prefsSchema.parse(data).home_hidden : []
    },
  })
  const save = useMutation({
    mutationFn: async (next: string[]) => {
      const { error } = await supabase.from('user_preferences').upsert({ home_hidden: next }, { onConflict: 'owner_id' })
      if (error) throw new Error(error.message)
    },
    onMutate: async (next) => {
      await qc.cancelQueries({ queryKey: key })
      const before = qc.getQueryData<string[]>(key)
      qc.setQueryData(key, next)
      return { before }
    },
    onError: (_e, _next, ctx) => {
      qc.setQueryData(key, ctx?.before ?? [])
      toast({ message: 'Não foi possível salvar a escolha. Tente de novo.' })
    },
  })
  // Erro de leitura ou sem rede: mostra tudo (padrão)
  const hidden = q.data ?? []
  const visible = visibleSections(hidden)
  return {
    hidden,
    isVisible: (k: HomeSectionKey) => visible.has(k),
    setHidden: (next: string[]) => save.mutate(next),
    loading: q.isPending && meId !== null,
  }
}
