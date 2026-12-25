import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { HORARIO, NOME_STATUS } from '../../shared/config.js'
import { diaDaSemana, diaValido, paraHora, paraMinutos, segundaDaSemana, somarDias } from '../../shared/datas.js'
import { useAgenda, useProfissionais, useResumo } from '../consultas.js'
import { formatarDia, formatarDiaCurto, formatarHora, formatarSemana } from '../formato.js'
import { CORES, TOM_STATUS } from '../cores.js'
import Carregando from '../componentes/Carregando.jsx'
import { CabecalhoPagina, Etiqueta, Vazio } from '../componentes/Pagina.jsx'
import { JanelaAtendimento } from './AgendaFormularios.jsx'
import { useTituloAba } from '../titulo.js'

const PX_POR_MIN = 1.6 // altura da grade: 30 minutos = 48px

const minutosDe = (momento) => paraMinutos(formatarHora(momento))
// Hora curta para as faixas estreitas da semana: 08:00 → 8h, 10:30 → 10h30.
const horaCurta = (momento) => formatarHora(momento).replace(/^0?(\d+):(\d\d)$/, (_, h, m) => `${h}h${m === '00' ? '' : m}`)
const horarioDoDia = (dia) => HORARIO[diaDaSemana(dia)] ?? null

// Avança ou volta um dia pulando o domingo, quando a clínica fecha.
function outroDia(dia, passo) {
  let novo = somarDias(dia, passo)
  while (!horarioDoDia(novo)) novo = somarDias(novo, passo)
  return novo
}

const descrever = (a) =>
  `${formatarDiaCurto(a.inicio)}, ${formatarHora(a.inicio)} às ${formatarHora(a.fim)}, ${a.paciente}, ${a.servico} com ${a.profissional}, ${NOME_STATUS[a.status]}`

