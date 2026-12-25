// Partes comuns das páginas internas.

export function CabecalhoPagina({ titulo, subtitulo, acao }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-titulo text-4xl font-semibold tracking-tight">{titulo}</h1>
        {subtitulo && <p className="mt-1 text-suave">{subtitulo}</p>}
      </div>
      {acao}
    </div>
  )
}

export function Vazio({ children }) {
  return <p className="rounded-2xl border border-dashed border-linha p-10 text-center text-suave">{children}</p>
}

export function Etiqueta({ children, tom = 'neutro' }) {
  const tons = {
    neutro: 'bg-faixa text-suave',
    verde: 'bg-lima/60 text-verde-escuro',
    alerta: 'bg-[#f6e3c8] text-[#7a4a12]',
    erro: 'bg-erro/10 text-erro',
    azul: 'bg-[#dbe8f0] text-[#24465a]',
  }
  return <span className={`inline-block rounded-full px-3 py-1 text-sm font-medium whitespace-nowrap ${tons[tom]}`}>{children}</span>
}

export function ErroFormulario({ erro }) {
  if (!erro) return null
  return <p role="alert" className="rounded-lg bg-erro/10 px-4 py-3 text-erro">{erro}</p>
}
