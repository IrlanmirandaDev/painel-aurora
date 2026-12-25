import { useEffect, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './api.js'

// Devolve o valor só depois que ele para de mudar por "ms" milissegundos (busca enquanto digita).
export function useAtrasado(valor, ms = 300) {
  const [atrasado, setAtrasado] = useState(valor)
  useEffect(() => {
    const espera = setTimeout(() => setAtrasado(valor), ms)
    return () => clearTimeout(espera)
  }, [valor, ms])
  return atrasado
}

export function usePacientes(busca, pagina) {
  return useQuery({
    queryKey: ['pacientes', { busca, pagina }],
    queryFn: () => api(`/pacientes?${new URLSearchParams({ busca, pagina })}`),
    placeholderData: keepPreviousData, // mantém a lista anterior na tela enquanto a nova carrega
  })
}

export function usePaciente(id) {
  return useQuery({ queryKey: ['paciente', id], queryFn: () => api(`/pacientes/${id}`), enabled: Boolean(id) })
}

export const useServicos = () => useQuery({ queryKey: ['servicos'], queryFn: () => api('/servicos') })
export const useProfissionais = () => useQuery({ queryKey: ['profissionais'], queryFn: () => api('/profissionais') })

// Salvar (criar ou editar) ou excluir um registro e atualizar as listas que dependem dele.
export function useSalvar(recurso, chavesParaAtualizar) {
  const cliente = useQueryClient()
  const atualizar = () => chavesParaAtualizar.forEach((chave) => cliente.invalidateQueries({ queryKey: [chave] }))

  const salvar = useMutation({
    mutationFn: ({ id, dados }) => api(id ? `/${recurso}/${id}` : `/${recurso}`, { metodo: id ? 'PUT' : 'POST', dados }),
    onSuccess: atualizar,
  })
  const excluir = useMutation({
    mutationFn: (id) => api(`/${recurso}/${id}`, { metodo: 'DELETE' }),
    onSuccess: atualizar,
  })
  return { salvar, excluir }
}

// Resumo da clínica: também traz "hoje" e "agora" no fuso da clínica.
// Atualiza a cada minuto: com a tela aberta de um dia para o outro, "hoje" muda sozinho.
export const useResumo = () => useQuery({ queryKey: ['resumo'], queryFn: () => api('/resumo'), refetchInterval: 60_000 })

// Atendimentos de um período. Atualiza a cada minuto: a linha de "agora" anda e aparecem marcações feitas em outro computador.
export function useAgenda(de, ate, profissional) {
  return useQuery({
    queryKey: ['agenda', { de, ate, profissional }],
    queryFn: () => api(`/agendamentos?${new URLSearchParams({ de, ate, ...(profissional ? { profissional } : {}) })}`),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
    enabled: Boolean(de && ate),
  })
}

// Horários livres para marcar. Só busca quando profissional, serviço e dia estão escolhidos.
export function useHorarios({ profissional, servico, dia, paciente, ignorar }) {
  const filtros = { profissional, servico, dia, ...(paciente ? { paciente } : {}), ...(ignorar ? { ignorar } : {}) }
  return useQuery({
    queryKey: ['horarios', filtros],
    queryFn: () => api(`/agendamentos/horarios?${new URLSearchParams(filtros)}`),
    enabled: Boolean(profissional && servico && dia),
    staleTime: 0,
  })
}

// Painel inicial: dia da recepção e números da clínica.
export const usePainel = () => useQuery({ queryKey: ['painel'], queryFn: () => api('/painel'), refetchInterval: 60_000 })

// Um atendimento com o histórico (quem fez o quê).
export function useAtendimento(id) {
  return useQuery({ queryKey: ['atendimento', id], queryFn: () => api(`/agendamentos/${id}`), enabled: Boolean(id) })
}

// Marcar, remarcar, cancelar e mudar status. Depois de qualquer mudança (ou de um conflito), recarrega o que depende da agenda.
export function useMudarAgenda() {
  const cliente = useQueryClient()
  const atualizar = () => ['agenda', 'horarios', 'resumo', 'painel', 'atendimento', 'paciente'].forEach((chave) => cliente.invalidateQueries({ queryKey: [chave] }))
  const salvar = useMutation({
    mutationFn: ({ id, dados }) => api(id ? `/agendamentos/${id}` : '/agendamentos', { metodo: id ? 'PUT' : 'POST', dados }),
    onSettled: atualizar,
  })
  const cancelar = useMutation({
    mutationFn: (id) => api(`/agendamentos/${id}/cancelar`, { metodo: 'POST' }),
    onSettled: atualizar,
  })
  const mudarStatus = useMutation({
    // item: o atendimento como a tela mostra; a API recusa se ele mudou em outro computador.
    mutationFn: ({ item, status }) => api(`/agendamentos/${item.id}/status`, { metodo: 'POST', dados: { status, de: item.status, inicio: item.inicio } }),
    onSettled: atualizar,
  })
  return { salvar, cancelar, mudarStatus }
}
