import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useAccounts, useCards } from '../../data/finance'
import { useUpdateMyName, type Person } from '../../data/household'
import { useHomePrefs } from '../../data/homePrefs'
import { PersonalizarLista } from '../home/Personalizar'
import { Icon } from '../icons'
import { TwoCol } from '../layout/TwoCol'
import { Badge, Panel } from '../plan/parts'
import { Pessoas } from './Pessoas'
import { Button, Field } from '../ui'

const GUIA = 'https://github.com/duduffernandes/controle-financeiro/blob/main/docs/GUIA.md'

/** Ajustes › Perfil: nome, cidade do clima, a casa, Personalizar o Início; ao lado, instalar e ajuda. */
export function Perfil({ me, people }: { me: Person; people: Person[] }) {
  const other = people.find((p) => p.id !== me.id)
  const accounts = useAccounts(me.id)
  const cards = useCards(me.id)
  const nAcc = (accounts.data ?? []).filter((a) => !a.archived).length
  const nCard = (cards.data ?? []).filter((c) => !c.archived).length
  const main = (
    <>
      <div className="grid min-w-0 gap-4 md:grid-cols-3">
        <SeuNome me={me} />
        <Clima />
        <Panel id="sua-casa" title="Sua casa" icon="house">
          <ul className="flex flex-col divide-y divide-line">
            {people.map((p) => (
              <li key={p.id} className="flex min-h-12 items-center justify-between gap-2 py-1">
                <span className="min-w-0 truncate font-semibold">{p.name}{p.id === me.id && <span className="font-normal text-muted"> (você)</span>}</span>
                <Badge tone={p.role === 'admin' ? 'info' : 'muted'}>{p.role === 'admin' ? 'administrador' : 'membro'}</Badge>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted">Ninguém entra na casa sem convite feito pelo administrador direto no banco de dados.</p>
        </Panel>
      </div>
      <Pessoas ownerId={me.id} />
      <Panel id="personalizar" title="Personalizar o Início" icon="sliders" note="Vale só para você">
        <p className="text-sm text-muted">Escolha quais linhas aparecem e em que ordem.</p>
        <PersonalizarLista />
      </Panel>
    </>
  )
  const side = (
    <>
      <Panel id="sobre-perfil" title="Sobre o perfil" icon="info">
        <p className="text-sm text-muted">
          Seu nome aparece para {other?.name ?? 'o outro membro'} na Casa e no acerto. A cidade e a ordem do Início ficam guardadas só para você.
        </p>
      </Panel>
      <Link to="/contas" className="flex min-h-14 items-center justify-between gap-2 rounded-3xl bg-card px-4 py-3 shadow-[var(--shadow-soft)] hover:bg-card2">
        <span className="flex items-center gap-2"><Icon name="bank" size={18} className="text-muted" />
          <span><strong className="block">Contas e cartões</strong>
            <span className="text-sm text-muted">{nAcc} {nAcc === 1 ? 'conta' : 'contas'} · {nCard} {nCard === 1 ? 'cartão' : 'cartões'}</span></span>
        </span>
        <Icon name="chevronRight" size={18} className="text-muted" />
      </Link>
      <Panel id="instalar" title="Instalar no aparelho" icon="upload">
        <ul className="flex flex-col gap-2 text-sm">
          <li><strong>iPhone (Safari):</strong> botão Compartilhar → “Adicionar à Tela de Início”.</li>
          <li><strong>Android (Chrome):</strong> menu ⋮ → “Instalar app”.</li>
          <li><strong>Windows/Mac (Chrome ou Edge):</strong> ícone de instalar na barra de endereço.</li>
        </ul>
      </Panel>
      <Panel id="ajuda" title="Ajuda" icon="info">
        <a href={GUIA} target="_blank" rel="noopener noreferrer"
          className="inline-flex min-h-11 w-fit items-center rounded-full bg-card2 px-5 font-semibold hover:brightness-95">
          Abrir o guia de uso<span className="sr-only"> (abre em nova aba)</span>
        </a>
      </Panel>
    </>
  )
  return <TwoCol main={main} side={side} sideLabel="Sobre o perfil, instalar e ajuda" sideAfter />
}

function SeuNome({ me }: { me: Person }) {
  const [name, setName] = useState(me.name)
  const update = useUpdateMyName()
  function onSubmit(e: FormEvent) {
    e.preventDefault()
    update.mutate({ userId: me.id, name: name.trim() })
  }
  return (
    <Panel id="seu-nome" title="Seu nome" icon="users">
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <Field label="Como você aparece para a casa" value={name} maxLength={40}
          onChange={(e) => setName(e.target.value)} error={update.isError ? 'Não foi possível salvar.' : null} />
        <Button type="submit" variant="secondary" className="w-fit" disabled={update.isPending || !name.trim() || name.trim() === me.name}>
          Salvar nome
        </Button>
      </form>
      {update.isSuccess && <p role="status" className="text-sm text-ok">Nome salvo.</p>}
    </Panel>
  )
}

/** Cidade do clima do Início. Só o nome da cidade sai do aparelho (para o Open-Meteo). */
function Clima() {
  const { weatherCity, setWeatherCity } = useHomePrefs()
  const [city, setCity] = useState(weatherCity ?? '')
  const [prev, setPrev] = useState(weatherCity)
  if (prev !== weatherCity) { setPrev(weatherCity); setCity(weatherCity ?? '') }
  return (
    <Panel id="clima" title="Clima no Início" icon="sparkles">
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); setWeatherCity(city) }}>
        <Field label="Cidade do clima no Início" hint="Deixe vazio para não mostrar o clima." maxLength={80}
          value={city} onChange={(e) => setCity(e.target.value)} />
        <Button type="submit" variant="secondary" className="w-fit">Salvar cidade</Button>
      </form>
      <p className="text-xs text-muted">Só o nome da cidade vai para um serviço de previsão do tempo gratuito (Open-Meteo). Nenhum dado financeiro sai do app.</p>
    </Panel>
  )
}
