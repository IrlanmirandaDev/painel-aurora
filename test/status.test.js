import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { abrirBanco } from '../server/db.js'
import { popular, USUARIO_DEMO } from '../server/seed.js'
import { criarApp } from '../server/app.js'
import { ACESSOS_DEMO } from '../shared/config.js'
import { statusPermitidos } from '../shared/status.js'
import { mensagemConfirmacao } from '../shared/mensagem.js'

// Relógio fixo: quarta-feira, 16/12/2026, 10h.
let agora = '2026-12-16 10:00'
let db
let api

// Grava direto no banco (sem as regras da API), para montar cada cenário. Serviço 1 = 30 min, R$ 120; serviço 3 = 60 min, R$ 250.
function inserir(inicio, status = 'agendado', { profissional = 1, servico = 1, paciente = 1 } = {}) {
  const duracao = servico === 3 ? 60 : 30
  const [h, m] = inicio.slice(11).split(':').map(Number)
  const fim = `${inicio.slice(0, 10)} ${String(h + Math.floor((m + duracao) / 60)).padStart(2, '0')}:${String((m + duracao) % 60).padStart(2, '0')}`
  return Number(db.prepare(`
    INSERT INTO agendamentos (paciente_id, profissional_id, servico_id, inicio, fim, status, criado_em) VALUES (?, ?, ?, ?, ?, ?, '2026-12-01 09:00')
  `).run(paciente, profissional, servico, inicio, fim, status).lastInsertRowid)
}
// Envia o que a tela estaria mostrando (status e início atuais do banco), como a tela faz.
function mudar(id, status, cliente = api, visto) {
  const atual = db.prepare('SELECT status, inicio FROM agendamentos WHERE id = ?').get(id) ?? { status: 'agendado', inicio: '2026-12-17 09:00' }
  return cliente.post(`/api/agendamentos/${id}/status`).send({ status, de: atual.status, inicio: atual.inicio, ...visto })
}

beforeEach(async () => {
  agora = '2026-12-16 10:00'
  db = abrirBanco(':memory:')
  await popular(db, { agora })
  db.exec('DELETE FROM agendamentos') // o histórico vai junto (ON DELETE CASCADE)
  api = request.agent(criarApp({ db, relogio: () => agora }))
  await api.post('/api/auth/login').send(USUARIO_DEMO)
})

describe('regras de status (função compartilhada)', () => {
  it('libera só as mudanças que valem em cada momento', () => {
    const antes = '2026-12-16 09:00'
    const depois = '2026-12-16 11:00'
    expect(statusPermitidos('agendado', depois, antes)).toEqual(['confirmado'])
    expect(statusPermitidos('agendado', antes, depois)).toEqual(['concluido', 'faltou'])
    expect(statusPermitidos('confirmado', depois, antes)).toEqual([])
    expect(statusPermitidos('confirmado', antes, antes)).toEqual(['concluido', 'faltou']) // começou agora
    expect(statusPermitidos('concluido', antes, depois)).toEqual(['faltou'])
    expect(statusPermitidos('faltou', antes, depois)).toEqual(['concluido'])
    expect(statusPermitidos('cancelado', antes, depois)).toEqual([])
  })
})

