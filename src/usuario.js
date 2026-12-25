import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './api.js'

const CHAVE = ['usuario']

// Motivo de ter voltado ao login ("sua sessão terminou", "dados restaurados"), mostrado na página de entrar.
export const AVISO_ENTRAR = 'aviso-entrar'
export function guardarMotivo(mensagem) {
  if (mensagem && mensagem !== 'Faça login para continuar.') sessionStorage.setItem(AVISO_ENTRAR, mensagem)
}

// Usuário logado. null = sem sessão (a API respondeu 401).
export function useUsuario() {
  return useQuery({
    queryKey: CHAVE,
    queryFn: async () => {
      try {
        return (await api('/auth/eu')).usuario
      } catch (erro) {
        if (erro.status === 401) {
          guardarMotivo(erro.message)
          return null
        }
        throw erro
      }
    },
    staleTime: 5 * 60 * 1000,
  })
}

export function useEntrar() {
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: (dados) => api('/auth/login', { metodo: 'POST', dados }),
    onSuccess: ({ usuario }) => {
      sessionStorage.removeItem(AVISO_ENTRAR)
      cliente.setQueryData(CHAVE, usuario)
    },
  })
}

export function useSair() {
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: () => api('/auth/sair', { metodo: 'POST' }),
    onSettled: () => {
      // Marca como deslogado (a tela volta para o login) e descarta os dados da sessão anterior.
      // Não usar cliente.clear(): a tela continuaria presa ao registro antigo do usuário.
      cliente.setQueryData(CHAVE, null)
      cliente.removeQueries({ predicate: (consulta) => consulta.queryKey[0] !== CHAVE[0] })
    },
  })
}
