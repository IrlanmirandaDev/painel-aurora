import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { abrirBanco } from '../server/db.js'
import { popular, USUARIO_DEMO } from '../server/seed.js'
import { criarApp } from '../server/app.js'
import { criarDemo } from '../server/demo.js'
import { join } from 'node:path'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { chaveDoIp, criarLimitador, criarSessao, SESSOES_POR_USUARIO } from '../server/auth.js'

let db
let agora
beforeEach(async () => {
  agora = '2026-12-16 10:00'
  db = abrirBanco(':memory:')
  await popular(db, { agora })
})

async function entrar(app) {
  const cliente = request.agent(app)
  await cliente.post('/api/auth/login').send(USUARIO_DEMO)
  return cliente
}

describe('restauração da demo', () => {
  it('restaura ao ligar e depois uma vez por dia, às 3h', async () => {
    const demo = criarDemo(db, { relogio: () => agora })
    const contar = () => db.prepare('SELECT COUNT(*) AS total FROM pacientes').get().total
    agora = '2026-12-16 01:00'
    await demo.restaurar()
    db.exec("INSERT INTO pacientes (nome, telefone, criado_em) VALUES ('Visitante', '(00) 90000-0000', '2026-12-16 01:00')")
    expect(contar()).toBe(19)

    agora = '2026-12-16 02:59'
    await demo.conferir()
    expect(contar()).toBe(19) // ainda não deu 3h
    agora = '2026-12-16 03:00'
    await demo.conferir()
    expect(contar()).toBe(18) // restaurou

    db.exec("INSERT INTO pacientes (nome, telefone, criado_em) VALUES ('Visitante', '(00) 90000-0000', '2026-12-16 03:01')")
    agora = '2026-12-16 23:00'
    await demo.conferir()
    expect(contar()).toBe(19) // uma vez por dia
    agora = '2026-12-17 03:00'
    await demo.conferir()
    expect(contar()).toBe(18)
  })

  it('a agenda restaurada começa na semana de hoje (nunca fica no passado)', async () => {
    agora = '2027-03-10 09:00'
    await criarDemo(db, { relogio: () => agora }).restaurar()
    const { maior } = db.prepare('SELECT MAX(inicio) AS maior FROM agendamentos').get()
    expect(maior > agora).toBe(true)
  })

  it('volta ao original 30 minutos depois da última alteração que deu certo', async () => {
    let ms = 0
    const demo = criarDemo(db, { relogio: () => agora, agoraMs: () => ms })
    const app = criarApp({ db, demo, relogio: () => agora })
    await demo.restaurar()
    const cliente = await entrar(app)
    const contar = () => db.prepare('SELECT COUNT(*) AS total FROM pacientes').get().total
    expect((await cliente.post('/api/pacientes').send({ nome: 'x' })).status).toBe(400) // recusada: não conta
    ms = 31 * 60_000
    await demo.conferir()
    expect(contar()).toBe(18) // nada mudou, nada a restaurar
    expect((await cliente.post('/api/pacientes').send({ nome: 'Visitante', telefone: '(00) 90000-0000' })).status).toBe(201)
    ms += 29 * 60_000
    await demo.conferir()
    expect(contar()).toBe(19) // ainda não deu 30 minutos
    ms += 60_000
    await demo.conferir()
    expect(contar()).toBe(18) // restaurou
  })

  it('duas restaurações ao mesmo tempo viram uma só', async () => {
    const demo = criarDemo(db, { relogio: () => agora })
    const [a, b] = [demo.restaurar(), demo.restaurar()]
    expect(a).toBe(b)
    await a
  })
})

