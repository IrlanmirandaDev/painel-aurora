// Hora atual no fuso da clínica. As funções puras de data ficam em shared/datas.js.
export { somarDias, diaDaSemana, segundaDaSemana, paraMinutos, paraHora, diaValido, diasEntre } from '../shared/datas.js'

const FUSO = process.env.FUSO || 'America/Sao_Paulo'

const formato = new Intl.DateTimeFormat('sv-SE', {
  timeZone: FUSO,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

// 'AAAA-MM-DD HH:MM'
export function agoraLocal(data = new Date()) {
  return formato.format(data).replace(',', '').slice(0, 16)
}

export function hojeLocal(data = new Date()) {
  return agoraLocal(data).slice(0, 10)
}