export default function Agenda() {
  useTituloAba('Agenda')
  const resumo = useResumo()
  const [parametros, setParametros] = useSearchParams()
  const [janela, setJanela] = useState(null) // ver JanelaAtendimento

  // Dia, visão e profissional ficam no endereço: dá para voltar, recarregar e mandar o link.
  const hoje = resumo.data?.hoje
  const dia = diaValido(parametros.get('dia')) ? parametros.get('dia') : hoje
  const visao = parametros.get('visao') === 'semana' ? 'semana' : 'dia'
  const profissionais = useProfissionais()
  // Profissional do endereço só vale se existir na equipe (um link editado à mão não quebra a tela).
  const filtroUrl = parametros.get('profissional') ?? ''
  const filtro = /^[1-9]\d*$/.test(filtroUrl) && (!profissionais.data || profissionais.data.itens.some((p) => String(p.id) === filtroUrl)) ? filtroUrl : ''
  const mudar = (novos) =>
    setParametros((atuais) => {
      const proximos = new URLSearchParams(atuais)
      for (const [chave, valor] of Object.entries(novos)) valor ? proximos.set(chave, valor) : proximos.delete(chave)
      return proximos
    })

  const segunda = dia && segundaDaSemana(dia)
  const dias = !dia ? [] : visao === 'dia' ? [dia] : Array.from({ length: 6 }, (_, i) => somarDias(segunda, i))
  const agenda = useAgenda(dias[0], dias.at(-1), filtro)

  if (resumo.error) return <Carregando erro={resumo.error.message} />
  if (!resumo.data) return <Carregando />

  const itens = agenda.data?.itens ?? []
  const agora = agenda.data?.agora ?? resumo.data.agora
  // Profissionais ativos, mais algum inativo que ainda tenha atendimento no período.
  const equipe = (profissionais.data?.itens ?? [])
    .filter((p) => p.ativo || itens.some((a) => a.profissionalId === p.id))
    .filter((p) => !filtro || String(p.id) === filtro)

  const passo = visao === 'dia' ? 1 : 7
  const navegar = (sentido) => mudar({ dia: visao === 'dia' ? outroDia(dia, sentido) : somarDias(dia, sentido * passo) })
  // Novo atendimento: começa no dia da tela (ou hoje, se ele já passou), pulando dia fechado.
  const marcar = (inicial = {}) => {
    const diaInicial = dia >= hoje ? dia : hoje
    const ativo = profissionais.data?.itens.find((p) => String(p.id) === filtro && p.ativo)
    setJanela({ tipo: 'novo', inicial: { profissionalId: ativo?.id, dia: horarioDoDia(diaInicial) ? diaInicial : outroDia(diaInicial, 1), ...inicial } })
  }

  return (
    <div className="mx-auto max-w-7xl">
      <CabecalhoPagina
        titulo="Agenda"
        subtitulo={visao === 'dia' ? formatarDia(dia) : `Semana de ${formatarSemana(dias[0], dias.at(-1))}`}
        acao={<button type="button" className="botao botao-escuro" onClick={() => marcar()}>+ Marcar atendimento</button>}
      />

      {/* Celular: navegação, visão, e dia + profissional em três linhas. Telas maiores: uma linha só. */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-center">
        <div className="col-span-2 flex items-center gap-1">
          <button type="button" className="botao botao-claro min-w-12 px-4" onClick={() => navegar(-1)} aria-label={visao === 'dia' ? 'Dia anterior' : 'Semana anterior'}>‹</button>
          <button type="button" className="botao botao-claro flex-1 px-5 sm:flex-none" onClick={() => mudar({ dia: '' })} disabled={visao === 'dia' ? dia === hoje : segunda === segundaDaSemana(hoje)}>
            {visao === 'dia' ? 'Hoje' : 'Esta semana'}
          </button>
          <button type="button" className="botao botao-claro min-w-12 px-4" onClick={() => navegar(1)} aria-label={visao === 'dia' ? 'Próximo dia' : 'Próxima semana'}>›</button>
        </div>

        <div role="group" aria-label="Visão" className="col-span-2 grid grid-cols-2 rounded-full border border-linha bg-white p-1 sm:flex">
          {[['dia', 'Dia'], ['semana', 'Semana']].map(([valor, texto]) => (
            <button
              key={valor}
              type="button"
              aria-pressed={visao === valor}
              onClick={() => mudar({ visao: valor === 'semana' ? 'semana' : '' })}
              className={`min-h-11 rounded-full px-5 py-2 font-bold transition ${visao === valor ? 'bg-verde text-white' : 'text-verde hover:bg-faixa'}`}
            >
              {texto}
            </button>
          ))}
        </div>

        <div className="min-w-0">
          <label className="sr-only" htmlFor="ir-para">Ir para o dia</label>
          <input id="ir-para" type="date" className="campo py-2.5 sm:w-auto" value={dia} onChange={(e) => diaValido(e.target.value) && mudar({ dia: e.target.value })} />
        </div>

        <div className="min-w-0 sm:ml-auto">
          <label className="sr-only" htmlFor="filtro-profissional">Profissional</label>
          <select id="filtro-profissional" className="campo py-2.5 sm:w-auto" value={filtro} onChange={(e) => mudar({ profissional: e.target.value })}>
            <option value="">Toda a equipe</option>
            {(profissionais.data?.itens ?? []).map((p) => (
              <option key={p.id} value={p.id}>{p.nome}{p.ativo ? '' : ' (inativo)'}</option>
            ))}
          </select>
        </div>
      </div>

      {agenda.isPending || profissionais.isPending ? (
        <Carregando />
      ) : agenda.error || profissionais.error ? (
        <Carregando erro={(agenda.error ?? profissionais.error).message} />
      ) : (
        <div className={`transition-opacity ${agenda.isPlaceholderData ? 'opacity-60' : ''}`}>
          {filtro === '' && equipe.length > 1 && (
            <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-suave" aria-label="Cores da equipe">
              {equipe.map((p) => (
                <li key={p.id} className="flex items-center gap-2">
                  <span className={`size-3 rounded-full ${CORES[p.cor]?.classes ?? CORES.verde.classes}`} aria-hidden="true" />
                  {p.nome}
                </li>
              ))}
            </ul>
          )}

          <div className="hidden md:block">
            <Grade visao={visao} dias={dias} equipe={equipe} itens={itens} agora={agora} aoAbrir={(item) => setJanela({ tipo: 'ver', item })} aoMarcar={marcar} />
            <Cancelados itens={itens.filter((a) => a.status === 'cancelado')} semana={visao === 'semana'} aoAbrir={(item) => setJanela({ tipo: 'ver', item })} />
          </div>
          <div className="md:hidden">
            <Lista dias={dias} itens={itens} semana={visao === 'semana'} agora={agora} aoAbrir={(item) => setJanela({ tipo: 'ver', item })} />
          </div>
        </div>
      )}

      <JanelaAtendimento
        janela={janela}
        aoMudar={setJanela}
        agora={agora}
        hoje={hoje}
        aoSalvo={(salvo) => {
          // Mostra o dia do atendimento marcado, se ele ficou fora do que está na tela.
          const diaSalvo = salvo.inicio.slice(0, 10)
          if (!dias.includes(diaSalvo)) mudar({ dia: diaSalvo })
        }}
      />
    </div>
  )
}

// Grade com horários na vertical. Visão do dia: uma coluna por profissional.
// Visão da semana: uma coluna por dia, dividida em faixas fixas, uma por profissional.
function Grade({ visao, dias, equipe, itens, agora, aoAbrir, aoMarcar }) {
  const horarios = dias.map(horarioDoDia)
  if (visao === 'dia' && !horarios[0]) return <Vazio>A clínica não abre neste dia.</Vazio>
  if (equipe.length === 0) return <Vazio>Nenhum profissional ativo na equipe.</Vazio>

  const abertos = horarios.filter(Boolean)
  const comeco = Math.min(...abertos.map(([abre]) => paraMinutos(abre)))
  const fim = Math.max(...abertos.map(([, fecha]) => paraMinutos(fecha)))
  const horas = Array.from({ length: (fim - comeco) / 60 + 1 }, (_, i) => comeco + i * 60)
  const ativos = itens.filter((a) => a.status !== 'cancelado')

  const colunas = visao === 'dia'
    ? equipe.map((p) => ({ chave: p.id, titulo: p.nome, dia: dias[0], faixas: [p] }))
    : dias.map((d) => ({ chave: d, titulo: formatarDiaCurto(d), dia: d, faixas: equipe }))

  // A grade rola por dentro (nos dois sentidos): assim o cabeçalho dos dias fica fixo no topo.
  return (
    <div className="max-h-[max(24rem,calc(100dvh-16rem))] overflow-auto rounded-2xl border border-linha bg-white">
      <div className={`grid ${visao === 'semana' && equipe.length > 1 ? 'min-w-[960px]' : 'min-w-[560px]'}`} style={{ gridTemplateColumns: `56px repeat(${colunas.length}, minmax(0, 1fr))` }}>
        <div className="sticky top-0 z-30 border-b border-linha bg-white" />
        {colunas.map((c) => (
          <div key={c.chave} className={`sticky top-0 z-30 border-b border-l border-linha bg-white px-3 py-3 text-center font-bold ${c.dia === agora.slice(0, 10) && visao === 'semana' ? 'text-verde' : ''}`}>
            {c.titulo}
            {visao === 'semana' && c.dia === agora.slice(0, 10) && <span className="block text-sm font-medium text-suave">hoje</span>}
          </div>
        ))}

        <div className="relative" style={{ height: (fim - comeco) * PX_POR_MIN }} aria-hidden="true">
          {horas.slice(0, -1).map((m) => (
            <span key={m} className="absolute right-2 -translate-y-1/2 text-sm text-suave first:translate-y-0" style={{ top: (m - comeco) * PX_POR_MIN }}>
              {paraHora(m)}
            </span>
          ))}
        </div>

        {colunas.map((c) => (
          <Coluna key={c.chave} coluna={c} comeco={comeco} fim={fim} horas={horas} agora={agora} compacta={visao === 'semana'}
            itens={ativos.filter((a) => a.inicio.startsWith(c.dia))} aoAbrir={aoAbrir} aoMarcar={aoMarcar} />
        ))}
      </div>
    </div>
  )
}

function Coluna({ coluna, comeco, fim, horas, agora, compacta, itens, aoAbrir, aoMarcar }) {
  const horario = horarioDoDia(coluna.dia)
  const [abre, fecha] = horario ? horario.map(paraMinutos) : [fim, fim]
  const y = (m) => (m - comeco) * PX_POR_MIN
  const hoje = coluna.dia === agora.slice(0, 10)
  const agoraMin = minutosDe(agora)
  const muitasFaixas = coluna.faixas.length > 1

  return (
    <div className="relative border-l border-linha" style={{ height: (fim - comeco) * PX_POR_MIN }}>
      {/* linhas das horas e meias horas */}
      {horas.map((m) => (
        <div key={m} className="absolute inset-x-0 border-t border-linha" style={{ top: y(m) }} aria-hidden="true" />
      ))}
      {horas.slice(0, -1).map((m) => (
        <div key={`meia-${m}`} className="absolute inset-x-0 border-t border-dashed border-linha/70" style={{ top: y(m + 30) }} aria-hidden="true" />
      ))}
      {/* fora do horário de funcionamento (ex.: sábado à tarde) */}
      {fecha < fim && (
        <div className="absolute inset-x-0 bottom-0 bg-[repeating-linear-gradient(135deg,var(--color-faixa)_0_8px,transparent_8px_16px)]" style={{ top: y(fecha) }} aria-hidden="true">
          <span className="sticky top-16 block p-3 text-center text-sm text-suave">{horario ? `Fecha às ${horario[1]}` : 'Fechado'}</span>
        </div>
      )}

      <div className="absolute inset-0 flex">
        {coluna.faixas.map((p, indice) => (
          <div key={p.id} className={`relative flex-1 ${indice > 0 ? 'border-l border-linha/60' : ''}`}>
            {/* espaços livres: clicar abre o formulário já com dia, hora e profissional.
                Fora do tab: pelo teclado, o botão "Marcar atendimento" faz o mesmo. Profissional inativo não recebe atendimento novo. */}
            {p.ativo && Array.from({ length: Math.max(0, (fecha - abre) / 30) }, (_, i) => abre + i * 30)
              .filter((m) => `${coluna.dia} ${paraHora(m)}` > agora)
              .map((m) => (
                <button
                  key={m}
                  type="button"
                  tabIndex={-1}
                  aria-hidden="true"
                  title={`Marcar às ${paraHora(m)} com ${p.nome}`}
                  onClick={() => aoMarcar({ dia: coluna.dia, hora: paraHora(m), profissionalId: p.id })}
                  className="group absolute inset-x-0 flex items-start justify-center hover:bg-lima/25"
                  style={{ top: y(m), height: 30 * PX_POR_MIN }}
                >
                  <span className="mt-1 hidden text-sm font-bold text-verde group-hover:block">+ {muitasFaixas ? '' : paraHora(m)}</span>
                </button>
              ))}

            {itens.filter((a) => a.profissionalId === p.id).map((a) => {
              const inicio = minutosDe(a.inicio)
              const duracao = minutosDe(a.fim) - inicio
              const passou = a.fim <= agora
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => aoAbrir(a)}
                  aria-label={descrever(a)}
                  title={compacta ? descrever(a) : undefined}
                  className={`absolute inset-x-0.5 z-10 flex flex-col justify-start overflow-hidden rounded-md py-1 ${muitasFaixas ? 'px-0.5 text-center text-[13px]' : 'px-2 text-left text-sm'} leading-tight shadow-sm ring-1 ring-black/5 transition hover:z-20 hover:ring-2 hover:ring-tinta/40 ${passou ? `border-l-4 bg-faixa text-suave ${(CORES[a.cor] ?? CORES.verde).borda}` : (CORES[a.cor] ?? CORES.verde).classes} ${a.status === 'faltou' ? 'line-through' : ''}`}
                  style={{ top: y(inicio) + 1, height: duracao * PX_POR_MIN - 2 }}
                >
                  <span className="block truncate font-bold">
                    {muitasFaixas ? horaCurta(a.inicio) : formatarHora(a.inicio)}
                    {a.status === 'confirmado' && !muitasFaixas && <span aria-hidden="true"> ✓</span>}
                    {!compacta && <span className="font-medium"> · {a.paciente}</span>}
                  </span>
                  {!compacta && duracao >= 30 && <span className="block truncate">{a.servico}</span>}
                  {compacta && !muitasFaixas && <span className="block truncate font-medium">{a.paciente.split(' ')[0]}</span>}
                </button>
              )
            })}
          </div>
        ))}
      </div>

      {hoje && agoraMin >= comeco && agoraMin <= fim && (
        <div className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-erro" style={{ top: y(agoraMin) }} aria-hidden="true">
          <span className="absolute -top-[5px] -left-[5px] size-2 rounded-full bg-erro" />
        </div>
      )}
    </div>
  )
}

