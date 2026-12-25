import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { abrirBanco } from '../server/db.js'
import { popular, USUARIO_DEMO } from '../server/seed.js'
import { criarApp } from '../server/app.js'

let app
let db

beforeEach(async () => {
  db = abrirBanco(':memory:')
  await popular(db, { agora: '2026-12-16 10:00' }) // uma quarta-feira
  app = criarApp({ db })
})

const entrar = (cliente, dados = USUARIO_DEMO) => cliente.post('/api/auth/login').send(dados)

describe('login', () => {
  it('entra com e-mail e senha corretos e cria um cookie protegido', async () => {
    const resposta = await entrar(request(app))
    expect(resposta.status).toBe(200)
    expect(resposta.body.usuario).toMatchObject({ email: USUARIO_DEMO.email, papel: 'admin' })
    expect(resposta.body.usuario).not.toHaveProperty('senha_hash')
    const cookie = resposta.headers['set-cookie'][0]
    expect(cookie).toMatch(/^sessao=/)
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=Lax/i)
  })

  it('aceita o e-mail com letras maiúsculas', async () => {
    const resposta = await entrar(request(app), { ...USUARIO_DEMO, email: USUARIO_DEMO.email.toUpperCase() })
    expect(resposta.status).toBe(200)
  })

  it('recusa senha errada e e-mail inexistente com a mesma mensagem', async () => {
    const senhaErrada = await entrar(request(app), { ...USUARIO_DEMO, senha: 'errada' })
    const emailInexistente = await entrar(request(app), { email: 'ninguem@aurora.example', senha: 'demo1234' })
    expect(senhaErrada.status).toBe(401)
    expect(emailInexistente.status).toBe(401)
    expect(senhaErrada.body.erro).toBe(emailInexistente.body.erro)
  })

  it('devolve o erro de cada campo quando os dados são inválidos', async () => {
    const resposta = await entrar(request(app), { email: 'sem-arroba', senha: '' })
    expect(resposta.status).toBe(400)
    expect(resposta.body.campos).toHaveProperty('email')
    expect(resposta.body.campos).toHaveProperty('senha')
  })

  it('bloqueia depois de 5 tentativas erradas, mesmo com a senha certa', async () => {
    for (let i = 0; i < 5; i++) await entrar(request(app), { ...USUARIO_DEMO, senha: 'errada' })
    const resposta = await entrar(request(app))
    expect(resposta.status).toBe(429)
  })

  it('não deixa passar várias tentativas enviadas ao mesmo tempo', async () => {
    const respostas = await Promise.all(
      Array.from({ length: 12 }, () => entrar(request(app), { ...USUARIO_DEMO, senha: 'errada' })),
    )
    const status = respostas.map((r) => r.status)
    expect(status.filter((s) => s === 401)).toHaveLength(5)
    expect(status.filter((s) => s === 429)).toHaveLength(7)
  })

  it('aceita e-mail com espaços antes ou depois', async () => {
    const resposta = await entrar(request(app), { ...USUARIO_DEMO, email: `  ${USUARIO_DEMO.email} ` })
    expect(resposta.status).toBe(200)
  })

  it('recusa alterações que não são JSON', async () => {
    const resposta = await request(app).post('/api/auth/login').type('form').send('email=a@b.com&senha=x')
    expect(resposta.status).toBe(415)
  })

  it('responde 400 para JSON malformado', async () => {
    const resposta = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email":')
    expect(resposta.status).toBe(400)
  })
})

