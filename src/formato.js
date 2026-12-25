// A API envia horários como 'AAAA-MM-DD HH:MM', já no fuso da clínica.
// Montamos a data em UTC e formatamos em UTC para o navegador não converter o fuso.
function paraData(texto) {
  const [dia, hora = '00:00'] = texto.split(' ')
  const [a, m, d] = dia.split('-').map(Number)
  const [h, min] = hora.split(':').map(Number)
  return new Date(Date.UTC(a, m - 1, d, h, min))
}

const formatoDia = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
const formatoDiaCurto = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

export const formatarDia = (texto) => formatoDia.format(paraData(texto)).replace(/^./, (l) => l.toUpperCase())
const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1)
export const formatarDiaCurto = (texto) => maiuscula(formatoDiaCurto.format(paraData(texto)))
export const formatarHora = (texto) => texto.slice(11, 16)

// hora: hora do dia na clínica (a API envia); sem ela, usa a do navegador.
export function saudacao(hora = new Date().getHours()) {
  if (hora < 12) return 'Bom dia'
  if (hora < 18) return 'Boa tarde'
  return 'Boa noite'
}

export const hojeNoNavegador = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const moedaInteira = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
export const formatarPreco = (centavos, { centavos: comCentavos = true } = {}) => (comCentavos ? moeda : moedaInteira).format(centavos / 100)

// Lê preço digitado em português: "120", "120,50", "1.200", "1.200,00", "R$ 80". Inválido = NaN.
export function lerPreco(texto) {
  if (String(texto ?? '').includes('-')) return -1 // o Zod recusa com "não pode ser negativo"
  let limpo = String(texto ?? '').replace(/[^\d,.]/g, '')
  if (!limpo) return Number.NaN
  if (limpo.includes(',')) limpo = limpo.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(limpo)) limpo = limpo.replace(/\./g, '') // "1.200" = mil e duzentos
  const valor = Number(limpo)
  return Number.isFinite(valor) ? Math.round(valor * 100) : Number.NaN
}

// Valor para mostrar no campo de preço ao editar: 12000 → "120,00".
export const precoParaCampo = (centavos) => (centavos / 100).toFixed(2).replace('.', ',')

export function formatarDuracao(minutos) {
  if (minutos < 60) return `${minutos} min`
  const h = Math.floor(minutos / 60)
  const m = minutos % 60
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`
}

const formatoMes = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' })

// Período da semana: "21 a 26 de dezembro" ou "28 de dezembro a 2 de janeiro".
export function formatarSemana(de, ate) {
  const [d1, d2] = [de, ate].map((dia) => Number(dia.slice(8, 10)))
  const [m1, m2] = [de, ate].map((dia) => formatoMes.format(paraData(dia)))
  return m1 === m2 ? `${d1} a ${d2} de ${m1}` : `${d1} de ${m1} a ${d2} de ${m2}`
}

// Momento curto para o histórico: '2026-12-28 14:03' → '28/12 às 14:03'.
export const formatarMomentoCurto = (texto) => `${texto.slice(8, 10)}/${texto.slice(5, 7)} às ${texto.slice(11, 16)}`