describe('servidor em modo demonstração', () => {
  it('/api/saude responde sem login e diz se é a demo', async () => {
    expect((await request(criarApp({ db })).get('/api/saude')).body).toMatchObject({ ok: true, demo: false, restauraAs: null, restauraAposMin: null })
    const demo = criarDemo(db)
    expect((await request(criarApp({ db, demo })).get('/api/saude')).body).toMatchObject({ ok: true, demo: true, restauraAs: '03:00', restauraAposMin: 30 })
  })

  it('quem estava logado na restauração ouve o motivo ao voltar', async () => {
    const demo = criarDemo(db, { relogio: () => agora })
    const app = criarApp({ db, demo, relogio: () => agora })
    const cliente = await entrar(app)
    expect((await cliente.get('/api/painel')).status).toBe(200)
    await demo.restaurar() // apaga as sessões
    const depois = await cliente.get('/api/painel')
    expect(depois.status).toBe(401)
    expect(depois.body.erro).toMatch(/dados de demonstração foram restaurados/)
    expect((await request(app).get('/api/painel')).body.erro).toBe('Faça login para continuar.') // sem cookie
  })

  it('fora da demo, sessão perdida diz que a sessão terminou', async () => {
    const app = criarApp({ db })
    const cliente = await entrar(app)
    db.exec('DELETE FROM sessoes')
    expect((await cliente.get('/api/painel')).body.erro).toBe('Sua sessão terminou. Entre de novo.')
  })

  it('limita alterações por IP, sem contar leituras nem login', async () => {
    const demo = criarDemo(db, { relogio: () => agora, alteracoes: { maximo: 3, janela: 60_000 } })
    const app = criarApp({ db, demo, relogio: () => agora })
    const cliente = await entrar(app)
    const novo = (i) => cliente.post('/api/pacientes').send({ nome: `Visitante ${'abc'[i]}`, telefone: '(00) 90000-0000' })
    for (let i = 0; i < 3; i++) expect((await novo(i)).status).toBe(201)
    const bloqueado = await cliente.post('/api/pacientes').send({ nome: 'Mais um', telefone: '(00) 90000-0000' })
    expect(bloqueado.status).toBe(429)
    expect(bloqueado.body.erro).toMatch(/Espere alguns minutos/)
    expect((await cliente.get('/api/pacientes')).status).toBe(200)
    expect((await cliente.post('/api/auth/login').send(USUARIO_DEMO)).status).toBe(200)
  })

  it('teto de registros na demo', async () => {
    const demo = criarDemo(db, { relogio: () => agora, limites: { pacientes: 18, servicos: 30, profissionais: 3, agendamentos: 3000 } })
    const cliente = await entrar(criarApp({ db, demo, relogio: () => agora }))
    const paciente = await cliente.post('/api/pacientes').send({ nome: 'Visitante', telefone: '(00) 90000-0000' })
    expect(paciente.status).toBe(422)
    expect(paciente.body.erro).toMatch(/Limite da demonstração/)
    expect((await cliente.post('/api/profissionais').send({ nome: 'Nova Pessoa', area: 'Clínica', cor: 'verde' })).status).toBe(422)
    expect((await cliente.post('/api/servicos').send({ nome: 'Novo serviço', duracaoMin: 30, precoCentavos: 1000 })).status).toBe(201)
  })

  it('o teto vale com barra no fim e maiúsculas no endereço', async () => {
    const demo = criarDemo(db, { relogio: () => agora, limites: { pacientes: 18, servicos: 30, profissionais: 3, agendamentos: 3000 } })
    const cliente = await entrar(criarApp({ db, demo, relogio: () => agora }))
    for (const caminho of ['/api/pacientes/', '/api/Pacientes', '/api/PACIENTES//']) {
      expect((await cliente.post(caminho).send({ nome: 'Visitante', telefone: '(00) 90000-0000' })).status).toBe(422)
    }
  })

  it('o histórico dos atendimentos também tem teto', async () => {
    const demo = criarDemo(db, { relogio: () => agora, limites: { pacientes: 300, servicos: 30, profissionais: 10, agendamentos: 3000, historico: 1 } })
    const cliente = await entrar(criarApp({ db, demo, relogio: () => agora }))
    const { id } = db.prepare("SELECT id FROM agendamentos WHERE status = 'agendado' AND inicio > ? LIMIT 1").get(agora)
    const cancelar = await cliente.post(`/api/agendamentos/${id}/cancelar`).send({})
    expect(cancelar.status).toBe(422)
    expect(cancelar.body.erro).toMatch(/voltam ao original às 3h/)
  })

  it('na demo, limita também os logins certos', async () => {
    const demo = criarDemo(db, { relogio: () => agora, entradas: { maximo: 2, janela: 60_000 } })
    const app = criarApp({ db, demo, relogio: () => agora })
    expect((await request(app).post('/api/auth/login').send(USUARIO_DEMO)).status).toBe(200)
    expect((await request(app).post('/api/auth/login').send(USUARIO_DEMO)).status).toBe(200)
    expect((await request(app).post('/api/auth/login').send(USUARIO_DEMO)).status).toBe(429)
  })

  it('fora da demo não há limite de alterações nem teto', async () => {
    const cliente = await entrar(criarApp({ db, relogio: () => agora }))
    for (let i = 0; i < 5; i++) {
      expect((await cliente.post('/api/pacientes').send({ nome: `Pessoa ${'abcde'[i]}`, telefone: '(00) 90000-0000' })).status).toBe(201)
    }
  })
})

