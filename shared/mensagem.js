// Texto da mensagem de confirmação que a recepção envia ao paciente.
// A demo só mostra e copia o texto: a clínica é fictícia e não tem WhatsApp.
import { diaDaSemana } from './datas.js'

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

export function mensagemConfirmacao({ paciente, servico, profissional, inicio }, clinica = 'Aurora Odontologia') {
  const primeiroNome = paciente.trim().split(/\s+/)[0]
  const dia = inicio.slice(0, 10)
  const semana = diaDaSemana(dia)
  const artigo = semana === 0 || semana === 6 ? 'no' : 'na'
  const quando = `${artigo} ${DIAS[semana]}, ${dia.slice(8, 10)}/${dia.slice(5, 7)}, às ${inicio.slice(11, 16)}`
  return [
    `Olá, ${primeiroNome}! Aqui é da ${clinica}.`,
    `Passando para confirmar seu horário: ${servico}, com ${profissional}, ${quando}.`,
    'Podemos confirmar sua presença? Se precisar remarcar, é só responder esta mensagem.',
  ].join('\n\n')
}
