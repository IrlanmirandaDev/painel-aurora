import { useState } from 'react'
import { Link } from 'react-router'
import { NOME_STATUS } from '../../shared/config.js'
import { somarDias } from '../../shared/datas.js'
import { statusPermitidos } from '../../shared/status.js'
import { useMudarAgenda, usePainel } from '../consultas.js'
import { useUsuario } from '../usuario.js'
import { formatarDia, formatarDiaCurto, formatarDuracao, formatarHora, formatarPreco, formatarSemana, hojeNoNavegador, saudacao } from '../formato.js'
import { CORES, TOM_STATUS } from '../cores.js'
import { useAvisar } from '../componentes/Avisos.jsx'
import { useTituloAba } from '../titulo.js'
import Carregando from '../componentes/Carregando.jsx'
import { Etiqueta } from '../componentes/Pagina.jsx'
import { JanelaAtendimento, rotuloStatus } from './AgendaFormularios.jsx'

const AVISO_STATUS = { confirmado: 'Atendimento confirmado.', concluido: 'Presença registrada.', faltou: 'Falta registrada.' }
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`

function Numero({ titulo, valor, detalhe }) {
  return (
    <section className="rounded-2xl border border-linha bg-white p-6">
      <h2 className="text-sm font-bold tracking-wide text-suave uppercase">{titulo}</h2>
      <p className="mt-3 font-titulo text-5xl font-semibold">{valor}</p>
      {detalhe && <p className="mt-2 text-suave">{detalhe}</p>}
    </section>
  )
}

function Bloco({ titulo, subtitulo, children }) {
  return (
    <section>
      <h2 className="font-titulo text-2xl font-semibold tracking-tight">{titulo}</h2>
      {subtitulo && <p className="mt-1 text-suave">{subtitulo}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

const botaoPequeno = 'min-h-11 rounded-full border border-linha bg-white px-4 py-2 text-sm font-bold text-verde transition hover:border-verde disabled:opacity-60'

export default function Inicio() {
  useTituloAba('Início')
  const { data: usuario } = useUsuario()
  const painel = usePainel()
  const avisar = useAvisar()
  const { mudarStatus } = useMudarAgenda()
  const [janela, setJanela] = useState(null)

  const dados = painel.data
  const hoje = dados?.hoje ?? hojeNoNavegador() // a data da clínica vem da API
  const primeiroNome = usuario?.nome.split(' ')[0]
  const mudar = (item, status) =>
    mudarStatus.mutate({ item, status }, {
      onSuccess: () => avisar(AVISO_STATUS[status]),
      onError: (erro) => avisar(erro.message), // ex.: o horário começou ou outro computador já registrou
    })

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-suave">{formatarDia(hoje)}</p>
          <h1 className="mt-1 font-titulo text-4xl font-semibold tracking-tight">
            {saudacao(dados ? Number(dados.agora.slice(11, 13)) : undefined)}, {primeiroNome}
          </h1>
        </div>
        <Link to="/agenda" className="botao botao-claro">Abrir agenda</Link>
      </div>

      {painel.isPending && <Carregando />}
      {painel.error && <Carregando erro={painel.error.message} />}

      {dados && (() => {
        const c = dados.contagemHoje
        const totalHoje = dados.atendimentosHoje.length - c.cancelado
        const amanha = dados.proximoDia === somarDias(hoje, 1)
        const rotuloProximoDia = amanha ? 'amanhã' : formatarDiaCurto(dados.proximoDia)
        const resumoHoje = [
          c.confirmado && plural(c.confirmado, 'confirmado', 'confirmados'),
          c.agendado && `${c.agendado} a confirmar`,
          c.concluido && plural(c.concluido, 'concluído', 'concluídos'),
          c.faltou && plural(c.faltou, 'falta', 'faltas'),
        ].filter(Boolean).join(' · ')

        return (
          <>
            <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
              <Numero titulo="Atendimentos hoje" valor={totalHoje} detalhe={resumoHoje || 'Nenhum atendimento hoje.'} />
              <Numero
                titulo={`A confirmar ${amanha ? 'amanhã' : `(${rotuloProximoDia})`}`}
                valor={dados.confirmarProximoDia.length}
                detalhe={`de ${plural(dados.totalProximoDia, 'atendimento', 'atendimentos')}`}
              />
              <Numero
                titulo={`Faltas em ${dados.faltas.dias} dias`}
                valor={dados.faltas.percentual === null ? '—' : `${dados.faltas.percentual}%`}
                detalhe={dados.faltas.encerrados ? `${dados.faltas.faltas} de ${plural(dados.faltas.encerrados, 'atendimento', 'atendimentos')}` : 'Sem atendimentos encerrados.'}
              />
              <Numero
                titulo="Concluído no mês"
                valor={<span className="text-4xl">{formatarPreco(dados.concluidosMes.valorCentavos, { centavos: false })}</span>}
                detalhe={`${plural(dados.concluidosMes.quantidade, 'atendimento', 'atendimentos')} · preço atual, fictício`}
              />
            </div>

            <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <Bloco titulo="Hoje" subtitulo="Confirme, registre presença ou falta sem abrir a agenda.">
                <ListaHoje dados={dados} aoAbrir={(a) => setJanela({ tipo: 'ver', item: a })} aoMudar={mudar} ocupado={mudarStatus.isPending} />
              </Bloco>

              <div className="space-y-10">
                <Bloco titulo={`Confirmar ${rotuloProximoDia}`} subtitulo={amanha ? undefined : 'Próximo dia de atendimento.'}>
                  {dados.confirmarProximoDia.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-linha p-6 text-center text-suave">
                      {dados.totalProximoDia ? 'Todos os atendimentos já estão confirmados.' : 'Nenhum atendimento marcado.'}
                    </p>
                  ) : (
                    <ul className="divide-y divide-linha overflow-hidden rounded-2xl border border-linha bg-white">
                      {dados.confirmarProximoDia.map((a) => (
                        <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
                          <button type="button" onClick={() => setJanela({ tipo: 'ver', item: a })} className="min-w-0 text-left">
                            <span className="block truncate font-bold"><span className="tabular-nums">{formatarHora(a.inicio)}</span> · {a.paciente}</span>
                            <span className="block truncate text-sm text-suave">{a.servico} · {a.profissional}</span>
                          </button>
                          <button type="button" className={botaoPequeno} onClick={() => setJanela({ tipo: 'mensagem', item: a })} aria-label={`Mensagem de confirmação para ${a.paciente}`}>
                            Mensagem
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </Bloco>

                <Bloco titulo="Ocupação da semana" subtitulo={`${formatarSemana(dados.ocupacao.de, dados.ocupacao.ate)} · horas marcadas sobre ${formatarDuracao(dados.ocupacao.minutosAbertos)} de funcionamento`}>
                  <ul className="space-y-4 rounded-2xl border border-linha bg-white p-5">
                    {dados.ocupacao.profissionais.map((p) => (
                      <li key={p.id}>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                          <span className="font-medium">{p.nome}</span>
                          <span className="text-sm text-suave tabular-nums"><span className="text-base font-bold text-tinta">{p.percentual}%</span> · {formatarDuracao(p.minutos)}</span>
                        </div>
                        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-verde/15" aria-hidden="true">
                          <div className="h-full rounded-full bg-verde" style={{ width: `${Math.min(100, p.percentual)}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                </Bloco>
              </div>
            </div>
          </>
        )
      })()}

      <JanelaAtendimento janela={janela} aoMudar={setJanela} agora={dados?.agora ?? ''} hoje={hoje} />
    </div>
  )
}