describe('proteções gerais', () => {
  it('não desativa o último profissional nem o último serviço ativos', async () => {
    const cliente = await entrar(criarApp({ db, relogio: () => agora }))
    for (const [rota, chaves] of [['profissionais', ['nome', 'area', 'cor']], ['servicos', ['nome', 'duracaoMin', 'precoCentavos']]]) {
      const ativos = (await cliente.get(`/api/${rota}`)).body.itens.filter((i) => i.ativo)
      const desativar = (item) => cliente.put(`/api/${rota}/${item.id}`).send({ ...Object.fromEntries(chaves.map((c) => [c, item[c]])), ativo: false })
      for (const item of ativos.slice(0, -1)) expect((await desativar(item)).status).toBe(200)
      const ultimo = await desativar(ativos.at(-1))
      expect(ultimo.status).toBe(422)
      expect(ultimo.body.erro).toMatch(/único/)
    }
  })

  it('guarda no máximo SESSOES_POR_USUARIO sessões por usuário', () => {
    const { id } = db.prepare('SELECT id FROM usuarios LIMIT 1').get()
    for (let i = 0; i < SESSOES_POR_USUARIO + 5; i++) criarSessao(db, id)
    expect(db.prepare('SELECT COUNT(*) AS total FROM sessoes WHERE usuario_id = ?').get(id).total).toBe(SESSOES_POR_USUARIO)
  })

  it('limitador: IPv6 contado por bloco /64 e memória com teto', () => {
    expect(chaveDoIp('203.0.113.7')).toBe('203.0.113.7')
    expect(chaveDoIp('::ffff:127.0.0.1')).toBe('::ffff:127.0.0.1')
    expect(chaveDoIp('2001:db8:0:1:aaaa::1')).toBe(chaveDoIp('2001:0DB8:0000:0001:bbbb:cccc:dddd:eeee'))
    expect(chaveDoIp('2001:db8::1')).toBe('2001:db8:0:0::/64')
    expect(chaveDoIp('2001:db8:0:1::1')).not.toBe(chaveDoIp('2001:db8:0:2::1'))
    const limitador = criarLimitador({ maximo: 1, teto: 3 })
    for (let i = 0; i < 10; i++) limitador.falhou(`10.0.0.${i}`)
    expect(limitador.tamanho()).toBe(3)
    expect(limitador.bloqueado('10.0.0.9')).toBe(true)
  })

  it('login certo não zera os erros anteriores do IP', async () => {
    const app = criarApp({ db })
    const tentar = (senha) => request(app).post('/api/auth/login').send({ ...USUARIO_DEMO, senha })
    for (let i = 0; i < 4; i++) expect((await tentar('errada')).status).toBe(401)
    expect((await tentar(USUARIO_DEMO.senha)).status).toBe(200)
    expect((await tentar('errada')).status).toBe(401) // 5º erro
    expect((await tentar(USUARIO_DEMO.senha)).status).toBe(429)
  })

  it('entrar de novo invalida a sessão que o navegador já tinha', async () => {
    const app = criarApp({ db })
    const primeira = await request(app).post('/api/auth/login').send(USUARIO_DEMO)
    const cookieAntigo = primeira.headers['set-cookie'][0].split(';')[0]
    await request(app).post('/api/auth/login').set('Cookie', cookieAntigo).send(USUARIO_DEMO)
    expect((await request(app).get('/api/auth/eu').set('Cookie', cookieAntigo)).status).toBe(401)
  })

  it('e-mail com mais de 254 caracteres é recusado', async () => {
    const longo = `${'a'.repeat(250)}@aurora.example`
    expect((await request(criarApp({ db })).post('/api/auth/login').send({ email: longo, senha: 'x' })).status).toBe(400)
    const cliente = await entrar(criarApp({ db }))
    expect((await cliente.post('/api/pacientes').send({ nome: 'Pessoa Teste', telefone: '(00) 90000-0000', email: longo })).status).toBe(400)
  })

  it('com TRUST_PROXY=2 (Cloudflare + Render), o IP é o que a Cloudflare viu, não o inventado', async () => {
    const app = criarApp({ db, proxies: 2 })
    const r = await request(app).get('/api/saude').set('X-Forwarded-For', '203.0.113.9, 198.51.100.20, 172.70.1.1')
    expect(r.body.seuIp).toBe('198.51.100.20')
  })

  it('com IP_CABECALHO, o limite usa o IP do cabeçalho (válido) e ignora valor inventado inválido', async () => {
    const app = criarApp({ db, proxies: 1, cabecalhoIp: 'cf-connecting-ip' })
    const ver = (h) => request(app).get('/api/saude').set(h).then((r) => r.body.seuIp)
    expect(await ver({ 'CF-Connecting-IP': '198.51.100.7', 'X-Forwarded-For': '10.0.0.1' })).toBe('198.51.100.7')
    expect(await ver({ 'CF-Connecting-IP': '<script>', 'X-Forwarded-For': '10.0.0.1' })).toBe('10.0.0.1')
    const tentar = (ip) => request(app).post('/api/auth/login').set('CF-Connecting-IP', ip).send({ ...USUARIO_DEMO, senha: 'errada' })
    for (let i = 0; i < 5; i++) await tentar('198.51.100.7')
    expect((await tentar('198.51.100.7')).status).toBe(429)
    expect((await tentar('198.51.100.8')).status).toBe(401) // outro visitante não é afetado
  })

  it('cabeçalhos de isolamento e permissões', async () => {
    const r = await request(criarApp({ db })).get('/api/saude')
    expect(r.headers['permissions-policy']).toMatch(/camera=()/)
    expect(r.headers['cross-origin-opener-policy']).toBe('same-origin')
  })

  it('respostas da API não ficam em cache', async () => {
    expect((await request(criarApp({ db })).get('/api/saude')).headers['cache-control']).toBe('no-store')
  })
})

