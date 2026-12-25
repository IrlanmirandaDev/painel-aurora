import { useEffect, useState } from 'react'
import { esquemaPaciente, errosPorCampo, formatarTelefone } from '../../shared/esquemas.js'
import { NOME_STATUS } from '../../shared/config.js'
import { useAtrasado, usePaciente, usePacientes, useSalvar } from '../consultas.js'
import { formatarDiaCurto, formatarHora } from '../formato.js'
import { useAvisar } from '../componentes/Avisos.jsx'
import Campo from '../componentes/Campo.jsx'
import Dialogo from '../componentes/Dialogo.jsx'
import Carregando from '../componentes/Carregando.jsx'
import { CabecalhoPagina, ErroFormulario, Etiqueta, Vazio } from '../componentes/Pagina.jsx'
import { TOM_STATUS } from '../cores.js'
import { useTituloAba } from '../titulo.js'

export default function Pacientes() {
  useTituloAba('Pacientes')
  const [busca, setBusca] = useState('')
  const [pagina, setPagina] = useState(1)
  const [aberto, setAberto] = useState(null) // null = fechado; 'novo' ou o id do paciente
  const buscaAtrasada = useAtrasado(busca.trim())
  const lista = usePacientes(buscaAtrasada, pagina)
  const totalPaginas = lista.data ? Math.max(1, Math.ceil(lista.data.total / lista.data.porPagina)) : 1

  // Se a página atual deixou de existir (ex.: excluiu o único paciente dela), volta para a última.
  useEffect(() => {
    if (lista.data && !lista.isPlaceholderData && pagina > totalPaginas) setPagina(totalPaginas)
  }, [lista.data, lista.isPlaceholderData, pagina, totalPaginas])

  return (
    <div className="mx-auto max-w-5xl">
      <CabecalhoPagina
        titulo="Pacientes"
        subtitulo={lista.data && `${lista.data.total} ${lista.data.total === 1 ? 'paciente' : 'pacientes'}${buscaAtrasada ? ' encontrados' : ' cadastrados'}`}
        acao={<button type="button" className="botao botao-escuro" onClick={() => setAberto('novo')}>+ Novo paciente</button>}
      />

      <div className="mb-6">
        <label htmlFor="busca" className="sr-only">Buscar paciente</label>
        <input
          id="busca"
          type="search"
          className="campo"
          placeholder="Buscar por nome ou telefone"
          value={busca}
          onChange={(e) => {
            setBusca(e.target.value)
            setPagina(1)
          }}
        />
      </div>

      {lista.isPending && <Carregando />}
      {lista.error && <Carregando erro={lista.error.message} />}

      {lista.data && (lista.data.itens.length === 0 ? (
        <Vazio>{buscaAtrasada ? `Nenhum paciente encontrado para "${buscaAtrasada}".` : 'Nenhum paciente cadastrado ainda.'}</Vazio>
      ) : (
        <ul className={`divide-y divide-linha overflow-hidden rounded-2xl border border-linha bg-white transition-opacity ${lista.isPlaceholderData ? 'opacity-60' : ''}`}>
          {lista.data.itens.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => setAberto(p.id)}
                className="grid w-full gap-1 px-5 py-4 text-left transition hover:bg-faixa sm:grid-cols-[1.4fr_1fr_1.2fr] sm:items-center sm:gap-4"
              >
                <span className="font-bold">{p.nome}</span>
                <span className="text-suave">{p.telefone}</span>
                <span className="truncate text-suave">{p.email ?? '—'}</span>
              </button>
            </li>
          ))}
        </ul>
      ))}

      {lista.data && totalPaginas > 1 && (
        <nav aria-label="Páginas" className="mt-6 flex items-center justify-between gap-4">
          <button type="button" className="botao botao-claro" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>← Anterior</button>
          <span className="text-suave">Página {pagina} de {totalPaginas}</span>
          <button type="button" className="botao botao-claro" disabled={pagina >= totalPaginas} onClick={() => setPagina(pagina + 1)}>Próxima →</button>
        </nav>
      )}

      <Dialogo aberto={aberto !== null} aoFechar={() => setAberto(null)} titulo={aberto === 'novo' ? 'Novo paciente' : 'Paciente'}>
        <FormularioPaciente id={aberto === 'novo' ? null : aberto} aoTerminar={() => setAberto(null)} />
      </Dialogo>
    </div>
  )
}

function FormularioPaciente({ id, aoTerminar }) {
  const detalhe = usePaciente(id)
  if (id && detalhe.isPending) return <Carregando />
  if (id && detalhe.error) return <Carregando erro={detalhe.error.message} />
  return <Formulario paciente={detalhe.data} aoTerminar={aoTerminar} />
}

