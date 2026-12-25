import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { abrirBanco } from '../server/db.js'
import { popular, USUARIO_DEMO } from '../server/seed.js'
import { gerarHash } from '../server/auth.js'
import { criarApp } from '../server/app.js'

let app
let db
let admin

beforeEach(async () => {
  db = abrirBanco(':memory:')
  await popular(db, { agora: '2026-12-16 10:00' })
  app = criarApp({ db })
  admin = request.agent(app)
  await admin.post('/api/auth/login').send(USUARIO_DEMO)
})

async function entrarComoRecepcao() {
  db.prepare("INSERT INTO usuarios (nome, email, senha_hash, papel) VALUES ('Recepção 2', 'recepcao2@aurora.example', ?, 'recepcao')")
    .run(await gerarHash('outra-senha'))
  const recepcao = request.agent(app)
  await recepcao.post('/api/auth/login').send({ email: 'recepcao2@aurora.example', senha: 'outra-senha' })
  return recepcao
}

const novoPaciente = { nome: 'Carla Menezes', telefone: '00 98888-7777', email: 'Carla@Email.Example', observacoes: '' }

describe('acesso', () => {
  it('exige login em todos os cadastros', async () => {
    for (const caminho of ['/api/pacientes', '/api/pacientes/1', '/api/servicos', '/api/profissionais']) {
      expect((await request(app).get(caminho)).status).toBe(401)
    }
    expect((await request(app).post('/api/pacientes').send(novoPaciente)).status).toBe(401)
  })

  it('a conta de demonstração da recepção existe e tem o papel certo', async () => {
    const resposta = await request(app).post('/api/auth/login').send({ email: 'recepcao@aurora.example', senha: 'demo1234' })
    expect(resposta.body.usuario.papel).toBe('recepcao')
  })

  it('recepção cuida de pacientes, mas não altera serviços nem equipe', async () => {
    const recepcao = await entrarComoRecepcao()
    expect((await recepcao.post('/api/pacientes').send(novoPaciente)).status).toBe(201)
    expect((await recepcao.get('/api/servicos')).status).toBe(200)
    expect((await recepcao.post('/api/servicos').send({ nome: 'Raio X', duracaoMin: 15, precoCentavos: 8000 })).status).toBe(403)
    expect((await recepcao.put('/api/profissionais/1').send({ nome: 'Nova Pessoa', area: 'Clínica', cor: 'verde' })).status).toBe(403)
  })
})

