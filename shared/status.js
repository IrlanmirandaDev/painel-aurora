// Mudanças de status feitas pela recepção (cancelar e remarcar têm rotas próprias).
// Usado pela API, para conferir, e pela tela, para mostrar só os botões que valem.

// Para quais status um atendimento pode ir agora. inicio e agora: 'AAAA-MM-DD HH:MM'.
export function statusPermitidos(atual, inicio, agora) {
  const comecou = inicio <= agora
  if (atual === 'agendado') return comecou ? ['concluido', 'faltou'] : ['confirmado']
  if (atual === 'confirmado') return comecou ? ['concluido', 'faltou'] : []
  if (atual === 'concluido') return ['faltou'] // corrigir engano
  if (atual === 'faltou') return ['concluido']
  return []
}

// Por que a mudança não vale (mensagem para a tela).
export function motivoRecusa(atual, novo, inicio, agora) {
  if (atual === novo) return 'O atendimento já está com este status.'
  if (atual === 'cancelado') return 'Atendimento cancelado não muda de status.'
  if (novo === 'confirmado') {
    return ['concluido', 'faltou'].includes(atual) ? 'Este atendimento já foi encerrado.' : 'Só dá para confirmar antes do horário do atendimento.'
  }
  if (inicio > agora) return 'Presença e falta só podem ser registradas depois que o horário começa.'
  return 'Mudança de status não permitida.'
}

// Histórico do atendimento: o que cada ação registra.
export const ACOES_HISTORICO = ['marcado', 'remarcado', 'alterado', 'confirmado', 'concluido', 'faltou', 'cancelado']
export const NOME_ACAO = {
  marcado: 'Marcado',
  remarcado: 'Remarcado',
  alterado: 'Dados alterados',
  confirmado: 'Confirmado',
  concluido: 'Presença registrada',
  faltou: 'Falta registrada',
  cancelado: 'Cancelado',
}