function Formulario({ paciente, aoTerminar }) {
  const avisar = useAvisar()
  const { salvar, excluir } = useSalvar('pacientes', ['pacientes', 'paciente', 'resumo'])
  const [confirmarExclusao, setConfirmarExclusao] = useState(false)
  const [erros, setErros] = useState({})
  const [dados, setDados] = useState({
    nome: paciente?.nome ?? '',
    telefone: paciente?.telefone ?? '',
    email: paciente?.email ?? '',
    observacoes: paciente?.observacoes ?? '',
  })

  const mudar = (e) => {
    const { name, value } = e.target
    setDados({ ...dados, [name]: name === 'telefone' ? formatarTelefone(value) : value })
  }

  function enviar(e) {
    e.preventDefault()
    const validacao = esquemaPaciente.safeParse(dados)
    if (!validacao.success) return setErros(errosPorCampo(validacao.error))
    setErros({})
    salvar.mutate(
      { id: paciente?.id, dados: validacao.data },
      {
        onSuccess: () => {
          avisar(paciente ? 'Paciente atualizado.' : 'Paciente cadastrado.')
          aoTerminar()
        },
        onError: (erro) => setErros(erro.campos ?? {}),
      },
    )
  }

  function excluirPaciente() {
    excluir.mutate(paciente.id, {
      onSuccess: () => {
        avisar('Paciente excluído.')
        aoTerminar()
      },
    })
  }

  const atendimentos = paciente?.atendimentos ?? []

  return (
    <>
      <form onSubmit={enviar} noValidate className="space-y-5">
        <p className="rounded-lg bg-faixa px-4 py-3 text-sm text-suave">Demonstração: use só dados fictícios, como telefone com DDD 00.</p>
        <Campo id="nome" rotulo="Nome completo" autoComplete="off" value={dados.nome} onChange={mudar} erro={erros.nome} />
        <div className="grid gap-5 sm:grid-cols-2">
          <Campo id="telefone" rotulo="Telefone" inputMode="tel" placeholder="(00) 90000-0000" value={dados.telefone} onChange={mudar} erro={erros.telefone} />
          <Campo id="email" rotulo="E-mail (opcional)" type="email" value={dados.email} onChange={mudar} erro={erros.email} />
        </div>
        <Campo id="observacoes" rotulo="Observações (opcional)" como="textarea" maxLength={500} value={dados.observacoes} onChange={mudar} erro={erros.observacoes} dica="Preferência de horário, alergias informadas etc." />

        <ErroFormulario erro={salvar.error && !salvar.error.campos ? salvar.error.message : null} />

        <div className="flex flex-wrap justify-end gap-3 pt-2">
          <button type="button" className="botao botao-claro" onClick={aoTerminar}>Cancelar</button>
          <button type="submit" className="botao botao-escuro" disabled={salvar.isPending}>
            {salvar.isPending ? 'Salvando…' : paciente ? 'Salvar alterações' : 'Cadastrar paciente'}
          </button>
        </div>
      </form>

      {paciente && (
        <section className="mt-8 border-t border-linha pt-6">
          <h3 className="mb-3 font-bold">Atendimentos</h3>
          {atendimentos.length === 0 ? (
            <p className="text-suave">Nenhum atendimento registrado.</p>
          ) : (
            <ul className="space-y-2">
              {atendimentos.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-4 py-3">
                  <span>
                    <span className="font-medium">{formatarDiaCurto(a.inicio)}, {formatarHora(a.inicio)}</span>
                    <span className="block text-sm text-suave">{a.servico} · {a.profissional}</span>
                  </span>
                  <Etiqueta tom={TOM_STATUS[a.status]}>{NOME_STATUS[a.status]}</Etiqueta>
                </li>
              ))}
            </ul>
          )}

          {atendimentos.length === 0 && (
            <div className="mt-6">
              <ErroFormulario erro={excluir.error?.message} />
              {confirmarExclusao ? (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-medium">Excluir {paciente.nome}? Não dá para desfazer.</span>
                  <button type="button" className="botao bg-erro text-white hover:bg-erro/90" onClick={excluirPaciente} disabled={excluir.isPending}>
                    Sim, excluir
                  </button>
                  <button type="button" className="botao botao-claro" onClick={() => setConfirmarExclusao(false)}>Não</button>
                </div>
              ) : (
                <button type="button" className="font-medium text-erro min-h-11 underline-offset-4 hover:underline" onClick={() => setConfirmarExclusao(true)}>
                  Excluir paciente
                </button>
              )}
            </div>
          )}
        </section>
      )}
    </>
  )
}
