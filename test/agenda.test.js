import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { abrirBanco } from '../server/db.js'
import { popular, USUARIO_DEMO } from '../server/seed.js'
import { criarApp } from '../server/app.js'

// Relógio fixo: quarta-feira, 16/12/2026, 10h. Quinta = 17, sábado = 19, domingo = 20.
const AGORA = '2026-12-16 10:00'
const QUINTA = '2026-12-17'

let db
let api

// Seed: profissionais 1 Marina, 2 Rafael, 3 Luiza; serviços 1 Avaliação (30 min), 2 Limpeza (45 min), 3 Restauração (60 min).
const marcar = (dados) => api.post('/api/agendamentos').send({ pacienteId: 1, profissionalId: 1, servicoId: 1, dia: QUINTA, hora: '09:00', ...dados })
const horarios = (query) => api.get(`/api/agendamentos/horarios?${new URLSearchParams({ profissional: 1, servico: 1, dia: QUINTA, ...query })}`)

beforeEach(async () => {
  db = abrirBanco(':memory:')
  await popular(db, { agora: AGORA })
  db.exec('DELETE FROM agendamentos') // agenda vazia: cada teste monta o que precisa
  const app = criarApp({ db, relogio: () => AGORA })
  api = request.agent(app)
  await api.post('/api/auth/login').send(USUARIO_DEMO)
})

describe('marcar', () => {
  it('marca e calcula o fim pela duração do serviço', async () => {
    const resposta = await marcar({ servicoId: 2, hora: '14:30' })
    expect(resposta.status).toBe(201)
    expect(resposta.body).toMatchObject({ inicio: '2026-12-17 14:30', fim: '2026-12-17 15:15', status: 'agendado', servico: 'Limpeza e prevenção', profissional: 'Marina Costa' })
  })

  it('recusa horário sobreposto para o mesmo profissional, dizendo com quem', async () => {
    await marcar({ servicoId: 2, hora: '09:00' }) // 09:00–09:45
    const resposta = await marcar({ pacienteId: 2, hora: '09:30' })
    expect(resposta.status).toBe(409)
    expect(resposta.body.erro).toMatch(/Marina Costa já tem atendimento das 09:00 às 09:45/)
  })

  it('recusa um atendimento que engloba outro inteiro', async () => {
    await marcar({ hora: '10:15' }) // 10:15–10:45
    const resposta = await marcar({ pacienteId: 2, servicoId: 3, hora: '10:00' }) // 10:00–11:00
    expect(resposta.status).toBe(409)
  })

  it('aceita encostar no fim do anterior (09:45 depois de 09:00–09:45)', async () => {
    await marcar({ servicoId: 2, hora: '09:00' })
    expect((await marcar({ pacienteId: 2, hora: '09:45' })).status).toBe(201)
  })

  it('permite o mesmo horário com outro profissional', async () => {
    await marcar({ hora: '09:00' })
    expect((await marcar({ pacienteId: 2, profissionalId: 2, hora: '09:00' })).status).toBe(201)
  })

  it('recusa o mesmo paciente em dois lugares ao mesmo tempo', async () => {
    await marcar({ hora: '09:00' })
    const resposta = await marcar({ profissionalId: 2, hora: '09:15' })
    expect(resposta.status).toBe(409)
    expect(resposta.body.erro).toMatch(/Este paciente já tem atendimento das 09:00 às 09:30 com Marina Costa/)
  })

  it('atendimento cancelado não ocupa o horário', async () => {
    const { body } = await marcar({ hora: '09:00' })
    await api.post(`/api/agendamentos/${body.id}/cancelar`).send({})
    expect((await marcar({ pacienteId: 2, hora: '09:00' })).status).toBe(201)
  })

  it('respeita o horário de funcionamento', async () => {
    expect((await marcar({ hora: '07:30' })).status).toBe(422)
    const fimDepois = await marcar({ servicoId: 3, hora: '17:30' }) // terminaria 18:30
    expect(fimDepois.status).toBe(422)
    expect(fimDepois.body.erro).toMatch(/08:00 às 18:00/)
    expect((await marcar({ servicoId: 3, hora: '17:00' })).status).toBe(201) // termina 18:00 em ponto
    expect((await marcar({ dia: '2026-12-19', hora: '11:45' })).status).toBe(422) // sábado fecha 12:00
    const domingo = await marcar({ dia: '2026-12-20' })
    expect(domingo.status).toBe(422)
    expect(domingo.body.erro).toMatch(/não abre/)
  })

  it('não marca no passado', async () => {
    expect((await marcar({ dia: '2026-12-16', hora: '09:30' })).status).toBe(422)
    expect((await marcar({ dia: '2026-12-16', hora: '10:00' })).status).toBe(422) // agora mesmo também não
    expect((await marcar({ dia: '2026-12-16', hora: '10:30' })).status).toBe(201)
  })

  it('não marca com serviço ou profissional inativo', async () => {
    db.prepare('UPDATE servicos SET ativo = 0 WHERE id = 1').run()
    db.prepare('UPDATE profissionais SET ativo = 0 WHERE id = 2').run()
    expect((await marcar({ servicoId: 1 })).body.erro).toMatch(/inativo/)
    expect((await marcar({ servicoId: 2, profissionalId: 2 })).body.erro).toMatch(/inativo/)
  })

  it('recusa paciente, dia ou hora inválidos', async () => {
    expect((await marcar({ pacienteId: 9999 })).status).toBe(422)
    const invalido = await marcar({ dia: '2026-02-30', hora: '9h' })
    expect(invalido.status).toBe(400)
    expect(invalido.body.campos).toHaveProperty('dia')
    expect(invalido.body.campos).toHaveProperty('hora')
    expect((await marcar({ hora: '09:07' })).body.campos.hora).toMatch(/5 em 5/)
  })
})

