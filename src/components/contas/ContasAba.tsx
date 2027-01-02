import { useState } from 'react'
import { Fit } from '../Fit'
import { Link } from 'react-router'
import { checkAgainstBank } from '../../domain/accountsView'
import { monthEndBalances, monthsBack } from '../../domain/analysis'
import { formatDateBR, todayInSaoPaulo } from '../../lib/dates'
import { ACCOUNT_TYPE_LABEL } from '../../lib/labels'
import { formatCents, parseBRLToCents, type Cents } from '../../lib/money'
import { monthOf } from '../../lib/months'
import { useMedia } from '../../lib/useMedia'
import { usePrefs } from '../../lib/PrefsContext'
import { ColumnChart } from '../charts'
import { Icon } from '../icons'
import { Sheet } from '../layout/Sheet'
import { TwoCol } from '../layout/TwoCol'
import { Money } from '../Money'
import { Badge, Panel, PaceBar, Tile, Tiles, panel } from '../plan/parts'
import { Button, Field, Notice, Vazio, vazioLink } from '../ui'
import type { ContasData } from './useContas'
import { SelosImportacao, UltimaImportacao } from '../importar/UltimaImportacao'

const SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
type Acc = ContasData['accounts'][number]

/** Contas e cartões › Contas: caixas por conta, saldo no fim do mês, importações e Conferir saldo. */
export function ContasAba({ d, readOnly, selected, onSelect, onEdit, onNew }: {
  d: ContasData; readOnly: boolean; selected: string | null; onSelect: (id: string) => void
  onEdit: (id: string) => void; onNew: () => void
}) {
  const wide = useMedia('(min-width: 1024px)')
  const [checking, setChecking] = useState<string | null>(null)
  const current = d.accounts.find((a) => a.row.id === selected) ?? d.accounts[0] ?? null
  const total = d.accounts.reduce((s, a) => s + a.balance, 0)
  const overdraftUsed = d.accounts.filter((a) => a.row.type === 'checking').reduce((s, a) => s + Math.max(0, -a.balance), 0)
  const checkTarget = d.accounts.find((a) => a.row.id === checking) ?? null

  if (d.accounts.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        <Notice tone="info">Nenhuma conta cadastrada. Comece pela conta que você mais usa.</Notice>
        {!readOnly && <Button className="w-fit" onClick={onNew}>+ Cadastrar conta</Button>}
      </div>
    )
  }

  const main = (
    <>
      <ul aria-label="Suas contas" className="grid min-w-0 gap-4 md:grid-cols-2">
        {d.accounts.map((a) => (
          <li key={a.row.id} className="min-w-0">
            <AccountBox a={a} wide={wide} active={wide && current?.row.id === a.row.id} readOnly={readOnly}
              onSelect={() => onSelect(a.row.id)} onEdit={() => onEdit(a.row.id)} onCheck={() => setChecking(a.row.id)} />
          </li>
        ))}
      </ul>
      {/* Botão pequeno no fim da lista (02/01/27): não ocupa o lugar de uma conta */}
      {!readOnly && (
        <button type="button" onClick={onNew}
          className="flex min-h-11 w-fit items-center gap-2 rounded-full border border-dashed border-line px-4 text-sm font-semibold text-brand hover:bg-card">
          <Icon name="plus" size={16} /> Nova conta<span className="sr-only">: só o apelido, o banco e o saldo de hoje</span>
        </button>
      )}
      {current && <Historico d={d} a={current} />}
    </>
  )

  const side = (
    <>
      <Panel id="suas-contas" title="Suas contas" icon="bank">
        <Tiles>
          <Tile label="Saldo total" tone={total < 0 ? 'bad' : 'ok'}><Money cents={total} /></Tile>
          <Tile label="Limite usado" tone={overdraftUsed > 0 ? 'warn' : undefined}><Money cents={overdraftUsed} /></Tile>
        </Tiles>
        <p className="text-xs text-muted">Saldo calculado pelo app: o saldo informado mais tudo que entrou e saiu depois.</p>
      </Panel>
      {current && (
        <Panel id="conferir-saldo-aside" title={`Conferir saldo · ${current.row.nickname}`} icon="check">
          <Conferir key={current.row.id} appCents={current.balance} what="saldo" />
        </Panel>
      )}
    </>
  )

  return (
    <>
      {wide ? <TwoCol main={main} side={side} sideLabel="Resumo e conferir saldo" /> : <div className="flex flex-col gap-4">{main}</div>}
      {!wide && (
        <Sheet open={checkTarget !== null} onClose={() => setChecking(null)} title={`Conferir saldo · ${checkTarget?.row.nickname ?? ''}`}>
          {checkTarget && <Conferir appCents={checkTarget.balance} what="saldo" />}
        </Sheet>
      )}
    </>
  )
}

