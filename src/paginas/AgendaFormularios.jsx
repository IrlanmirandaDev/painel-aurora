import { useRef, useState } from 'react'
import { NOME_STATUS } from '../../shared/config.js'
import { diaValido, paraHora, paraMinutos } from '../../shared/datas.js'
import { esquemaAgendamento, errosPorCampo } from '../../shared/esquemas.js'
import { mensagemConfirmacao } from '../../shared/mensagem.js'
import { NOME_ACAO, statusPermitidos } from '../../shared/status.js'
import { useAtendimento, useAtrasado, useHorarios, useMudarAgenda, usePacientes, useProfissionais, useServicos } from '../consultas.js'
import { formatarDia, formatarDiaCurto, formatarDuracao, formatarHora, formatarMomentoCurto, formatarPreco } from '../formato.js'
import { TOM_STATUS } from '../cores.js'
import { useAvisar } from '../componentes/Avisos.jsx'
import Campo from '../componentes/Campo.jsx'
import Carregando from '../componentes/Carregando.jsx'
import Dialogo from '../componentes/Dialogo.jsx'
import { ErroFormulario, Etiqueta } from '../componentes/Pagina.jsx'

const podeMudar = (item) => ['agendado', 'confirmado'].includes(item.status)

const AVISO_STATUS = { confirmado: 'Atendimento confirmado.', concluido: 'Presença registrada.', faltou: 'Falta registrada.' }

// Texto do botão de cada mudança de status (concluído ↔ faltou é correção de engano).
export function rotuloStatus(atual, novo) {
  if (novo === 'confirmado') return 'Confirmar'
  if (novo === 'concluido') return atual === 'faltou' ? 'Corrigir: compareceu' : 'Compareceu'
  return atual === 'concluido' ? 'Corrigir: faltou' : 'Faltou'
}

function Informacao({ rotulo, children }) {
  return (
    <div>
      <dt className="text-sm font-bold tracking-wide text-suave uppercase">{rotulo}</dt>
      <dd className="mt-1">{children}</dd>
    </div>
  )
}

const TITULOS = { novo: 'Marcar atendimento', ver: 'Atendimento', remarcar: 'Remarcar atendimento', mensagem: 'Mensagem de confirmação' }

// Janela de atendimento usada na Agenda e no Início.
// janela: null; { tipo: 'novo', inicial }; { tipo: 'ver' | 'remarcar' | 'mensagem', item }.
export function JanelaAtendimento({ janela, aoMudar, agora, hoje, aoSalvo }) {
  const fechar = () => aoMudar(null)
  const ver = (item) => aoMudar({ tipo: 'ver', item })
  const tipo = janela?.tipo
  return (
    <Dialogo aberto={janela !== null} aoFechar={fechar} titulo={TITULOS[tipo]}>
      {tipo === 'ver' && (
        <DetalheAtendimento
          item={janela.item}
          agora={agora}
          aoRemarcar={(item) => aoMudar({ tipo: 'remarcar', item })}
          aoMensagem={(item) => aoMudar({ tipo: 'mensagem', item })}
          aoTerminar={fechar}
        />
      )}
      {tipo === 'mensagem' && <MensagemConfirmacao item={janela.item} agora={agora} aoVoltar={() => ver(janela.item)} />}
      {(tipo === 'novo' || tipo === 'remarcar') && (
        <FormularioAtendimento
          atual={tipo === 'remarcar' ? janela.item : null}
          inicial={janela.inicial}
          hoje={hoje}
          aoVoltar={() => (tipo === 'remarcar' ? ver(janela.item) : fechar())}
          aoTerminar={(salvo) => {
            fechar()
            aoSalvo?.(salvo)
          }}
        />
      )}
    </Dialogo>
  )
}