describe('produção', () => {
  // Pasta de tela falsa: o teste não depende de rodar o build antes.
  function pastaTela() {
    const pasta = mkdtempSync(join(tmpdir(), 'aurora-tela-'))
    mkdirSync(join(pasta, 'assets'))
    writeFileSync(join(pasta, 'index.html'), '<!doctype html><script type="module" src="/assets/index-abc123.js"></script>')
    writeFileSync(join(pasta, 'assets', 'index-abc123.js'), `console.log("${'aurora '.repeat(500)}")`)
    return pasta
  }

  it('cache: arquivos com hash por um ano, index.html sempre conferido, e gzip', async () => {
    const app = criarApp({ db, producao: true, pastaTela: pastaTela() })
    const pagina = await request(app).get('/agenda')
    expect(pagina.headers['cache-control']).toBe('no-cache')
    expect(pagina.headers['strict-transport-security']).toBe('max-age=15552000')
    const arquivo = await request(app).get('/assets/index-abc123.js').set('Accept-Encoding', 'gzip')
    expect(arquivo.headers['cache-control']).toBe('public, max-age=31536000, immutable')
    expect(arquivo.headers['content-encoding']).toBe('gzip') // o index.html é pequeno demais para valer a compressão
  })

  it('arquivo de uma versão antiga responde 404, não o index.html', async () => {
    const app = criarApp({ db, producao: true, pastaTela: pastaTela() })
    const velho = await request(app).get('/assets/index-velho999.js')
    expect(velho.status).toBe(404)
    expect(velho.text).toBe('')
  })
})