describe('mudar status', () => {
  it('confirma antes do horário e registra quem confirmou', async () => {
    const id = inserir('2026-12-17 09:00')
    const resposta = await mudar(id, 'confirmado')
    expect(resposta.status).toBe(200)
    expect(resposta.body.status).toBe('confirmado')
    const { body } = await api.get(`/api/agendamentos/${id}`)
    expect(body.historico).toEqual([{ acao: 'confirmado', criadoEm: agora, usuario: 'Clara Nogueira' }])
  })

  it('recusa confirmar de novo ou depois que o horário começou', async () => {
    const futuro = inserir('2026-12-17 09:00', 'confirmado')
    expect((await mudar(futuro, 'confirmado')).body.erro).toMatch(/já está/)
    const passou = inserir('2026-12-16 09:00')
    expect((await mudar(passou, 'confirmado')).body.erro).toMatch(/antes do horário/)
  })

  it('presença e falta só depois que o horário começa', async () => {
    const futuro = inserir('2026-12-16 10:30', 'confirmado')
    const resposta = await mudar(futuro, 'concluido')
    expect(resposta.status).toBe(422)
    expect(resposta.body.erro).toMatch(/depois que o horário começa/)
    const agoraMesmo = inserir('2026-12-16 10:00', 'confirmado', { profissional: 2 })
    expect((await mudar(agoraMesmo, 'concluido')).status).toBe(200)
    const semConfirmar = inserir('2026-12-16 08:00', 'agendado', { profissional: 3 })
    expect((await mudar(semConfirmar, 'faltou')).status).toBe(200) // não confirmou, mas veio ou faltou
  })

  it('corrige presença e falta trocadas, mas não reabre o atendimento', async () => {
    const id = inserir('2026-12-16 08:00', 'faltou')
    expect((await mudar(id, 'concluido')).body.status).toBe('concluido')
    expect((await mudar(id, 'faltou')).body.status).toBe('faltou')
    expect((await mudar(id, 'confirmado')).body.erro).toMatch(/encerrado/)
  })

  it('cancelado não muda de status', async () => {
    const id = inserir('2026-12-17 09:00', 'cancelado')
    expect((await mudar(id, 'confirmado')).body.erro).toMatch(/cancelado/)
  })

  it('recusa status fora da lista e atendimento inexistente', async () => {
    const id = inserir('2026-12-17 09:00')
    for (const status of ['cancelado', 'agendado', 'qualquer', undefined]) {
      const resposta = await mudar(id, status)
      expect(resposta.status).toBe(400)
      expect(resposta.body.campos).toHaveProperty('status')
    }
    expect((await mudar(99999, 'confirmado')).status).toBe(404)
  })

  it('recepção também muda status, e o histórico registra o nome dela', async () => {
    const recepcao = ACESSOS_DEMO.find((c) => c.papel === 'recepcao')
    const cliente = request.agent(criarApp({ db, relogio: () => agora }))
    await cliente.post('/api/auth/login').send({ email: recepcao.email, senha: recepcao.senha })
    const id = inserir('2026-12-17 09:00')
    expect((await mudar(id, 'confirmado', cliente)).status).toBe(200)
    expect((await api.get(`/api/agendamentos/${id}`)).body.historico.at(-1).usuario).toBe('Júlia Ramos')
  })

  it('tela desatualizada não grava por cima: status ou horário mudou em outro computador', async () => {
    const id = inserir('2026-12-16 08:00', 'concluido')
    const presenca = await mudar(id, 'faltou', api, { de: 'agendado' }) // a tela ainda mostrava Agendado
    expect(presenca.status).toBe(409)
    expect(presenca.body.erro).toMatch(/alterado em outro computador/)
    expect(db.prepare('SELECT status FROM agendamentos WHERE id = ?').get(id).status).toBe('concluido')
    const futuro = inserir('2026-12-18 09:00')
    expect((await mudar(futuro, 'confirmado', api, { inicio: '2026-12-17 09:00' })).status).toBe(409) // remarcado depois que a mensagem foi aberta
  })

  it('exige login', async () => {
    const id = inserir('2026-12-17 09:00')
    expect((await mudar(id, 'confirmado', request(criarApp({ db })))).status).toBe(401)
  })
})

describe('histórico', () => {
  it('registra marcar, remarcar, alterar e cancelar, em ordem', async () => {
    const base = { pacienteId: 1, profissionalId: 1, servicoId: 1, dia: '2026-12-17', hora: '09:00' }
    const { body } = await api.post('/api/agendamentos').send(base)
    await api.put(`/api/agendamentos/${body.id}`).send({ ...base, hora: '10:00' })
    await api.put(`/api/agendamentos/${body.id}`).send({ ...base, hora: '10:00', observacoes: 'Prefere manhã' })
    await api.post(`/api/agendamentos/${body.id}/cancelar`).send({})
    const { historico } = (await api.get(`/api/agendamentos/${body.id}`)).body
    expect(historico.map((h) => h.acao)).toEqual(['marcado', 'remarcado', 'alterado', 'cancelado'])
    expect(historico.every((h) => h.usuario === 'Clara Nogueira')).toBe(true)
  })

  it('salvar a remarcação sem mudar nada não registra no histórico', async () => {
    const base = { pacienteId: 1, profissionalId: 1, servicoId: 1, dia: '2026-12-17', hora: '09:00', observacoes: 'Oi' }
    const { body } = await api.post('/api/agendamentos').send(base)
    expect((await api.put(`/api/agendamentos/${body.id}`).send(base)).status).toBe(200)
    expect((await api.get(`/api/agendamentos/${body.id}`)).body.historico.map((h) => h.acao)).toEqual(['marcado'])
  })

  it('histórico do seed tem horários plausíveis: marcado antes do atendimento, nada no futuro', async () => {
    const novo = abrirBanco(':memory:')
    await popular(novo, { agora })
    const linhas = novo.prepare('SELECT h.acao, h.criado_em AS em, a.inicio, a.fim FROM historico h JOIN agendamentos a ON a.id = h.agendamento_id').all()
    expect(linhas.every((h) => h.em <= agora)).toBe(true)
    expect(linhas.filter((h) => h.acao === 'marcado').every((h) => h.em < h.inicio)).toBe(true)
    expect(linhas.filter((h) => h.acao === 'concluido').every((h) => h.em === h.fim || h.em === agora)).toBe(true)
  })

  it('os dados de demonstração vêm com histórico sem usuário', async () => {
    const novo = abrirBanco(':memory:')
    await popular(novo, { agora })
    const { total } = novo.prepare('SELECT COUNT(*) AS total FROM agendamentos').get()
    const marcados = novo.prepare("SELECT COUNT(*) AS total FROM historico WHERE acao = 'marcado' AND usuario_id IS NULL").get().total
    expect(marcados).toBe(total)
  })
})