function AccountBox({ a, wide, active, readOnly, onSelect, onEdit, onCheck }: {
  a: Acc; wide: boolean; active: boolean; readOnly: boolean; onSelect: () => void; onEdit: () => void; onCheck: () => void
}) {
  const r = a.row
  const limit = r.type === 'checking' ? r.overdraft_limit_cents : null
  const used = limit && limit > 0 ? Math.min(100, (Math.max(0, -a.balance) / limit) * 100) : 0
  const id = `conta-${r.id}`
  return (
    <section aria-labelledby={id} className={`${panel} h-full ${active ? 'ring-2 ring-brand' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <h2 id={id} className="flex min-w-0 items-center gap-2 font-bold">
          <Icon name={r.type === 'checking' ? 'bank' : 'wallet'} size={18} className="shrink-0 text-muted" />
          <span className="truncate">{r.nickname}</span>
        </h2>
        <Badge tone="muted">{ACCOUNT_TYPE_LABEL[r.type]}</Badge>
      </div>
      <p className="text-xs text-muted">{r.institution} · saldo hoje</p>
      <p className={`num text-3xl font-extrabold ${a.balance < 0 ? 'text-bad' : ''}`}><Fit><Money cents={a.balance} /></Fit></p>
      {limit !== null && limit > 0 ? (
        <>
          <PaceBar pct={used} tone={used >= 80 ? 'bad' : used > 0 ? 'warn' : 'ok'} label={`${r.nickname}: ${Math.round(used)}% do limite da conta usado`} />
          <p className="text-xs text-muted">Limite usado <Money cents={Math.max(0, -a.balance)} /> de <Money cents={limit} /> (não entra no disponível)</p>
        </>
      ) : r.type === 'checking' ? <p className="text-xs text-muted">Sem limite cadastrado</p> : null}
      <Tiles>
        <Tile label="Último extrato" tone={a.stale ? 'warn' : undefined}>{a.last ? formatDateBR(todayInSaoPaulo(new Date(a.last.created_at))).slice(0, 5) : '—'}</Tile>
        <Tile label="Por mês">{a.perMonth !== null ? `~${a.perMonth} lanç.` : '—'}</Tile>
      </Tiles>
      {a.stale !== null && (
        <p className="flex flex-wrap items-center gap-1 rounded-2xl bg-warn-bg px-3 py-2 text-sm">
          {a.stale} dias sem extrato ·
          <Link to="/importar" className="font-semibold text-brand underline-offset-2 hover:underline">Importar<span className="sr-only"> o extrato de {r.nickname}</span> ›</Link>
        </p>
      )}
      <div className="mt-auto flex flex-wrap gap-2">
        {wide ? (
          <Button variant="secondary" aria-pressed={active} onClick={onSelect}>
            {active ? 'Selecionada' : 'Conferir e ver histórico'}<span className="sr-only"> de {r.nickname}</span>
          </Button>
        ) : <Button onClick={onCheck}>Conferir saldo<span className="sr-only"> de {r.nickname}</span></Button>}
        <Link to={`/lancamentos?origem=conta`} className="inline-flex min-h-11 items-center rounded-full px-4 font-semibold text-brand hover:bg-card2">
          Ver lançamentos<span className="sr-only"> de {r.nickname}</span>
        </Link>
        {!readOnly && <Button variant="ghost" onClick={onEdit}>Editar<span className="sr-only"> {r.nickname}</span></Button>}
      </div>
    </section>
  )
}

function Historico({ d, a }: { d: ContasData; a: Acc }) {
  const month = monthOf(d.today)
  const { prefs } = usePrefs()
  // Os N meses do "Comparar com" + o mês atual
  const months = monthsBack(month, prefs.averageWindow + 1)
  const mine = d.all.filter((t) => t.accountId === a.row.id)
  const first = [monthOf(a.row.reference_date), ...mine.map((t) => monthOf(t.date))].sort()[0] ?? null
  const series = monthEndBalances([a.lite], d.all, months, first, d.today)
  const imports = d.batches.filter((b) => b.account_id === a.row.id).slice(0, 4)
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      <Panel id="saldo-fim-mes" title={`Saldo no fim do mês · ${a.row.nickname}`} icon="chart">
        <ColumnChart labels height={170} caption={`Saldo de ${a.row.nickname} no fim de cada mês`} average={null}
          columns={series.map((m) => ({ key: m.month, label: SHORT[Number(m.month.slice(5, 7)) - 1] ?? '', cents: m.cents, tone: (m.cents ?? 0) < 0 ? 'bad' : 'brand' }))} />
      </Panel>
      <Panel id="importacoes" title="Últimas importações" icon="upload">
        {imports.length === 0 ? <Vazio icon="upload" action={<Link to="/importar" className={vazioLink}>Importar agora ›</Link>}>Nenhum extrato importado nesta conta ainda.</Vazio> : (
          <>
          <UltimaImportacao batch={imports[0] ?? null} today={d.today} behind={d.behind('account', a.row.id)} kind="account" />
          <ul className="flex flex-col divide-y divide-line text-sm">
            {imports.map((b) => (
              <li key={b.id} className="flex flex-col gap-1 py-2">
                <strong className="block">{b.file_name ?? 'Extrato importado'}</strong>
                <span className="text-muted">
                  {formatDateBR(todayInSaoPaulo(new Date(b.created_at))).slice(0, 5)}
                  {b.period_start && b.period_end ? ` · de ${formatDateBR(b.period_start).slice(0, 5)} a ${formatDateBR(b.period_end).slice(0, 5)}` : ''}
                </span>
                <SelosImportacao batch={b} />
              </li>
            ))}
          </ul>
          </>
        )}
        <Link to="/importar" className="w-fit font-semibold text-brand underline-offset-2 hover:underline">Importar arquivo ›</Link>
      </Panel>
    </div>
  )
}

/**
 * Conferir saldo / fatura: a pessoa digita o que o app do banco mostra e vê se bate.
 * Só mostra; não cria lançamento e não guarda o valor digitado (escolha do Eduardo).
 */
export function Conferir({ appCents, what }: { appCents: Cents; what: 'saldo' | 'fatura' }) {
  const [text, setText] = useState('')
  const [result, setResult] = useState<ReturnType<typeof checkAgainstBank> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const label = what === 'saldo' ? 'Saldo no banco' : 'Fatura aberta no banco'
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => {
      e.preventDefault()
      const cents = parseBRLToCents(text)
      if (cents === null) { setResult(null); return setError('Valor inválido. Exemplo: 1.234,56 ou -50,00') }
      setError(null)
      setResult(checkAgainstBank(appCents, cents))
    }}>
      <p className="text-sm text-muted">
        O app calcula <strong className="text-ink"><Money cents={appCents} /></strong>. Digite o {what === 'saldo' ? 'saldo' : 'valor da fatura aberta'} que aparece no app do banco.
      </p>
      <Field label={label} inputMode="decimal" value={text} onChange={(e) => { setText(e.target.value); setResult(null) }} placeholder="0,00" error={error} />
      <Button type="submit">Conferir</Button>
      <div aria-live="polite">
        {result?.ok && <Notice tone="ok">Bateu com o banco.</Notice>}
        {result && !result.ok && (
          <Notice tone="warn">
            <p>O banco mostra <strong>{formatCents(Math.abs(result.diffCents))} {result.diffCents > 0 ? 'a mais' : 'a menos'}</strong> que o app.
              {what === 'saldo' ? ' Falta algum lançamento: importe o arquivo para achar.' : ' Falta alguma compra: importe a fatura para achar.'}</p>
            <Link to="/importar" className="mt-1 inline-block font-semibold text-brand underline-offset-2 hover:underline">Importar arquivo ›</Link>
          </Notice>
        )}
      </div>
      <p className="text-xs text-muted">Só confere: não cria lançamento e não guarda o valor digitado.</p>
    </form>
  )
}