describe('sessão', () => {
  it('bloqueia rotas protegidas sem login', async () => {
    expect((await request(app).get('/api/auth/eu')).status).toBe(401)
    expect((await request(app).get('/api/resumo')).status).toBe(401)
  })

  it('ignora um cookie de sessão inventado', async () => {
    const resposta = await request(app).get('/api/auth/eu').set('Cookie', 'sessao=inventado')
    expect(resposta.status).toBe(401)
  })

  it('mantém o usuário logado e encerra a sessão ao sair', async () => {
    const cliente = request.agent(app)
    await entrar(cliente)
    expect((await cliente.get('/api/auth/eu')).body.usuario.email).toBe(USUARIO_DEMO.email)

    const saida = await cliente.post('/api/auth/sair').send({})
    expect(saida.status).toBe(204)
    expect((await cliente.get('/api/auth/eu')).status).toBe(401)
  })

  it('não aceita o token antigo depois de sair', async () => {
    const login = await entrar(request(app))
    const cookie = login.headers['set-cookie'][0].split(';')[0]
    await request(app).post('/api/auth/sair').set('Cookie', cookie).send({})
    expect((await request(app).get('/api/auth/eu').set('Cookie', cookie)).status).toBe(401)
  })
})

describe('dados de demonstração', () => {
  it('usa apenas telefones com DDD 00 e e-mails .example', () => {
    const pacientes = db.prepare('SELECT telefone, email FROM pacientes').all()
    expect(pacientes.length).toBeGreaterThan(0)
    for (const p of pacientes) {
      expect(p.telefone).toMatch(/^\(00\) /)
      expect(p.email).toMatch(/\.example$/)
    }
  })

  it('não gera horários sobrepostos para o mesmo profissional', () => {
    const conflitos = db.prepare(`
      SELECT COUNT(*) AS total FROM agendamentos a JOIN agendamentos b
        ON a.profissional_id = b.profissional_id AND a.id < b.id
       AND a.inicio < b.fim AND b.inicio < a.fim
    `).get().total
    expect(conflitos).toBe(0)
  })

  it('não marca o mesmo paciente em dois horários ao mesmo tempo', () => {
    const conflitos = db.prepare(`
      SELECT COUNT(*) AS total FROM agendamentos a JOIN agendamentos b
        ON a.paciente_id = b.paciente_id AND a.id < b.id
       AND a.inicio < b.fim AND b.inicio < a.fim
    `).get().total
    expect(conflitos).toBe(0)
  })

  it('mostra o resumo do dia para quem está logado', async () => {
    const cliente = request.agent(app)
    await entrar(cliente)
    const resposta = await cliente.get('/api/resumo')
    expect(resposta.status).toBe(200)
    expect(resposta.body.pacientes).toBe(18)
    expect(typeof resposta.body.atendimentosHoje).toBe('number')
  })
})

describe('servidor', () => {
  it('envia cabeçalhos de segurança e não pode ser aberto dentro de outro site', async () => {
    const resposta = await request(app).get('/api/auth/eu')
    expect(resposta.headers['x-frame-options']).toBe('DENY')
    expect(resposta.headers['content-security-policy']).toMatch(/frame-ancestors 'none'/)
    expect(resposta.headers['x-content-type-options']).toBe('nosniff')
    expect(resposta.headers).not.toHaveProperty('x-powered-by')
  })

  it('em produção entrega a tela em qualquer endereço e não mostra detalhes de erros', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'tela-'))
    writeFileSync(join(pasta, 'index.html'), '<!doctype html><title>tela</title>')
    const appProducao = criarApp({ db, producao: true, pastaTela: pasta })

    const pagina = await request(appProducao).get('/agenda/semana')
    expect(pagina.status).toBe(200)
    expect(pagina.text).toContain('<title>tela</title>')

    expect((await request(appProducao).get('/api/nao-existe')).body.erro).toBeTruthy()

    const malformado = await request(appProducao).get('/%E0')
    expect(malformado.status).toBe(400)
    expect(malformado.text).not.toMatch(/at .*\(|node_modules|[A-Z]:\\/)
  })

  it('em produção grava o cookie com Secure', async () => {
    const appProducao = criarApp({ db, producao: true })
    const resposta = await entrar(request(appProducao))
    expect(resposta.headers['set-cookie'][0]).toMatch(/Secure/)
  })
})