export function DetalheAtendimento({ item: recebido, agora, aoRemarcar, aoMensagem, aoTerminar }) {
  const avisar = useAvisar()
  const detalhe = useAtendimento(recebido.id) // dados atualizados e histórico
  const item = detalhe.data ?? recebido
  const { cancelar, mudarStatus } = useMudarAgenda()
  const [confirmarCancelamento, setConfirmarCancelamento] = useState(false)
  const permitidos = statusPermitidos(item.status, item.inicio, agora)

  function cancelarAtendimento() {
    cancelar.mutate(item.id, {
      onSuccess: () => {
        avisar('Atendimento cancelado. O horário ficou livre.')
        aoTerminar()
      },
    })
  }

  const statusRef = useRef(null)
  const mudar = (status) =>
    mudarStatus.mutate({ item, status }, {
      onSuccess: () => {
        avisar(AVISO_STATUS[status])
        statusRef.current?.focus() // o botão clicado some: o foco vai para o status novo
      },
    })

  return (
    <div className="space-y-6">
      <dl className="grid gap-5 sm:grid-cols-2">
        <Informacao rotulo="Paciente">
          <span className="block text-lg font-bold">{item.paciente}</span>
          <span className="text-suave">{item.telefone}</span>
        </Informacao>
        <Informacao rotulo="Quando">
          <span className="block font-bold">{formatarDia(item.inicio)}</span>
          <span className="text-suave">{formatarHora(item.inicio)} às {formatarHora(item.fim)}</span>
        </Informacao>
        <Informacao rotulo="Serviço">
          {item.servico}
          <span className="block text-suave">{formatarPreco(item.precoCentavos)}</span>
        </Informacao>
        <Informacao rotulo="Profissional">{item.profissional}</Informacao>
        <Informacao rotulo="Status">
          <span ref={statusRef} tabIndex={-1} className="inline-block rounded-full">
            <Etiqueta tom={TOM_STATUS[item.status]}>{NOME_STATUS[item.status]}</Etiqueta>
          </span>
        </Informacao>
        {item.observacoes && <Informacao rotulo="Observações">{item.observacoes}</Informacao>}
      </dl>

      <ErroFormulario erro={(mudarStatus.error ?? cancelar.error)?.message} />

      {permitidos.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {permitidos.includes('confirmado') && (
            <button type="button" className="botao botao-claro" onClick={() => aoMensagem(item)}>Mensagem de confirmação</button>
          )}
          {permitidos.map((status) => (
            <button
              key={status}
              type="button"
              className={`botao ${status === 'faltou' ? 'botao-claro' : 'botao-escuro'}`}
              onClick={() => mudar(status)}
              disabled={mudarStatus.isPending}
            >
              {rotuloStatus(item.status, status)}
            </button>
          ))}
        </div>
      )}

      {podeMudar(item) && (
        <div className="flex flex-wrap items-center gap-3 border-t border-linha pt-6">
          {confirmarCancelamento ? (
            <>
              <span className="font-medium">Cancelar este atendimento?</span>
              <button type="button" autoFocus className="botao bg-erro text-white hover:bg-erro/90" onClick={cancelarAtendimento} disabled={cancelar.isPending}>
                {cancelar.isPending ? 'Cancelando…' : 'Sim, cancelar'}
              </button>
              <button type="button" className="botao botao-claro" onClick={() => setConfirmarCancelamento(false)}>Não</button>
            </>
          ) : (
            <>
              <button type="button" className="botao botao-claro" onClick={() => aoRemarcar(item)}>Remarcar</button>
              <button type="button" className="ml-auto font-medium text-erro min-h-11 underline-offset-4 hover:underline" onClick={() => setConfirmarCancelamento(true)}>
                Cancelar atendimento
              </button>
            </>
          )}
        </div>
      )}

      <section className="border-t border-linha pt-6">
        <h3 className="mb-3 font-bold">Histórico</h3>
        {detalhe.isPending ? (
          <p className="text-suave">Carregando…</p>
        ) : detalhe.error ? (
          <p className="text-erro">{detalhe.error.message}</p>
        ) : item.historico.length === 0 ? (
          <p className="text-suave">Nenhuma alteração registrada.</p>
        ) : (
          <ol className="space-y-2">
            {item.historico.map((h, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-x-4 text-sm">
                <span><span className="font-bold">{NOME_ACAO[h.acao]}</span> · {h.usuario ?? 'dados de demonstração'}</span>
                <span className="text-suave">{formatarMomentoCurto(h.criadoEm)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}

// Mensagem pronta para a recepção copiar. Projeto demonstrativo: a clínica é fictícia e não tem WhatsApp,
// então não há número nem link; numa clínica real, o botão abriria a conversa com o texto.
export function MensagemConfirmacao({ item, agora, aoVoltar }) {
  const avisar = useAvisar()
  const { mudarStatus } = useMudarAgenda()
  const caixa = useRef(null)
  const texto = mensagemConfirmacao(item)
  const podeConfirmar = statusPermitidos(item.status, item.inicio, agora).includes('confirmado')

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto)
    } catch {
      // Navegador sem acesso à área de transferência (ex.: página sem HTTPS): seleciona para Ctrl+C.
      caixa.current.focus()
      caixa.current.select()
      if (!document.execCommand?.('copy')) return avisar('Texto selecionado: copie pelo menu ou com Ctrl+C.')
    }
    avisar('Mensagem copiada.')
  }

  function confirmar() {
    // Envia o atendimento como foi mostrado no texto: se foi remarcado nesse meio-tempo, a API recusa.
    mudarStatus.mutate({ item, status: 'confirmado' }, {
      onSuccess: () => {
        avisar('Atendimento confirmado.')
        aoVoltar()
      },
    })
  }

  return (
    <div className="space-y-5">
      <p>Para <span className="font-bold">{item.paciente}</span> · <span className="text-suave">{item.telefone}</span></p>
      <div>
        <label htmlFor="texto-mensagem" className="sr-only">Texto da mensagem</label>
        <textarea id="texto-mensagem" ref={caixa} readOnly value={texto} rows={7} className="campo resize-none leading-relaxed" onFocus={(e) => e.target.select()} />
      </div>
      <p className="rounded-lg bg-faixa px-4 py-3 text-sm text-suave">
        Projeto demonstrativo: a clínica é fictícia e não tem WhatsApp. Numa clínica real, este passo abriria a conversa com o paciente já com o texto.
      </p>
      <ErroFormulario erro={mudarStatus.error?.message} />
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" className="botao botao-claro mr-auto" onClick={aoVoltar}>Voltar</button>
        <button type="button" className="botao botao-claro" onClick={copiar}>Copiar mensagem</button>
        {podeConfirmar && (
          <button type="button" className="botao botao-escuro" onClick={confirmar} disabled={mudarStatus.isPending}>
            {mudarStatus.isPending ? 'Salvando…' : 'Paciente confirmou'}
          </button>
        )}
      </div>
    </div>
  )
}

// Marcar (atual = null) ou remarcar (atual = o atendimento). O paciente não muda na remarcação.
export function FormularioAtendimento({ atual, inicial = {}, hoje, aoVoltar, aoTerminar }) {
  const avisar = useAvisar()
  const servicos = useServicos()
  const profissionais = useProfissionais()
  const { salvar } = useMudarAgenda()
  const [erros, setErros] = useState({})
  const [paciente, setPaciente] = useState(atual ? { id: atual.pacienteId, nome: atual.paciente, telefone: atual.telefone } : null)
  const [dados, setDados] = useState({
    servicoId: atual ? String(atual.servicoId) : '',
    profissionalId: atual ? String(atual.profissionalId) : inicial.profissionalId ? String(inicial.profissionalId) : '',
    dia: atual ? atual.inicio.slice(0, 10) : inicial.dia ?? hoje,
    hora: atual ? formatarHora(atual.inicio) : inicial.hora ?? '', // horário desejado; só vale se estiver livre
    observacoes: atual?.observacoes ?? '',
  })

  const horarios = useHorarios({
    profissional: dados.profissionalId,
    servico: dados.servicoId,
    dia: diaValido(dados.dia) ? dados.dia : '',
    paciente: paciente?.id,
    ignorar: atual?.id,
  })
  // Na remarcação, o horário atual continua valendo mesmo fora da grade de 15 em 15 ou já passado (a API confere).
  const horaAtual = atual && dados.dia === atual.inicio.slice(0, 10) && dados.profissionalId === String(atual.profissionalId) ? formatarHora(atual.inicio) : null
  const livres = [...new Set([...(horarios.data?.horarios ?? []), ...(horarios.data && horaAtual ? [horaAtual] : [])])].sort()
  const hora = livres.includes(dados.hora) ? dados.hora : ''

  if (servicos.isPending || profissionais.isPending) return <Carregando />
  if (servicos.error || profissionais.error) return <Carregando erro={(servicos.error ?? profissionais.error).message} />

  // Só ativos, mais o atual de uma remarcação (mesmo que tenha sido desativado depois).
  const opcoesServico = servicos.data.itens.filter((s) => s.ativo || s.id === atual?.servicoId)
  const opcoesProfissional = profissionais.data.itens.filter((p) => p.ativo || p.id === atual?.profissionalId)
  const servico = servicos.data.itens.find((s) => String(s.id) === dados.servicoId)

  // Ao mexer num campo, o erro dele some (o envio confere tudo de novo).
  const limparErro = (campo) => setErros((atuais) => ({ ...atuais, [campo]: undefined }))
  const mudar = (e) => {
    setDados({ ...dados, [e.target.name]: e.target.value })
    limparErro(e.target.name)
  }

  let dicaHora
  if (!dados.servicoId || !dados.profissionalId) dicaHora = 'Escolha o serviço e o profissional para ver os horários livres.'
  else if (!diaValido(dados.dia)) dicaHora = 'Escolha o dia.'
  else if (dados.dia < hoje) dicaHora = 'Este dia já passou. Escolha outro.'
  else if (horarios.error) dicaHora = horarios.error.message
  else if (horarios.data?.fechado) dicaHora = 'A clínica não abre neste dia.'
  else if (horarios.data && livres.length === 0) dicaHora = 'Nenhum horário livre neste dia. Tente outro dia ou profissional.'
  else if (horarios.data && dados.hora && !hora) dicaHora = `${dados.hora} não está livre para esta escolha. Escolha outro horário.`
  else if (hora && servico) dicaHora = `Termina às ${paraHora(paraMinutos(hora) + servico.duracaoMin)}.`

  function enviar(e) {
    e.preventDefault()
    const validacao = esquemaAgendamento.safeParse({
      pacienteId: paciente?.id ?? 0,
      servicoId: Number(dados.servicoId),
      profissionalId: Number(dados.profissionalId),
      dia: dados.dia,
      hora,
      observacoes: dados.observacoes,
    })
    if (!validacao.success) return setErros(errosPorCampo(validacao.error))
    setErros({})
    salvar.mutate(
      { id: atual?.id, dados: validacao.data },
      {
        onSuccess: (salvo) => {
          avisar(`${atual ? 'Remarcado' : 'Marcado'}: ${formatarDiaCurto(salvo.inicio)}, ${formatarHora(salvo.inicio)}.`)
          aoTerminar(salvo)
        },
        onError: (erro) => setErros(erro.campos ?? {}),
      },
    )
  }

  return (
    <form onSubmit={enviar} noValidate className="space-y-5">
      {atual ? (
        <div>
          <p className="mb-2 font-medium">Paciente</p>
          <p className="rounded-lg bg-white px-4 py-3"><span className="font-bold">{atual.paciente}</span> · <span className="text-suave">{atual.telefone}</span></p>
        </div>
      ) : (
        <EscolherPaciente paciente={paciente} aoEscolher={(p) => { setPaciente(p); limparErro('pacienteId') }} erro={erros.pacienteId} />
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <Campo id="servicoId" rotulo="Serviço" como="select" value={dados.servicoId} onChange={mudar} erro={erros.servicoId}>
          <option value="">Escolha</option>
          {opcoesServico.map((s) => (
            <option key={s.id} value={s.id}>{s.nome} · {formatarDuracao(s.duracaoMin)}{s.ativo ? '' : ' (inativo)'}</option>
          ))}
        </Campo>
        <Campo id="profissionalId" rotulo="Profissional" como="select" value={dados.profissionalId} onChange={mudar} erro={erros.profissionalId}>
          <option value="">Escolha</option>
          {opcoesProfissional.map((p) => (
            <option key={p.id} value={p.id}>{p.nome}{p.ativo ? '' : ' (inativo)'}</option>
          ))}
        </Campo>
        <Campo id="dia" rotulo="Dia" type="date" min={hoje} value={dados.dia} onChange={mudar} erro={erros.dia} />
        <Campo
          id="hora"
          rotulo="Horário"
          como="select"
          value={hora}
          onChange={mudar}
          erro={erros.hora}
          dica={dicaHora}
          disabled={!horarios.data || livres.length === 0}
        >
          <option value="">{horarios.isFetching && !horarios.data ? 'Carregando…' : livres.length ? 'Escolha' : '—'}</option>
          {livres.map((h) => <option key={h} value={h}>{h}</option>)}
        </Campo>
      </div>

      {atual?.status === 'confirmado' && (
        <p className="rounded-lg bg-faixa px-4 py-3 text-suave">
          Este atendimento está confirmado. Se mudar o dia, o horário ou o profissional, ele volta para Agendado e precisa ser confirmado de novo.
        </p>
      )}

      <Campo id="observacoes" rotulo="Observações (opcional)" como="textarea" maxLength={500} value={dados.observacoes} onChange={mudar} erro={erros.observacoes} />

      <ErroFormulario erro={salvar.error && !salvar.error.campos ? salvar.error.message : null} />

      <div className="flex flex-wrap justify-end gap-3 pt-2">
        <button type="button" className="botao botao-claro" onClick={aoVoltar}>Voltar</button>
        <button type="submit" className="botao botao-escuro" disabled={salvar.isPending}>
          {salvar.isPending ? 'Salvando…' : atual ? 'Salvar remarcação' : 'Marcar atendimento'}
        </button>
      </div>
    </form>
  )
}

// Busca de paciente por nome ou telefone, com a lista de resultados logo abaixo.
function EscolherPaciente({ paciente, aoEscolher, erro }) {
  const [busca, setBusca] = useState('')
  const buscaAtrasada = useAtrasado(busca.trim())
  const lista = usePacientes(buscaAtrasada, 1)

  if (paciente) {
    return (
      <div>
        <p className="mb-2 font-medium">Paciente</p>
        <div className="flex items-center justify-between gap-3 rounded-lg bg-white px-4 py-3">
          <span className="min-w-0"><span className="font-bold">{paciente.nome}</span> · <span className="text-suave">{paciente.telefone}</span></span>
          <button type="button" autoFocus className="shrink-0 font-bold text-verde min-h-11 underline-offset-4 hover:underline" onClick={() => aoEscolher(null)} aria-label={`Trocar paciente (${paciente.nome})`}>Trocar</button>
        </div>
      </div>
    )
  }

  const resultados = lista.data?.itens.slice(0, 5) ?? []
  return (
    <div>
      <Campo
        id="pacienteId"
        rotulo="Paciente"
        type="search"
        autoComplete="off"
        placeholder="Buscar por nome ou telefone"
        value={busca}
        autoFocus
        onChange={(e) => setBusca(e.target.value)}
        erro={erro}
      />
      <p className="sr-only" aria-live="polite">{lista.data && (lista.data.total === 1 ? '1 paciente encontrado' : `${lista.data.total} pacientes encontrados`)}</p>
      <ul className="mt-2 divide-y divide-linha overflow-hidden rounded-lg border border-linha bg-white" aria-label="Pacientes encontrados">
        {resultados.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => aoEscolher(p)} className="flex w-full flex-wrap justify-between gap-x-3 px-4 py-2.5 text-left hover:bg-faixa">
              <span className="font-medium">{p.nome}</span>
              <span className="text-suave">{p.telefone}</span>
            </button>
          </li>
        ))}
        {lista.data && resultados.length === 0 && (
          <li className="px-4 py-3 text-suave">Nenhum paciente encontrado. Cadastre na página Pacientes.</li>
        )}
        {lista.data?.total > resultados.length && (
          <li className="px-4 py-2 text-sm text-suave">Mostrando {resultados.length} de {lista.data.total}. Digite mais para filtrar.</li>
        )}
      </ul>
    </div>
  )
}
