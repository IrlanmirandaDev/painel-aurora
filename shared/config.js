// Regras da clínica usadas pela API e pela tela.

// Contas de demonstração, mostradas na tela de login. Só existem nos dados fictícios.
// Duas funções para a demo mostrar as permissões: a recepção não altera serviços nem equipe.
export const ACESSOS_DEMO = [
  { papel: 'admin', rotulo: 'Administração', nome: 'Clara Nogueira', email: 'admin@aurora.example', senha: 'demo1234' },
  { papel: 'recepcao', rotulo: 'Recepção', nome: 'Júlia Ramos', email: 'recepcao@aurora.example', senha: 'demo1234' },
]

export const NOME_PAPEL = { admin: 'Administração', recepcao: 'Recepção' }

// Horário de funcionamento por dia da semana (0 = domingo). Dia sem entrada = fechado.
export const HORARIO = {
  1: ['08:00', '18:00'],
  2: ['08:00', '18:00'],
  3: ['08:00', '18:00'],
  4: ['08:00', '18:00'],
  5: ['08:00', '18:00'],
  6: ['08:00', '12:00'],
}

export const STATUS = ['agendado', 'confirmado', 'concluido', 'faltou', 'cancelado']

export const NOME_STATUS = {
  agendado: 'Agendado',
  confirmado: 'Confirmado',
  concluido: 'Concluído',
  faltou: 'Faltou',
  cancelado: 'Cancelado',
}
