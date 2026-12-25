import { Link } from 'react-router'
import { useTituloAba } from '../titulo.js'

export default function NaoEncontrada() {
  useTituloAba('Página não encontrada')
  return (
    <main className="grid min-h-dvh place-items-center p-8 text-center">
      <div>
        <p className="font-serifa text-7xl text-verde">404</p>
        <h1 className="mt-4 font-titulo text-3xl font-semibold">Página não encontrada</h1>
        <p className="mt-2 text-suave">O endereço pode ter mudado ou não existir.</p>
        <Link to="/" className="botao botao-escuro mt-8">Voltar ao início</Link>
      </div>
    </main>
  )
}

// Mostrada se uma página quebrar: sem detalhes técnicos na tela (eles ficam no console).
export function ErroInesperado() {
  useTituloAba('Erro')
  return (
    <main className="grid min-h-dvh place-items-center p-8 text-center">
      <div>
        <h1 className="font-titulo text-3xl font-semibold">Algo deu errado nesta tela</h1>
        <p className="mt-2 text-suave">Recarregue a página. Se continuar, volte ao início.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button type="button" className="botao botao-escuro" onClick={() => window.location.reload()}>Recarregar</button>
          <a href="/" className="botao botao-claro">Voltar ao início</a>
        </div>
      </div>
    </main>
  )
}
