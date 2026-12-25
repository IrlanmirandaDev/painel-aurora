import { createContext, useCallback, useContext, useRef, useState } from 'react'

// Avisos rápidos ("Paciente salvo.") no rodapé da tela, lidos também por leitores de tela.
const ContextoAvisos = createContext(() => {})

export function ProvedorAvisos({ children }) {
  const [avisos, setAvisos] = useState([])
  const proximoId = useRef(0)

  const avisar = useCallback((texto) => {
    const id = ++proximoId.current
    setAvisos((atuais) => [...atuais, { id, texto }])
    setTimeout(() => setAvisos((atuais) => atuais.filter((a) => a.id !== id)), 3500)
  }, [])

  return (
    <ContextoAvisos value={avisar}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex flex-col items-center gap-2 px-4">
        {avisos.map((a) => (
          <p key={a.id} className="rounded-full bg-tinta px-5 py-3 font-medium text-white shadow-lg">{a.texto}</p>
        ))}
      </div>
    </ContextoAvisos>
  )
}

export const useAvisar = () => useContext(ContextoAvisos)