describe('horários livres', () => {
  it('oferece de 15 em 15 minutos, terminando até o fechamento', async () => {
    const { body } = await horarios({ servico: 2 }) // 45 min
    expect(body.horarios[0]).toBe('08:00')
    expect(body.horarios[1]).toBe('08:15')
    expect(body.horarios.at(-1)).toBe('17:15')
  })

  it('tira os horários ocupados do profissional', async () => {
    await marcar({ servicoId: 3, hora: '09:00' }) // 09:00–10:00
    const { body } = await horarios({}) // 30 min
    expect(body.horarios).toContain('08:30') // 08:30–09:00 encosta
    expect(body.horarios).not.toContain('08:45')
    expect(body.horarios).not.toContain('09:30')
    expect(body.horarios).toContain('10:00')
  })

  it('com paciente, tira também os horários em que ele está com outro profissional', async () => {
    await marcar({ profissionalId: 2, hora: '11:00' })
    const semPaciente = await horarios({})
    const comPaciente = await horarios({ paciente: 1 })
    expect(semPaciente.body.horarios).toContain('11:00')
    expect(comPaciente.body.horarios).not.toContain('11:00')
  })

  it('ao remarcar, o próprio atendimento não bloqueia', async () => {
    const { body } = await marcar({ hora: '09:00' })
    expect((await horarios({})).body.horarios).not.toContain('09:00')
    expect((await horarios({ ignorar: body.id })).body.horarios).toContain('09:00')
  })

  it('hoje só oferece horários futuros; domingo vem fechado', async () => {
    expect((await horarios({ dia: '2026-12-16' })).body.horarios[0]).toBe('10:15')
    expect((await horarios({ dia: '2026-12-20' })).body).toEqual({ horarios: [], fechado: true })
    expect((await horarios({ dia: '2026-12-19', servico: 3 })).body.horarios.at(-1)).toBe('11:00') // sábado até 12:00
  })
})

describe('listar', () => {
  it('lista um período com paciente, serviço e profissional', async () => {
    await marcar({ hora: '09:00' })
    await marcar({ pacienteId: 2, profissionalId: 2, dia: '2026-12-18', hora: '08:00' })
    const { body } = await api.get('/api/agendamentos?de=2026-12-17&ate=2026-12-17')
    expect(body.agora).toBe(AGORA)
    expect(body.itens).toHaveLength(1)
    expect(body.itens[0]).toMatchObject({ paciente: 'Ana Beatriz Rocha', cor: 'verde', telefone: expect.stringMatching(/^\(00\)/) })
    expect((await api.get('/api/agendamentos?de=2026-12-14&ate=2026-12-19&profissional=2')).body.itens).toHaveLength(1)
  })

  it('recusa período inválido ou longo demais', async () => {
    expect((await api.get('/api/agendamentos')).status).toBe(400)
    expect((await api.get('/api/agendamentos?de=2026-12-20&ate=2026-12-10')).status).toBe(400)
    expect((await api.get('/api/agendamentos?de=2026-01-01&ate=2026-06-01')).status).toBe(400)
  })

  it('exige login', async () => {
    expect((await request(criarApp({ db })).get('/api/agendamentos?de=2026-12-17&ate=2026-12-17')).status).toBe(401)
  })
})