// Atendimentos de hoje: primeiro o que falta resolver; os encerrados ficam atrás de um botão.
function ListaHoje({ dados, aoAbrir, aoMudar, ocupado }) {
  const [verEncerrados, setVerEncerrados] = useState(false)
  const lista = dados.atendimentosHoje
  if (lista.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-linha p-6 text-center text-suave">
        Nenhum atendimento hoje.
        {dados.proximo && <> Próximo: {formatarDiaCurto(dados.proximo.inicio)}, {formatarHora(dados.proximo.inicio)}, {dados.proximo.paciente}.</>}
      </p>
    )
  }
  const pendentes = lista.filter((a) => ['agendado', 'confirmado'].includes(a.status))
  const encerrados = lista.filter((a) => !pendentes.includes(a))
  const visiveis = verEncerrados ? [...pendentes, ...encerrados] : pendentes // pendentes sempre no topo

  return (
    <div className="space-y-3">
      {pendentes.length === 0 && !verEncerrados && (
        <p className="rounded-2xl border border-dashed border-linha p-6 text-center text-suave">Todos os atendimentos de hoje já foram encerrados.</p>
      )}
      {visiveis.length > 0 && (
        <ul className="divide-y divide-linha overflow-hidden rounded-2xl border border-linha bg-white">
          {visiveis.map((a) => (
            <LinhaHoje key={a.id} a={a} agora={dados.agora} proximo={dados.proximo?.id === a.id} aoAbrir={aoAbrir} aoMudar={aoMudar} ocupado={ocupado} />
          ))}
        </ul>
      )}
      {encerrados.length > 0 && (
        <button type="button" className="font-bold text-verde min-h-11 underline-offset-4 hover:underline" aria-expanded={verEncerrados} onClick={() => setVerEncerrados(!verEncerrados)}>
          {verEncerrados ? 'Mostrar só os pendentes' : `Ver encerrados (${encerrados.length})`}
        </button>
      )}
    </div>
  )
}

