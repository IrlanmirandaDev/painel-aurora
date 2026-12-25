// Datas como texto: dia 'AAAA-MM-DD', hora 'HH:MM', momento 'AAAA-MM-DD HH:MM' (fuso da clínica).
// Funções puras, usadas pela API e pela tela.

export function somarDias(dia, quantidade) {
  const data = new Date(`${dia}T00:00:00Z`)
  data.setUTCDate(data.getUTCDate() + quantidade)
  return data.toISOString().slice(0, 10)
}

// 0 = domingo … 6 = sábado
export function diaDaSemana(dia) {
  return new Date(`${dia}T00:00:00Z`).getUTCDay()
}

export function segundaDaSemana(dia) {
  return somarDias(dia, -((diaDaSemana(dia) + 6) % 7))
}

export function paraMinutos(hora) {
  const [h, m] = hora.split(':').map(Number)
  return h * 60 + m
}

export function paraHora(minutos) {
  return `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`
}

// Confere se 'AAAA-MM-DD' é uma data que existe (recusa 2026-02-30).
export function diaValido(dia) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return false
  const data = new Date(`${dia}T00:00:00Z`)
  return !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === dia
}

export function diasEntre(de, ate) {
  return Math.round((new Date(`${ate}T00:00:00Z`) - new Date(`${de}T00:00:00Z`)) / 86_400_000)
}