describe('remarcar e cancelar', () => {
  it('remarca para outro horário; o próprio horário antigo não conta como conflito', async () => {
    const { body } = await marcar({ servicoId: 3, hora: '09:00' }) // 09:00–10:00
    const resposta = await api.put(`/api/agendamentos/${body.id}`).send({ pacienteId: 1, profissionalId: 1, servicoId: 3, dia: QUINTA, hora: '09:30' })
    expect(resposta.status).toBe(200)
    expect(resposta.body).toMatchObject({ inicio: '2026-12-17 09:30', fim: '2026-12-17 10:30' })
  })

  it('remarcar um confirmado volta para agendado; só mudar observação mantém', async () => {
    const { body } = await marcar({ hora: '09:00' })
    db.prepare("UPDATE agendamentos SET status = 'confirmado' WHERE id = ?").run(body.id)
    const base = { pacienteId: 1, profissionalId: 1, servicoId: 1, dia: QUINTA }
    const soObservacao = await api.put(`/api/agendamentos/${body.id}`).send({ ...base, hora: '09:00', observacoes: 'Traz exame' })
    expect(soObservacao.body).toMatchObject({ status: 'confirmado', observacoes: 'Traz exame' })
    const remarcado = await api.put(`/api/agendamentos/${body.id}`).send({ ...base, hora: '11:00' })
    expect(remarcado.body.status).toBe('agendado')
  })

  it('não troca o paciente nem altera atendimento cancelado', async () => {
    const { body } = await marcar({ hora: '09:00' })
    const outroPaciente = await api.put(`/api/agendamentos/${body.id}`).send({ pacienteId: 2, profissionalId: 1, servicoId: 1, dia: QUINTA, hora: '09:00' })
    expect(outroPaciente.status).toBe(422)
    await api.post(`/api/agendamentos/${body.id}/cancelar`).send({})
    const cancelado = await api.put(`/api/agendamentos/${body.id}`).send({ pacienteId: 1, profissionalId: 1, servicoId: 1, dia: QUINTA, hora: '10:00' })
    expect(cancelado.status).toBe(422)
  })

  it('remarcar também respeita conflito com outros atendimentos', async () => {
    await marcar({ pacienteId: 2, hora: '11:00' })
    const { body } = await marcar({ hora: '09:00' })
    const resposta = await api.put(`/api/agendamentos/${body.id}`).send({ pacienteId: 1, profissionalId: 1, servicoId: 1, dia: QUINTA, hora: '11:15' })
    expect(resposta.status).toBe(409)
  })

  it('cancela uma vez só e responde 404 para atendimento inexistente', async () => {
    const { body } = await marcar({ hora: '09:00' })
    const cancelado = await api.post(`/api/agendamentos/${body.id}/cancelar`).send({})
    expect(cancelado.body.status).toBe('cancelado')
    expect((await api.post(`/api/agendamentos/${body.id}/cancelar`).send({})).status).toBe(422)
    expect((await api.post('/api/agendamentos/99999/cancelar').send({})).status).toBe(404)
    expect((await api.get('/api/agendamentos/99999')).status).toBe(404)
  })
})

describe('casos apontados na revisão', () => {
  const base = { pacienteId: 1, profissionalId: 1, servicoId: 1, dia: QUINTA, hora: '09:00' }

  it('remarcação pode manter serviço e profissional que foram desativados depois', async () => {
    const { body } = await marcar({})
    db.prepare('UPDATE servicos SET ativo = 0 WHERE id = 1').run()
    db.prepare('UPDATE profissionais SET ativo = 0 WHERE id = 1').run()
    expect((await api.put(`/api/agendamentos/${body.id}`).send({ ...base, hora: '10:00' })).status).toBe(200)
    expect((await horarios({ ignorar: body.id })).status).toBe(200) // horários para remarcar o próprio
    expect((await horarios({})).status).toBe(422) // para marcar outro, não
  })

  it('horários: profissional ou serviço inexistente responde 404', async () => {
    expect((await horarios({ profissional: 999 })).status).toBe(404)
    expect((await horarios({ servico: 999 })).status).toBe(404)
  })

  it('ids inválidos na query string são recusados, não ignorados', async () => {
    expect((await api.get('/api/agendamentos?de=2026-12-17&ate=2026-12-17&profissional=abc')).status).toBe(400)
    expect((await api.get('/api/agendamentos?de=2026-12-17&ate=2026-12-17&profissional=0')).status).toBe(400)
    expect((await horarios({ paciente: 'abc' })).status).toBe(400)
    expect((await horarios({ ignorar: '-1' })).status).toBe(400)
  })

  it('PUT e cancelar de atendimento inexistente respondem 404', async () => {
    expect((await api.put('/api/agendamentos/99999').send(base)).status).toBe(404)
    expect((await api.put('/api/agendamentos/abc').send(base)).status).toBe(404)
  })

  it('atendimento que já passou aceita corrigir a observação, mas não mudar de profissional', async () => {
    db.prepare(`INSERT INTO agendamentos (paciente_id, profissional_id, servico_id, inicio, fim, status, criado_em)
      VALUES (1, 1, 1, '2026-12-16 08:00', '2026-12-16 08:30', 'confirmado', '2026-12-10 10:00')`).run()
    const id = db.prepare('SELECT max(id) AS id FROM agendamentos').get().id
    const passado = { ...base, dia: '2026-12-16', hora: '08:00' }
    const observacao = await api.put(`/api/agendamentos/${id}`).send({ ...passado, observacoes: 'Chegou atrasado' })
    expect(observacao.status).toBe(200)
    expect(observacao.body.status).toBe('confirmado')
    expect((await api.put(`/api/agendamentos/${id}`).send({ ...passado, profissionalId: 2 })).status).toBe(422)
  })

  it('marca até um ano à frente', async () => {
    expect((await marcar({ dia: '2027-12-16' })).status).toBe(201) // quinta, exatamente 365 dias
    const longe = await marcar({ dia: '2027-12-17' })
    expect(longe.status).toBe(422)
    expect(longe.body.erro).toMatch(/um ano/)
  })
})