describe('mensagem de confirmação', () => {
  it('usa o primeiro nome, o dia da semana e a data', () => {
    const texto = mensagemConfirmacao({ paciente: 'Ana Beatriz Rocha', servico: 'Avaliação inicial', profissional: 'Marina Costa', inicio: '2026-12-17 09:00' })
    expect(texto).toMatch(/^Olá, Ana! Aqui é da Aurora Odontologia\./)
    expect(texto).toContain('Avaliação inicial, com Marina Costa, na quinta, 17/12, às 09:00.')
    expect(texto).not.toMatch(/whatsapp|wa\.me|https?:/i) // só texto: a clínica é fictícia
  })

  it('usa "no" para sábado', () => {
    expect(mensagemConfirmacao({ paciente: 'Bruno', servico: 'Urgência', profissional: 'Rafael Lima', inicio: '2026-12-19 08:30' })).toContain('no sábado, 19/12, às 08:30')
  })
})

describe('painel', () => {
  it('conta o dia por status e lista os atendimentos de hoje', async () => {
    inserir('2026-12-16 08:00', 'concluido')
    inserir('2026-12-16 09:00', 'faltou')
    const proximo = inserir('2026-12-16 11:00', 'confirmado')
    inserir('2026-12-16 14:00', 'agendado')
    inserir('2026-12-16 15:00', 'cancelado')
    const { body } = await api.get('/api/painel')
    expect(body).toMatchObject({ agora, hoje: '2026-12-16', proximoDia: '2026-12-17', pacientes: 18 })
    expect(body.contagemHoje).toEqual({ agendado: 1, confirmado: 1, concluido: 1, faltou: 1, cancelado: 1 })
    expect(body.atendimentosHoje.map((a) => a.inicio.slice(11))).toEqual(['08:00', '09:00', '11:00', '14:00', '15:00'])
    expect(body.proximo.id).toBe(proximo)
  })

  it('lista os não confirmados do próximo dia de atendimento', async () => {
    inserir('2026-12-17 09:00', 'agendado')
    inserir('2026-12-17 10:00', 'confirmado')
    inserir('2026-12-17 11:00', 'cancelado')
    const { body } = await api.get('/api/painel')
    expect(body.confirmarProximoDia).toHaveLength(1)
    expect(body.totalProximoDia).toBe(2)
  })

  it('no sábado, o próximo dia de atendimento é segunda', async () => {
    agora = '2026-12-19 10:00'
    expect((await api.get('/api/painel')).body.proximoDia).toBe('2026-12-21')
  })

  it('faltas dos últimos 30 dias e valor concluído no mês', async () => {
    inserir('2026-12-16 08:00', 'concluido') // R$ 120
    inserir('2026-12-01 09:00', 'concluido', { servico: 3 }) // R$ 250
    inserir('2026-12-10 09:00', 'faltou')
    inserir('2026-11-30 09:00', 'concluido') // mês passado: fora do valor, dentro dos 30 dias
    inserir('2026-11-01 09:00', 'faltou') // fora dos 30 dias
    const { body } = await api.get('/api/painel')
    expect(body.faltas).toEqual({ encerrados: 4, faltas: 1, dias: 30, percentual: 25 })
    expect(body.concluidosMes).toEqual({ quantidade: 2, valorCentavos: 37000 })
  })

  it('sem atendimentos encerrados, a taxa de faltas fica vazia', async () => {
    expect((await api.get('/api/painel')).body.faltas.percentual).toBeNull()
  })

  it('ocupação da semana por profissional, sem contar cancelados', async () => {
    inserir('2026-12-14 08:00', 'concluido', { servico: 3 }) // segunda, 60 min
    inserir('2026-12-19 09:00', 'agendado') // sábado, 30 min
    inserir('2026-12-17 09:00', 'cancelado', { servico: 3 })
    inserir('2026-12-21 09:00', 'agendado') // semana que vem
    const { body } = await api.get('/api/painel')
    expect(body.ocupacao).toMatchObject({ de: '2026-12-14', ate: '2026-12-19', minutosAbertos: 5 * 600 + 240 })
    const marina = body.ocupacao.profissionais.find((p) => p.nome === 'Marina Costa')
    expect(marina).toMatchObject({ minutos: 90, percentual: 3 })
    expect(body.ocupacao.profissionais).toHaveLength(3)
  })

  it('profissional desativado continua na ocupação enquanto tiver atendimento na semana', async () => {
    inserir('2026-12-15 09:00', 'agendado', { profissional: 2 })
    db.prepare('UPDATE profissionais SET ativo = 0 WHERE id IN (2, 3)').run()
    const nomes = (await api.get('/api/painel')).body.ocupacao.profissionais.map((p) => p.nome)
    expect(nomes).toContain('Rafael Lima') // inativo com atendimento
    expect(nomes).not.toContain('Luiza Martins') // inativa sem atendimento
  })
})
