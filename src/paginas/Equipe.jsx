import { useState } from 'react'
import { esquemaProfissional, errosPorCampo, CORES_PROFISSIONAL } from '../../shared/esquemas.js'
import { useProfissionais, useSalvar } from '../consultas.js'
import { useUsuario } from '../usuario.js'
import { CORES, iniciais } from '../cores.js'
import { useAvisar } from '../componentes/Avisos.jsx'
import Campo, { Marcador } from '../componentes/Campo.jsx'
import Dialogo from '../componentes/Dialogo.jsx'
import Carregando from '../componentes/Carregando.jsx'
import { CabecalhoPagina, ErroFormulario, Etiqueta, Vazio } from '../componentes/Pagina.jsx'
import { useTituloAba } from '../titulo.js'

export function Avatar({ nome, cor, className = 'size-16 text-2xl' }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-full font-serifa ${CORES[cor]?.classes ?? CORES.verde.classes} ${className}`} aria-hidden="true">
      {iniciais(nome)}
    </span>
  )
}

export default function Equipe() {
  useTituloAba('Equipe')
  const { data: usuario } = useUsuario()
  const lista = useProfissionais()
  const [aberto, setAberto] = useState(null)
  const admin = usuario?.papel === 'admin'

  return (
    <div className="mx-auto max-w-5xl">
      <CabecalhoPagina
        titulo="Equipe"
        subtitulo="Profissionais que atendem na clínica."
        acao={admin && <button type="button" className="botao botao-escuro" onClick={() => setAberto('novo')}>+ Novo profissional</button>}
      />
      {!admin && <p className="mb-6 rounded-lg bg-faixa px-4 py-3 text-suave">Só o administrador altera a equipe.</p>}

      {lista.isPending && <Carregando />}
      {lista.error && <Carregando erro={lista.error.message} />}
      {lista.data?.itens.length === 0 && <Vazio>Nenhum profissional cadastrado.</Vazio>}

      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {lista.data?.itens.map((p) => (
          <li key={p.id} className={`flex items-center gap-4 rounded-2xl border border-linha p-5 ${p.ativo ? 'bg-white' : 'bg-faixa'}`}>
            <Avatar nome={p.nome} cor={p.cor} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-bold">{p.nome}</p>
              <p className="text-suave">{p.area}</p>
              <div className="mt-2 flex items-center gap-3">
                {!p.ativo && <Etiqueta>Inativo</Etiqueta>}
                {admin && (
                  <button type="button" onClick={() => setAberto(p)} className="font-bold text-verde min-h-11 underline-offset-4 hover:underline" aria-label={`Editar ${p.nome}`}>
                    Editar
                  </button>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>

      <Dialogo aberto={aberto !== null} aoFechar={() => setAberto(null)} titulo={aberto === 'novo' ? 'Novo profissional' : 'Editar profissional'}>
        <FormularioProfissional profissional={aberto === 'novo' ? null : aberto} aoTerminar={() => setAberto(null)} />
      </Dialogo>
    </div>
  )
}

function FormularioProfissional({ profissional, aoTerminar }) {
  const avisar = useAvisar()
  const { salvar } = useSalvar('profissionais', ['profissionais'])
  const [erros, setErros] = useState({})
  const [dados, setDados] = useState({
    nome: profissional?.nome ?? '',
    area: profissional?.area ?? '',
    cor: profissional?.cor ?? 'verde',
    ativo: profissional?.ativo ?? true,
  })

  const mudar = (e) => {
    const { name, value, type, checked } = e.target
    setDados({ ...dados, [name]: type === 'checkbox' ? checked : value })
  }

  function enviar(e) {
    e.preventDefault()
    const validacao = esquemaProfissional.safeParse(dados)
    if (!validacao.success) return setErros(errosPorCampo(validacao.error))
    setErros({})
    salvar.mutate(
      { id: profissional?.id, dados: validacao.data },
      {
        onSuccess: () => {
          avisar(profissional ? 'Profissional atualizado.' : 'Profissional cadastrado.')
          aoTerminar()
        },
        onError: (erro) => setErros(erro.campos ?? {}),
      },
    )
  }

  return (
    <form onSubmit={enviar} noValidate className="space-y-5">
      <div className="flex items-center gap-4">
        <Avatar nome={dados.nome || '?'} cor={dados.cor} />
        <Campo id="nome" rotulo="Nome" className="flex-1" value={dados.nome} onChange={mudar} erro={erros.nome} />
      </div>
      <Campo id="area" rotulo="Área de atuação" placeholder="Ex.: Ortodontia" value={dados.area} onChange={mudar} erro={erros.area} />

      <fieldset>
        <legend className="mb-2 font-medium">Cor na agenda</legend>
        <div className="flex flex-wrap gap-3">
          {CORES_PROFISSIONAL.map((cor) => (
            <label key={cor} className="cursor-pointer">
              <input type="radio" name="cor" value={cor} checked={dados.cor === cor} onChange={mudar} className="peer sr-only" />
              <span className={`flex items-center gap-2 rounded-full border-2 border-transparent py-1.5 pr-4 pl-1.5 peer-checked:border-verde peer-focus-visible:outline-3 peer-focus-visible:outline-verde bg-white`}>
                <span className={`size-7 rounded-full ${CORES[cor].classes}`} aria-hidden="true" />
                {CORES[cor].nome}
              </span>
            </label>
          ))}
        </div>
        {erros.cor && <p className="mt-2 text-sm text-erro">{erros.cor}</p>}
      </fieldset>

      <Marcador id="ativo" rotulo="Ativo" dica="Profissionais inativos não aparecem ao marcar novos atendimentos." checked={dados.ativo} onChange={mudar} />

      <ErroFormulario erro={salvar.error && !salvar.error.campos ? salvar.error.message : null} />

      <div className="flex flex-wrap justify-end gap-3 pt-2">
        <button type="button" className="botao botao-claro" onClick={aoTerminar}>Cancelar</button>
        <button type="submit" className="botao botao-escuro" disabled={salvar.isPending}>
          {salvar.isPending ? 'Salvando…' : profissional ? 'Salvar alterações' : 'Cadastrar profissional'}
        </button>
      </div>
    </form>
  )
}
