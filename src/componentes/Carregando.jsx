export default function Carregando({ tela = false, erro }) {
  return (
    <div className={`grid place-items-center p-8 text-suave ${tela ? 'min-h-dvh' : 'min-h-40'}`}>
      {erro ? (
        <p role="alert" className="max-w-sm text-center text-erro">{erro}</p>
      ) : (
        <p className="flex items-center gap-3" role="status">
          <span className="size-5 animate-spin rounded-full border-2 border-linha border-t-verde" aria-hidden="true" />
          Carregando…
        </p>
      )}
    </div>
  )
}
