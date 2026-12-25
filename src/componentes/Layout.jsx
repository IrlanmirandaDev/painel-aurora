import { Suspense } from 'react'
import { NavLink, Outlet } from 'react-router'
import { useUsuario, useSair } from '../usuario.js'
import { NOME_PAPEL } from '../../shared/config.js'
import Marca, { AvisoDemo } from './Marca.jsx'
import Carregando from './Carregando.jsx'

const MENU = [
  { para: '/', texto: 'Início', icone: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5Z' },
  { para: '/agenda', texto: 'Agenda', icone: 'M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6.5ZM4 10h16M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2' },
  { para: '/pacientes', texto: 'Pacientes', icone: 'M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm10 9v-1.5a3.5 3.5 0 0 0-2.5-3.35M15.5 4.15a3.5 3.5 0 0 1 0 6.7' },
  { para: '/servicos', texto: 'Serviços', icone: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01' },
  { para: '/equipe', texto: 'Equipe', icone: 'M4 5h16v14H4zM9 10.5a2 2 0 1 0 0-.01M6.5 16c.4-1.6 1.4-2.5 2.5-2.5s2.1.9 2.5 2.5M14 10h4M14 13.5h3' },
]

export default function Layout() {
  const { data: usuario } = useUsuario()
  const sair = useSair()

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <AvisoDemo />
      <div className="flex-1 lg:grid lg:min-h-0 lg:grid-cols-[264px_1fr]">
        <aside className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 bg-verde-escuro px-5 py-4 text-white lg:flex-col lg:overflow-y-auto lg:flex-nowrap lg:items-stretch lg:justify-start lg:p-6">
          <Marca claro />

          <nav aria-label="Menu principal" className="order-3 grid w-full grid-cols-5 gap-1 lg:order-none lg:mt-10 lg:flex lg:flex-col lg:gap-2">
            {MENU.map((item) => (
              <NavLink
                key={item.para}
                to={item.para}
                end={item.para === '/'}
                className={({ isActive }) =>
                  `flex min-w-0 flex-col items-center gap-1 rounded-lg px-1 py-2 text-sm font-medium transition lg:flex-row lg:gap-3 lg:px-4 lg:py-3 lg:text-base ${
                    isActive ? 'bg-lima text-verde-escuro' : 'text-[#dfe8e1] hover:bg-white/10'
                  }`
                }
              >
                <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={item.icone} />
                </svg>
                {item.texto}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-3 lg:mt-auto lg:flex-col lg:items-stretch lg:border-t lg:border-white/15 lg:pt-5">
            <p className="hidden text-sm leading-snug text-[#dfe8e1] sm:block">
              <span className="block font-bold text-white">{usuario?.nome}</span>
              {NOME_PAPEL[usuario?.papel]}
            </p>
            <button
              type="button"
              onClick={() => sair.mutate()}
              disabled={sair.isPending}
              className="min-h-11 rounded-full border border-white/30 px-4 py-2 text-sm font-bold text-white transition hover:bg-white/10 disabled:opacity-60"
            >
              Sair
            </button>
          </div>
        </aside>

        <main className="px-5 py-8 sm:px-8 lg:overflow-y-auto lg:px-12 lg:py-12">
          <Suspense fallback={<Carregando />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  )
}
