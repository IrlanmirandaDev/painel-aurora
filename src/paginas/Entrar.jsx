import { useEffect, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { esquemaLogin, errosPorCampo } from '../../shared/esquemas.js'
import { ACESSOS_DEMO } from '../../shared/config.js'
import { AVISO_ENTRAR, useEntrar, useUsuario } from '../usuario.js'
import Marca, { AvisoDemo, DENTE, useSaude } from '../componentes/Marca.jsx'
import Campo from '../componentes/Campo.jsx'
import { useTituloAba } from '../titulo.js'

// Aceita só caminhos internos, para o "voltar para" não levar a outro site.
const caminhoSeguro = (caminho) => (typeof caminho === 'string' && /^\/(?!\/)/.test(caminho) ? caminho : '/')

export default function Entrar() {
  useTituloAba('Entrar')
  const { data: usuario } = useUsuario()
  const entrar = useEntrar()
  const navegar = useNavigate()
  const local = useLocation()
  const [dados, setDados] = useState({ email: '', senha: '' })
  const [erros, setErros] = useState({})
  // As contas de demonstração só aparecem na demo pública (DEMO=sim) e em desenvolvimento:
  // se este código for para um cliente de verdade, a senha não fica na tela.
  const saude = useSaude()
  const mostrarContas = import.meta.env.DEV || saude.data?.demo === true
  // Motivo de ter voltado ao login (gravado em main.jsx quando a API respondeu 401).
  const [aviso] = useState(() => sessionStorage.getItem(AVISO_ENTRAR))
  useEffect(() => sessionStorage.removeItem(AVISO_ENTRAR), [])

  if (usuario) return <Navigate to="/" replace />

  const mudar = (e) => setDados({ ...dados, [e.target.name]: e.target.value })

  function enviar(e) {
    e.preventDefault()
    const validacao = esquemaLogin.safeParse(dados)
    if (!validacao.success) return setErros(errosPorCampo(validacao.error))
    setErros({})
    entrar.mutate(validacao.data, {
      onSuccess: () => navegar(caminhoSeguro(local.state?.voltarPara), { replace: true }),
      onError: (erro) => setErros(erro.campos ?? {}),
    })
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <AvisoDemo />
      <div className="grid flex-1 lg:grid-cols-[1fr_1.05fr]">
        <main className="flex flex-col justify-center px-5 py-10 sm:px-10">
          <div className="mx-auto w-full max-w-md">
            <Marca />
            <h1 className="mt-10 font-titulo text-4xl font-semibold tracking-tight">Entrar no painel</h1>
            <p className="mt-3 text-lg text-suave">Agenda, pacientes e atendimentos da clínica em um só lugar.</p>

            {aviso && <p role="status" className="mt-6 rounded-lg bg-lima/50 px-4 py-3 font-medium text-verde-escuro">{aviso}</p>}

            <form onSubmit={enviar} noValidate className="mt-8 space-y-5">
              <Campo id="email" rotulo="E-mail" type="email" autoComplete="username" value={dados.email} onChange={mudar} erro={erros.email} />
              <Campo id="senha" rotulo="Senha" type="password" autoComplete="current-password" value={dados.senha} onChange={mudar} erro={erros.senha} />

              {entrar.error && !entrar.error.campos?.email && (
                <p role="alert" className="rounded-lg bg-erro/10 px-4 py-3 text-erro">{entrar.error.message}</p>
              )}

              <button type="submit" className="botao botao-escuro w-full" disabled={entrar.isPending}>
                {entrar.isPending ? 'Entrando…' : 'Entrar'}
              </button>
            </form>

            {mostrarContas && (
            <div className="mt-8 rounded-xl border border-linha bg-faixa p-5">
              <p className="font-bold">Contas de demonstração</p>
              <p className="mt-1 text-suave">A recepção cuida dos pacientes; a administração também altera serviços e equipe. Senha: {ACESSOS_DEMO[0].senha}</p>
              <p className="mt-3 text-sm font-medium">Não use dados reais: o que você cadastrar fica visível para outros visitantes até os dados voltarem ao original.</p>
              <div className="mt-4 flex flex-wrap gap-3">
                {ACESSOS_DEMO.map((conta) => (
                  <button
                    key={conta.email}
                    type="button"
                    className="botao botao-claro min-h-11 px-5 text-sm"
                    onClick={() => {
                      setDados({ email: conta.email, senha: conta.senha })
                      setErros({})
                    }}
                  >
                    Preencher: {conta.rotulo}
                  </button>
                ))}
              </div>
            </div>
            )}
          </div>
        </main>

        <aside className="relative hidden overflow-hidden bg-verde p-14 text-white lg:flex lg:flex-col lg:justify-end" aria-hidden="true">
          <div className="absolute -top-24 -right-24 size-[520px] rounded-full border border-lima/30 shadow-[0_0_0_48px_rgba(212,229,158,0.06),0_0_0_96px_rgba(212,229,158,0.04)]" />
          <div className="absolute top-24 right-24 grid size-56 rotate-12 place-items-center rounded-[55%_45%_48%_52%/48%_50%_50%_52%] bg-lima">
            <svg viewBox="0 0 48 48" className="w-24 text-verde">
              <path d={DENTE} fill="currentColor" />
              <path d="M24 15v11m-5.5-5.5h11" stroke="#d4e59e" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          </div>
          <p className="relative max-w-md font-titulo text-5xl leading-tight font-semibold tracking-tight">
            Menos tempo na agenda, <em className="font-serifa font-normal text-lima">mais tempo com o paciente.</em>
          </p>
        </aside>
      </div>
    </div>
  )
}
