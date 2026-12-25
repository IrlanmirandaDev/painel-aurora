import { useEffect } from 'react'

// Título da aba do navegador: "Agenda · Painel Aurora". Ajuda quem usa várias abas e leitor de tela.
export function useTituloAba(titulo) {
  useEffect(() => {
    document.title = titulo ? `${titulo} · Painel Aurora` : 'Painel Aurora · Projeto demonstrativo'
  }, [titulo])
}
