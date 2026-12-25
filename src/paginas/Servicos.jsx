import { useState } from 'react'
import { esquemaServico, errosPorCampo } from '../../shared/esquemas.js'
import { useServicos, useSalvar } from '../consultas.js'
import { useUsuario } from '../usuario.js'
import { formatarDuracao, formatarPreco, lerPreco, precoParaCampo } from '../formato.js'
import { useAvisar } from '../componentes/Avisos.jsx'
import Campo, { Marcador } from '../componentes/Campo.jsx'
import Dialogo from '../componentes/Dialogo.jsx'
import Carregando from '../componentes/Carregando.jsx'
import { CabecalhoPagina, ErroFormulario, Etiqueta, Vazio } from '../componentes/Pagina.jsx'
import { useTituloAba } from '../titulo.js'

export default function Servicos() {
  useTituloAba('Serviços')
  const { data: usuario } = useUsuario()
  const lista = useServicos()
  const [aberto, setAberto] = useState(null) // null, 'novo' ou o serviço
  const admin = usuario?.papel === 'admin'

  return (
    <div className="mx-auto max-w-5xl">
      <CabecalhoPagina
        titulo="Serviços"
        subtitulo="Duração e preço usados na agenda."
        acao={admin && <button type="button" className="botao botao-escuro" onClick={() => setAberto('novo')}>+ Novo serviço</button>}
      />
      {!admin && <p className="mb-6 rounded-lg bg-faixa px-4 py-3 text-suave">Só o administrador altera serviços.</p>}

      {lista.isPending && <Carregando />}
      {lista.error && <Carregando erro={lista.error.message} />}
      {lista.data?.itens.length === 0 && <Vazio>Nenhum serviço cadastrado.</Vazio>}

      {lista.data?.itens.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-linha bg-white">
          <div className="hidden grid-cols-[1.6fr_1fr_1fr_1fr_auto] gap-4 border-b border-linha px-5 py-3 text-sm font-bold text-suave uppercase sm:grid" aria-hidden="true">
            <span>Serviço</span><span>Duração</span><span>Preço</span><span>Situação</span><span className="w-16" />
          </div>
          <ul className="divide-y divide-linha">
            {lista.data.itens.map((s) => (
              <li key={s.id} className={`grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-4 sm:grid-cols-[1.6fr_1fr_1fr_1fr_auto] ${s.ativo ? '' : 'text-suave'}`}>
                <span className="font-bold">{s.nome}</span>
                <span className="col-start-1 text-suave sm:col-start-auto">
                  {formatarDuracao(s.duracaoMin)}
                  <span className="sm:hidden"> · {formatarPreco(s.precoCentavos)}</span>
                </span>
                <span className="hidden sm:block">{formatarPreco(s.precoCentavos)}</span>
                <span className="col-start-2 row-start-1 sm:col-start-auto sm:row-start-auto">
                  <Etiqueta tom={s.ativo ? 'verde' : 'neutro'}>{s.ativo ? 'Ativo' : 'Inativo'}</Etiqueta>
                </span>
                <span className="col-start-2 row-start-2 w-16 text-right sm:col-start-auto sm:row-start-auto">
                  {admin && (
                    <button type="button" onClick={() => setAberto(s)} className="font-bold text-verde min-h-11 underline-offset-4 hover:underline" aria-label={`Editar ${s.nome}`}>
                      Editar
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Dialogo aberto={aberto !== null} aoFechar={() => setAberto(null)} titulo={aberto === 'novo' ? 'Novo serviço' : 'Editar serviço'}>
        <FormularioServico servico={aberto === 'novo' ? null : aberto} aoTerminar={() => setAberto(null)} />
      </Dialogo>
    </div>
  )
}

function FormularioServico({ servico, aoTerminar }) {
  const avisar = useAvisar()
  const { salvar } = useSalvar('servicos', ['servicos'])
  const [erros, setErros] = useState({})
  const [dados, setDados] = useState({
    nome: servico?.nome ?? '',
    duracao: servico ? String(servico.duracaoMin) : '30',
    preco: servico ? precoParaCampo(servico.precoCentavos) : '',
    ativo: servico?.ativo ?? true,
  })

  const mudar = (e) => {
    const { name, value, type, checked } = e.target
    setDados({ ...dados, [name]: type === 'checkbox' ? checked : value })
  }

  function enviar(e) {
    e.preventDefault()
    const validacao = esquemaServico.safeParse({
      nome: dados.nome,
      duracaoMin: dados.duracao === '' ? Number.NaN : Number(dados.duracao),
      precoCentavos: lerPreco(dados.preco),
      ativo: dados.ativo,
    })
    if (!validacao.success) return setErros(errosPorCampo(validacao.error))
    setErros({})
    salvar.mutate(
      { id: servico?.id, dados: validacao.data },
      {
        onSuccess: () => {
          avisar(servico ? 'Serviço atualizado.' : 'Serviço cadastrado.')
          aoTerminar()
        },
        onError: (erro) => setErros(erro.campos ?? {}),
      },
    )
  }

  return (
    <form onSubmit={enviar} noValidate className="space-y-5">
      <Campo id="nome" rotulo="Nome do serviço" value={dados.nome} onChange={mudar} erro={erros.nome} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Campo id="duracao" rotulo="Duração (minutos)" type="number" min="10" max="480" step="5" inputMode="numeric" value={dados.duracao} onChange={mudar} erro={erros.duracaoMin} />
        <Campo id="preco" rotulo="Preço (R$)" inputMode="decimal" placeholder="0,00" value={dados.preco} onChange={mudar} erro={erros.precoCentavos} />
      </div>
      <Marcador id="ativo" rotulo="Ativo" dica="Serviços inativos não aparecem ao marcar novos atendimentos." checked={dados.ativo} onChange={mudar} />

      <ErroFormulario erro={salvar.error && !salvar.error.campos ? salvar.error.message : null} />

      <div className="flex flex-wrap justify-end gap-3 pt-2">
        <button type="button" className="botao botao-claro" onClick={aoTerminar}>Cancelar</button>
        <button type="submit" className="botao botao-escuro" disabled={salvar.isPending}>
          {salvar.isPending ? 'Salvando…' : servico ? 'Salvar alterações' : 'Cadastrar serviço'}
        </button>
      </div>
    </form>
  )
}