function LinhaHoje({ a, agora, proximo, aoAbrir, aoMudar, ocupado }) {
  // No painel, só as ações do dia a dia; correções (compareceu ↔ faltou) ficam no detalhe.
  const acoes = ['agendado', 'confirmado'].includes(a.status) ? statusPermitidos(a.status, a.inicio, agora) : []
  return (
    <li className={`flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 ${proximo ? 'bg-lima/25' : ''}`}>
      <button type="button" onClick={() => aoAbrir(a)} className="flex min-w-0 basis-full items-center gap-4 text-left">
        <span className={`w-1.5 self-stretch rounded-full ${CORES[a.cor]?.classes ?? CORES.verde.classes}`} aria-hidden="true" />
        <span className="w-14 shrink-0 font-bold tabular-nums">
          {formatarHora(a.inicio)}
          <span className="block text-sm font-normal text-suave">{formatarHora(a.fim)}</span>
        </span>
        <span className="min-w-0">
          <span className={`block truncate font-bold ${a.status === 'cancelado' ? 'text-suave line-through' : ''}`}>
            {a.paciente}
            {proximo && <span className="ml-2 align-middle text-sm font-bold text-verde">· próximo</span>}
          </span>
          <span className="block truncate text-sm text-suave">{a.servico} · {a.profissional}</span>
        </span>
      </button>
      {/* ações numa linha própria, alinhadas ao nome (depois da barra de cor e do horário) */}
      <div className="flex flex-wrap items-center gap-2 pl-[94px]">
        {acoes.length === 0 && <Etiqueta tom={TOM_STATUS[a.status]}>{NOME_STATUS[a.status]}</Etiqueta>}
        {acoes.length > 0 && a.status === 'confirmado' && <Etiqueta tom="verde">Confirmado</Etiqueta>}
        {acoes.map((status) => (
          <button key={status} type="button" className={botaoPequeno} disabled={ocupado} onClick={() => aoMudar(a, status)}
            aria-label={`${rotuloStatus(a.status, status)}: ${a.paciente}, ${formatarHora(a.inicio)}`}>
            {rotuloStatus(a.status, status)}
          </button>
        ))}
      </div>
    </li>
  )
}
