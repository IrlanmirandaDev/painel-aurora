// O .env é carregado pelo Node antes de tudo (node --env-file-if-exists=.env, nos scripts do package.json).
import { resolve } from 'node:path'
import { abrirBanco, bancoVazio } from './db.js'
import { popular } from './seed.js'
import { criarApp } from './app.js'
import { criarDemo } from './demo.js'

const producao = process.argv.includes('--producao')
const PORTA = Number(process.env.PORT) || 3002
// Em desenvolvimento só aceita conexões deste computador.
const HOST = process.env.HOST || (producao ? '0.0.0.0' : '127.0.0.1')

const db = abrirBanco(process.env.BANCO || 'data/agenda.db')
if (process.argv.includes('--resetar')) {
  await popular(db)
  console.log('Dados de demonstração restaurados.')
  process.exit(0)
}
// Demo pública (DEMO=sim): restaura ao ligar e todo dia às 3h.
const demo = process.env.DEMO === 'sim' ? criarDemo(db) : null
if (demo) {
  await demo.restaurar()
  console.log('Modo demonstração: dados restaurados.')
  setInterval(() => demo.conferir().catch((erro) => console.error('Falha ao restaurar a demo:', erro)), 60_000)
} else if (bancoVazio(db)) {
  await popular(db)
  console.log('Dados de demonstração carregados.')
}

const proxies = Number(process.env.TRUST_PROXY) || 0
// Sem TRUST_PROXY atrás do proxy da hospedagem, todos os visitantes parecem ter o mesmo IP:
// o limite de alterações e o de login passariam a valer para todos juntos.
if (producao && demo && proxies === 0 && !process.env.IP_CABECALHO) {
  console.warn('ATENÇÃO: DEMO=sim em produção sem TRUST_PROXY. Atrás de um proxy (Render, Railway etc.), defina TRUST_PROXY=1.')
}

const app = criarApp({
  db,
  producao,
  pastaTela: producao ? resolve('dist') : null,
  proxies,
  cabecalhoIp: process.env.IP_CABECALHO || null,
  cookieSeguro: producao && process.env.COOKIE_SEGURO !== 'nao',
  demo,
})

app.listen(PORTA, HOST, () => console.log(`API em http://${HOST}:${PORTA}`))
