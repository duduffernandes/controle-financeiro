import { useSearchParams } from 'react-router'
import { VersaoApp } from '../components/versao/Versao'
import { Aparencia } from '../components/ajustes/Aparencia'
import { Categorias } from '../components/ajustes/Categorias'
import { Perfil } from '../components/ajustes/Perfil'
import { Importacao } from '../components/ajustes/Importacao'
import { Regras, useRegras } from '../components/ajustes/Regras'
import { Seguranca } from '../components/ajustes/Seguranca'
import { PageTop } from '../components/layout/PageTop'
import { SectionTabs, pickTab, type TabItem } from '../components/layout/SectionTabs'
import { SeusDados } from '../components/SeusDados'
import { Esqueleto, QuemVe } from '../components/ui'
import { useCategories } from '../data/finance'
import { grantFor } from '../data/household'
import { useViewer } from '../data/viewer'

type Tab = 'perfil' | 'aparencia' | 'seguranca' | 'categorias' | 'regras' | 'importacao' | 'dados'

/** Ajustes: Perfil, Aparência e avisos, Segurança, Categorias, Regras de importação, Importação e Seus dados. */
export function Ajustes() {
  const { meId, me, people, household } = useViewer()
  const [params, setParams] = useSearchParams()
  const regras = useRegras()
  const categories = useCategories()
  const tabs: readonly TabItem<Tab>[] = [
    { id: 'perfil', label: 'Perfil' },
    { id: 'aparencia', label: 'Aparência e avisos' },
    { id: 'seguranca', label: 'Segurança' },
    { id: 'categorias', label: 'Categorias' },
    { id: 'regras', label: 'Regras de importação', badge: regras.review },
    { id: 'importacao', label: 'Importação' },
    { id: 'dados', label: 'Seus dados' },
  ]
  const tab = pickTab(tabs, params.get('aba'), 'perfil')
  const part = params.get('regras') === 'todas' ? 'todas' : 'revisar'
  const set = (p: Record<string, string | null>) => {
    const n = new URLSearchParams(params)
    for (const [k, v] of Object.entries(p)) { if (v === null) n.delete(k); else n.set(k, v) }
    setParams(n, { replace: true })
  }
  const groups = (categories.data ?? []).filter((c) => !c.archived && c.parent_id === null).length
  const subs = (categories.data ?? []).filter((c) => !c.archived && c.parent_id !== null).length
  const subtitle: Record<Tab, string> = {
    perfil: 'Seu nome, o clima, a casa e o Início',
    aparencia: 'Tema, letra, alertas e lembretes',
    seguranca: 'Duas etapas, permissões e sair',
    categorias: `${groups} ${groups === 1 ? 'grupo' : 'grupos'} · ${subs} ${subs === 1 ? 'subcategoria' : 'subcategorias'} · iguais para a casa toda`,
    regras: `Regras de importação: ${regras.list.length} ${regras.list.length === 1 ? 'regra' : 'regras'}`,
    importacao: 'Como a conferência decide e revisões do que já entrou',
    dados: 'Cópia, restauração e exclusão',
  }
  const other = people.find((p) => p.id !== meId)
  const data = household.data

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageTop title="Ajustes" subtitle={subtitle[tab]} />
      <SectionTabs label="Seções de Ajustes" tabs={tabs} value={tab} onChange={(t) => set({ aba: t === 'perfil' ? null : t, regras: null })} />
      {!me || !data || !meId ? <Esqueleto /> : (
        <>
          {tab === 'perfil' && <Perfil me={me} people={people} />}
          {tab === 'aparencia' && <Aparencia />}
          {tab === 'seguranca' && <Seguranca me={me} people={people} grants={data.grants} />}
          {tab === 'categorias' && <Categorias householdId={data.household.id} />}
          {tab === 'regras' && <Regras part={part} onPart={(p) => set({ regras: p === 'revisar' ? null : p })} />}
          {tab === 'importacao' && <Importacao />}
          {tab === 'dados' && <SeusDados meId={meId} />}
        </>
      )}
      <QuemVe resumo={!other ? 'só você vê' : data && meId && grantFor(data.grants, meId, other.id).can_read ? `${other.name} vê seus dados pessoais` : `${other.name} vê só o que é Casa`}>
          {!other ? 'Só você vê os seus dados.'
            : data && meId && grantFor(data.grants, meId, other.id).can_read
              ? `${other.name} vê o que você marca como Casa e também os seus dados pessoais (liberado em Segurança${grantFor(data.grants, meId, other.id).can_edit ? ', podendo editar' : ', sem editar'}).`
              : `${other.name} vê só o que você marca como Casa (data, descrição, valor, categoria, parcela e quem pagou). Seus bancos, cartões e saldos são só seus.`}
      </QuemVe>
      <VersaoApp aberto={params.get('novidades') === '1'} />
    </div>
  )
}
