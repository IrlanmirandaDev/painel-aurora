import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryCache, MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router'
import '@fontsource/dm-sans/400.css'
import '@fontsource/dm-sans/500.css'
import '@fontsource/dm-sans/700.css'
import '@fontsource/manrope/600.css'
import '@fontsource/manrope/700.css'
import '@fontsource/manrope/800.css'
import { roteador } from './rotas.jsx'
import { guardarMotivo } from './usuario.js'
import { ProvedorAvisos } from './componentes/Avisos.jsx'
import './style.css'

// Se a sessão vencer com a página aberta, qualquer resposta 401 manda de volta para o login,
// que mostra o motivo (sessão terminou, ou dados da demonstração restaurados).
// Só vale se havia alguém logado: o 401 de senha errada no próprio login não é sessão vencida.
function sessaoVencida(erro, chave) {
  if (erro?.status !== 401 || chave?.[0] === 'usuario' || !cliente.getQueryData(['usuario'])) return
  guardarMotivo(erro.message)
  cliente.setQueryData(['usuario'], null)
  // Quem entrar depois nesta aba não vê os dados da sessão anterior.
  cliente.removeQueries({ predicate: (consulta) => consulta.queryKey[0] !== 'usuario' })
}

const cliente = new QueryClient({
  queryCache: new QueryCache({ onError: (erro, consulta) => sessaoVencida(erro, consulta.queryKey) }),
  mutationCache: new MutationCache({ onError: (erro) => sessaoVencida(erro, ['mutacao']) }),
  defaultOptions: {
    queries: {
      retry: (tentativas, erro) => erro.status >= 500 && tentativas < 2,
      refetchOnWindowFocus: false,
    },
  },
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={cliente}>
      <ProvedorAvisos>
        <RouterProvider router={roteador} />
      </ProvedorAvisos>
    </QueryClientProvider>
  </StrictMode>,
)
