import { useQuery } from '@tanstack/react-query'
import { api } from '../api.js'
export const DENTE =
  'M24 6c-3.8 0-6.2 2.3-9.5 2.3-2.7 0-5.1-1.1-7.4 1.1-2.8 2.7-2 8.3-.4 12.3 2.4 6.1 4.3 15.8 7.8 23.8 1.5 3.3 4.2 4.3 6 .5 1.4-2.7 1.7-9 3.5-9s2.1 6.3 3.5 9c1.8 3.8 4.5 2.8 6-.5 3.5-8 5.4-17.7 7.8-23.8 1.6-4 2.4-9.6-.4-12.3-2.3-2.2-4.7-1.1-7.4-1.1C30.2 8.3 27.8 6 24 6Z'

export default function Marca({ claro = false }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg viewBox="0 0 48 48" className={`w-9 ${claro ? 'text-lima' : 'text-verde'}`} aria-hidden="true">
        <path d={DENTE} fill="currentColor" />
        <path d="M24 15v11m-5.5-5.5h11" stroke={claro ? '#24463a' : '#f8f8f3'} strokeWidth="2.4" strokeLinecap="round" />
      </svg>
      <span className="grid font-titulo text-xl leading-none font-extrabold tracking-tight">
        aurora
        <span className={`mt-1 font-sans text-[13px] font-bold tracking-[0.14em] uppercase ${claro ? 'text-lima' : 'text-verde'}`}>
          painel
        </span>
      </span>
    </span>
  )
}

// Estado do servidor (sem login): diz se é a demo pública e quando os dados voltam ao original.
export const useSaude = () => useQuery({ queryKey: ['saude'], queryFn: () => api('/saude'), staleTime: Infinity, retry: false })

// Na demo pública (DEMO=sim no servidor), avisa também quando os dados voltam ao original.
export function AvisoDemo() {
  const saude = useSaude()
  const hora = saude.data?.restauraAs && `${Number(saude.data.restauraAs.slice(0, 2))}h`
  const minutos = saude.data?.restauraAposMin
  return (
    <p className="flex items-center justify-center gap-2.5 bg-verde-escuro px-4 py-2 text-center text-sm font-medium text-[#f4f5e9]">
      <span className="size-2 shrink-0 rounded-full bg-lima" aria-hidden="true" />
      <span>
        Projeto demonstrativo · clínica e dados fictícios
        {hora && <> · tudo volta ao original {minutos} min após a última alteração e todo dia às {hora}</>}
      </span>
    </p>
  )
}