function Cancelados({ itens, semana, aoAbrir }) {
  if (itens.length === 0) return null
  return (
    <section className="mt-6">
      <h2 className="mb-3 font-bold text-suave">Cancelados ({itens.length})</h2>
      <ul className="flex flex-wrap gap-2">
        {itens.map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => aoAbrir(a)} className="min-h-11 rounded-full border border-linha bg-white px-4 py-2 text-sm text-suave line-through decoration-suave/50 hover:border-verde">
              {semana && `${formatarDiaCurto(a.inicio)}, `}{formatarHora(a.inicio)} · {a.paciente} · {a.profissional}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

// Celular: lista em ordem de horário (na semana, separada por dia).
function Lista({ dias, itens, semana, agora, aoAbrir }) {
  return (
    <div className="space-y-6">
      {dias.map((d) => {
        const doDia = itens.filter((a) => a.inicio.startsWith(d))
        const aberto = horarioDoDia(d)
        return (
          <section key={d} aria-label={semana ? formatarDia(d) : undefined}>
            {semana && <h2 className="mb-2 font-bold">{formatarDia(d)}{d === agora.slice(0, 10) && <span className="font-medium text-suave"> · hoje</span>}</h2>}
            {!aberto ? (
              <Vazio>A clínica não abre neste dia.</Vazio>
            ) : doDia.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-linha p-5 text-center text-suave">Nenhum atendimento.</p>
            ) : (
              <ul className="divide-y divide-linha overflow-hidden rounded-2xl border border-linha bg-white">
                {doDia.map((a) => (
                  <li key={a.id}>
                    <button type="button" onClick={() => aoAbrir(a)} className={`flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-faixa ${a.fim <= agora || a.status === 'cancelado' ? 'text-suave' : ''}`}>
                      <span className={`w-1.5 self-stretch rounded-full ${CORES[a.cor]?.classes ?? CORES.verde.classes}`} aria-hidden="true" />
                      <span className="w-14 shrink-0 font-bold">
                        {formatarHora(a.inicio)}
                        <span className="block text-sm font-normal text-suave">{formatarHora(a.fim)}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate font-bold ${a.status === 'cancelado' ? 'line-through' : ''}`}>{a.paciente}</span>
                        <span className="block truncate text-sm text-suave">{a.servico} · {a.profissional}</span>
                        {a.status !== 'agendado' && <span className="mt-1.5 block"><Etiqueta tom={TOM_STATUS[a.status]}>{NOME_STATUS[a.status]}</Etiqueta></span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}
