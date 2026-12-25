import { useEffect, useId, useRef } from 'react'

// Janela usando o <dialog> nativo: prende o foco, fecha com Esc e devolve o foco ao botão que abriu.
// O conteúdo só existe enquanto está aberta, então cada abertura começa com o formulário limpo.
export default function Dialogo({ aberto, aoFechar, titulo, children }) {
  const ref = useRef(null)
  const idTitulo = useId()
  const comecouFora = useRef(false)
  const tituloAnterior = useRef(null)

  // Fecha ao clicar fora da caixa, mas só se o clique também começou fora:
  // arrastar uma seleção de texto até o fundo não pode apagar o formulário.
  const foraDaCaixa = (e) => {
    const caixa = ref.current.getBoundingClientRect()
    return e.target === ref.current &&
      (e.clientX < caixa.left || e.clientX > caixa.right || e.clientY < caixa.top || e.clientY > caixa.bottom)
  }

  useEffect(() => {
    const dialogo = ref.current
    if (aberto && !dialogo.open) dialogo.showModal()
    if (!aberto && dialogo.open) dialogo.close()
  }, [aberto])

  // Se o conteúdo muda com a janela aberta (ex.: detalhe → mensagem), o foco vai para o novo título,
  // e o leitor de tela anuncia a troca. Na abertura, vale o foco normal do <dialog>.
  useEffect(() => {
    if (aberto && tituloAnterior.current && tituloAnterior.current !== titulo) document.getElementById(idTitulo)?.focus()
    tituloAnterior.current = aberto ? titulo : null
  }, [aberto, titulo, idTitulo])

  return (
    <dialog
      ref={ref}
      onClose={aoFechar}
      onMouseDown={(e) => (comecouFora.current = foraDaCaixa(e))}
      onClick={(e) => comecouFora.current && foraDaCaixa(e) && aoFechar()}
      aria-labelledby={idTitulo}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(600px,calc(100%-1.5rem))] rounded-2xl bg-papel p-0 text-tinta shadow-2xl backdrop:bg-tinta/50"
    >
      {aberto && (
        <div className="p-6 sm:p-8">
          <div className="mb-6 flex items-start justify-between gap-4">
            <h2 id={idTitulo} tabIndex={-1} className="focus-visible:outline-none font-titulo text-2xl font-semibold tracking-tight">{titulo}</h2>
            <button
              type="button"
              onClick={aoFechar}
              className="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-2xl text-suave hover:bg-faixa"
              aria-label="Fechar"
            >
              ×
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  )
}