describe('pacientes', () => {
  it('lista em ordem alfabética e em páginas de 20', async () => {
    for (let i = 0; i < 5; i++) {
      await admin.post('/api/pacientes').send({ ...novoPaciente, nome: `Zélia Teste ${i}` })
    }
    const primeira = await admin.get('/api/pacientes')
    expect(primeira.body.total).toBe(23)
    expect(primeira.body.itens).toHaveLength(20)
    expect(primeira.body.itens[0].nome).toBe('Ana Beatriz Rocha')
    const segunda = await admin.get('/api/pacientes?pagina=2')
    expect(segunda.body.itens).toHaveLength(3)
  })

  it('busca sem diferenciar acento e maiúscula', async () => {
    const resposta = await admin.get('/api/pacientes?busca=OTAVIO')
    expect(resposta.body.itens.map((p) => p.nome)).toEqual(['Otávio Mendes'])
  })

  it('busca pelo telefone com ou sem formatação', async () => {
    const { telefone } = db.prepare("SELECT telefone FROM pacientes WHERE nome = 'Elisa Moura'").get()
    const digitos = telefone.replace(/\D/g, '').slice(-6)
    const resposta = await admin.get(`/api/pacientes?busca=${digitos}`)
    expect(resposta.body.itens.map((p) => p.nome)).toContain('Elisa Moura')
  })

  it('trata % e _ como texto comum na busca', async () => {
    expect((await admin.get('/api/pacientes?busca=%25')).body.total).toBe(0)
    expect((await admin.get('/api/pacientes?busca=_')).body.total).toBe(0)
  })

  it('cadastra normalizando telefone, e-mail e campos vazios', async () => {
    const resposta = await admin.post('/api/pacientes').send(novoPaciente)
    expect(resposta.status).toBe(201)
    expect(resposta.body).toMatchObject({
      nome: 'Carla Menezes',
      telefone: '(00) 98888-7777',
      email: 'carla@email.example',
      observacoes: null,
    })
  })

  it('recusa dados inválidos dizendo o problema de cada campo', async () => {
    const resposta = await admin.post('/api/pacientes').send({ nome: 'A', telefone: '123', email: 'sem-arroba' })
    expect(resposta.status).toBe(400)
    expect(Object.keys(resposta.body.campos).sort()).toEqual(['email', 'nome', 'telefone'])
  })

  it('edita e mostra o histórico de atendimentos', async () => {
    const id = db.prepare("SELECT id FROM pacientes WHERE nome = 'Bruno Carvalho'").get().id
    const edicao = await admin.put(`/api/pacientes/${id}`).send({ nome: 'Bruno Carvalho Lima', telefone: '00911112222' })
    expect(edicao.status).toBe(200)
    expect(edicao.body.nome).toBe('Bruno Carvalho Lima')

    const detalhe = await admin.get(`/api/pacientes/${id}`)
    expect(detalhe.body.telefone).toBe('(00) 91111-2222')
    expect(detalhe.body.atendimentos.length).toBeGreaterThan(0)
  })

  it('exclui paciente sem atendimentos', async () => {
    const { body } = await admin.post('/api/pacientes').send(novoPaciente)
    expect((await admin.delete(`/api/pacientes/${body.id}`).send({})).status).toBe(204)
    expect((await admin.get(`/api/pacientes/${body.id}`)).status).toBe(404)
  })

  it('não exclui paciente com atendimentos', async () => {
    const { paciente_id: id } = db.prepare('SELECT paciente_id FROM agendamentos LIMIT 1').get()
    const resposta = await admin.delete(`/api/pacientes/${id}`).send({})
    expect(resposta.status).toBe(409)
    expect(resposta.body.erro).toMatch(/não pode ser excluído/)
  })

  it('aguenta número de página absurdo na URL', async () => {
    const resposta = await admin.get('/api/pacientes?pagina=99999999999999999999')
    expect(resposta.status).toBe(200)
    expect(resposta.body.itens).toEqual([])
  })

  it('responde 404 para id inexistente ou inválido', async () => {
    expect((await admin.get('/api/pacientes/99999')).status).toBe(404)
    expect((await admin.get('/api/pacientes/abc')).status).toBe(404)
    expect((await admin.put('/api/pacientes/99999').send(novoPaciente)).status).toBe(404)
    expect((await admin.delete('/api/pacientes/0').send({})).status).toBe(404)
  })
})

describe('serviços', () => {
  it('cadastra, edita e desativa', async () => {
    const criado = await admin.post('/api/servicos').send({ nome: 'Raio X', duracaoMin: 15, precoCentavos: 8000 })
    expect(criado.status).toBe(201)
    expect(criado.body).toMatchObject({ nome: 'Raio X', duracaoMin: 15, precoCentavos: 8000, ativo: true })

    const desativado = await admin.put(`/api/servicos/${criado.body.id}`).send({ ...criado.body, ativo: false })
    expect(desativado.body.ativo).toBe(false)

    const lista = await admin.get('/api/servicos')
    expect(lista.body.itens.at(-1)).toMatchObject({ nome: 'Raio X', ativo: false }) // inativos por último
  })

  it('recusa duração fora das regras e preço negativo', async () => {
    const resposta = await admin.post('/api/servicos').send({ nome: 'Teste', duracaoMin: 7, precoCentavos: -1 })
    expect(resposta.status).toBe(400)
    expect(resposta.body.campos).toHaveProperty('duracaoMin')
    expect(resposta.body.campos).toHaveProperty('precoCentavos')
    const quebrado = await admin.post('/api/servicos').send({ nome: 'Teste', duracaoMin: 22, precoCentavos: 100 })
    expect(quebrado.body.campos.duracaoMin).toMatch(/múltiplos de 5/)
  })
})

describe('profissionais', () => {
  it('cadastra e edita', async () => {
    const criado = await admin.post('/api/profissionais').send({ nome: 'Beatriz Souza', area: 'Ortodontia', cor: 'ceu' })
    expect(criado.status).toBe(201)
    const editado = await admin.put(`/api/profissionais/${criado.body.id}`).send({ ...criado.body, area: 'Ortodontia infantil' })
    expect(editado.body.area).toBe('Ortodontia infantil')
    expect((await admin.get('/api/profissionais')).body.itens).toHaveLength(4)
  })

  it('recusa cor fora da paleta', async () => {
    const resposta = await admin.post('/api/profissionais').send({ nome: 'Beatriz Souza', area: 'Ortodontia', cor: 'roxo' })
    expect(resposta.status).toBe(400)
    expect(resposta.body.campos).toHaveProperty('cor')
  })
})
