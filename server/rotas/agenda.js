// Agenda: listar, ver horários livres, marcar, remarcar, cancelar e mudar status.
// Toda regra é conferida aqui, mesmo que a tela já só ofereça horários livres.
import { esquemaAgendamento, esquemaStatus } from '../../shared/esquemas.js'
import { motivoRecusa, statusPermitidos } from '../../shared/status.js'
import { HORARIO } from '../../shared/config.js'
import { diaDaSemana, diaValido, diasEntre, paraHora, paraMinutos, somarDias } from '../datas.js'
import { lerId, transacao } from '../db.js'
import { validarCorpo, naoEncontrado } from './validar.js'

const PASSO_MIN = 15 // intervalo entre os horários oferecidos na tela
const MAX_DIAS = 42
const DIAS_A_FRENTE = 365 // até quando dá para marcar

export const SELECT_AGENDAMENTO = `
  SELECT a.id, a.inicio, a.fim, a.status, a.observacoes,
         a.paciente_id AS pacienteId, p.nome AS paciente, p.telefone,
         a.servico_id AS servicoId, s.nome AS servico, s.preco_centavos AS precoCentavos,
         a.profissional_id AS profissionalId, pr.nome AS profissional, pr.cor
  FROM agendamentos a
  JOIN pacientes p ON p.id = a.paciente_id
  JOIN servicos s ON s.id = a.servico_id
  JOIN profissionais pr ON pr.id = a.profissional_id
`

// Erro de regra de negócio: vira resposta com o status indicado.
class ErroRegra extends Error {
  constructor(status, mensagem, campo) {
    super(mensagem)
    this.status = status
    this.campo = campo
  }
}

const horaDe = (momento) => momento.slice(11, 16)

// Id opcional na query string: ausente = null; presente e inválido = undefined (vira 400).
const idOpcional = (valor) => (valor === undefined || valor === '' ? null : lerId(valor) ?? undefined)

export function rotasAgenda(app, { db, exigirLogin, relogio }) {
  // Atendimento que se sobrepõe ao intervalo [inicio, fim), sem contar os cancelados.
  // Dois intervalos se sobrepõem quando um começa antes de o outro terminar.
  const conflitoProfissional = db.prepare(`
    SELECT a.inicio, a.fim, p.nome AS paciente, pr.nome AS profissional
    FROM agendamentos a JOIN pacientes p ON p.id = a.paciente_id JOIN profissionais pr ON pr.id = a.profissional_id
    WHERE a.profissional_id = ? AND a.status <> 'cancelado' AND a.inicio < ? AND a.fim > ? AND a.id <> ?
    ORDER BY a.inicio LIMIT 1
  `)
  const conflitoPaciente = db.prepare(`
    SELECT a.inicio, a.fim, pr.nome AS profissional
    FROM agendamentos a JOIN profissionais pr ON pr.id = a.profissional_id
    WHERE a.paciente_id = ? AND a.status <> 'cancelado' AND a.inicio < ? AND a.fim > ? AND a.id <> ?
    ORDER BY a.inicio LIMIT 1
  `)

  // Histórico: quem fez o quê e quando.
  const inserirHistorico = db.prepare('INSERT INTO historico (agendamento_id, usuario_id, acao, criado_em) VALUES (?, ?, ?, ?)')
  const registrar = (agendamentoId, req, acao) => inserirHistorico.run(agendamentoId, req.usuario.id, acao, relogio())

  // Confere todas as regras e devolve { inicio, fim } ou lança ErroRegra.
  // atual: o agendamento que está sendo remarcado (null ao marcar um novo).
  function conferirRegras(dados, atual = null) {
    const paciente = db.prepare('SELECT id FROM pacientes WHERE id = ?').get(dados.pacienteId)
    if (!paciente) throw new ErroRegra(422, 'Paciente não encontrado.', 'pacienteId')

    const servico = db.prepare('SELECT nome, duracao_min AS duracao, ativo FROM servicos WHERE id = ?').get(dados.servicoId)
    if (!servico) throw new ErroRegra(422, 'Serviço não encontrado.', 'servicoId')
    // Inativo só é aceito se já era o serviço deste atendimento (remarcação sem trocar o serviço).
    if (!servico.ativo && atual?.servico_id !== dados.servicoId) throw new ErroRegra(422, `O serviço "${servico.nome}" está inativo.`, 'servicoId')

    const profissional = db.prepare('SELECT nome, ativo FROM profissionais WHERE id = ?').get(dados.profissionalId)
    if (!profissional) throw new ErroRegra(422, 'Profissional não encontrado.', 'profissionalId')
    if (!profissional.ativo && atual?.profissional_id !== dados.profissionalId) {
      throw new ErroRegra(422, `${profissional.nome} está inativo(a) na equipe.`, 'profissionalId')
    }

    const horario = HORARIO[diaDaSemana(dados.dia)]
    if (!horario) throw new ErroRegra(422, 'A clínica não abre neste dia.', 'dia')
    const [abre, fecha] = horario.map(paraMinutos)
    const comeco = paraMinutos(dados.hora)
    const termino = comeco + servico.duracao
    if (comeco < abre || termino > fecha) {
      throw new ErroRegra(422, `Neste dia a clínica atende das ${horario[0]} às ${horario[1]}, e o serviço dura ${servico.duracao} min.`, 'hora')
    }

    const inicio = `${dados.dia} ${dados.hora}`
    const fim = `${dados.dia} ${paraHora(termino)}`
    // Manter horário e profissional de um atendimento que já passou é permitido (ex.: corrigir a observação).
    const mesmoHorario = atual && inicio === atual.inicio && dados.profissionalId === atual.profissional_id
    if (inicio <= relogio() && !mesmoHorario) throw new ErroRegra(422, 'Escolha um horário que ainda não passou.', 'hora')
    if (dados.dia > somarDias(relogio().slice(0, 10), DIAS_A_FRENTE)) throw new ErroRegra(422, 'Dá para marcar até um ano à frente.', 'dia')

    const ignorar = atual?.id ?? 0
    const outro = conflitoProfissional.get(dados.profissionalId, fim, inicio, ignorar)
    if (outro) {
      throw new ErroRegra(409, `${outro.profissional} já tem atendimento das ${horaDe(outro.inicio)} às ${horaDe(outro.fim)} (${outro.paciente}).`, 'hora')
    }
    const doPaciente = conflitoPaciente.get(dados.pacienteId, fim, inicio, ignorar)
    if (doPaciente) {
      throw new ErroRegra(409, `Este paciente já tem atendimento das ${horaDe(doPaciente.inicio)} às ${horaDe(doPaciente.fim)} com ${doPaciente.profissional}.`, 'hora')
    }
    return { inicio, fim }
  }

  function responderErroRegra(res, erro) {
    if (!(erro instanceof ErroRegra)) throw erro
    return res.status(erro.status).json({ erro: erro.message, campo: erro.campo })
  }

  const buscar = (id) => db.prepare(`${SELECT_AGENDAMENTO} WHERE a.id = ?`).get(id)

  // Lista de um período (até 42 dias), opcionalmente de um profissional.
  app.get('/api/agendamentos', exigirLogin, (req, res) => {
    const { de, ate } = req.query
    if (!diaValido(de) || !diaValido(ate) || ate < de) return res.status(400).json({ erro: 'Informe o período (de e até).' })
    if (diasEntre(de, ate) > MAX_DIAS) return res.status(400).json({ erro: `O período pode ter no máximo ${MAX_DIAS} dias.` })

    const profissional = idOpcional(req.query.profissional)
    if (profissional === undefined) return res.status(400).json({ erro: 'Profissional inválido.' })
    const itens = db.prepare(`
      ${SELECT_AGENDAMENTO}
      WHERE a.inicio >= ? AND a.inicio < ? ${profissional ? 'AND a.profissional_id = ?' : ''}
      ORDER BY a.inicio, pr.nome
    `).all(`${de} 00:00`, `${ate} 24:00`, ...(profissional ? [profissional] : []))

    res.json({ agora: relogio(), itens })
  })

  // Horários de início livres para um profissional, serviço e dia (de 15 em 15 minutos).
  // Com paciente, também tira os horários em que ele já está ocupado.
  app.get('/api/agendamentos/horarios', exigirLogin, (req, res) => {
    const profissionalId = lerId(req.query.profissional)
    const servicoId = lerId(req.query.servico)
    const pacienteId = idOpcional(req.query.paciente)
    const ignorar = idOpcional(req.query.ignorar)
    const { dia } = req.query
    if (!profissionalId || !servicoId || !diaValido(dia) || pacienteId === undefined || ignorar === undefined) {
      return res.status(400).json({ erro: 'Informe profissional, serviço e dia.' })
    }

    const servico = db.prepare('SELECT duracao_min AS duracao, ativo FROM servicos WHERE id = ?').get(servicoId)
    if (!servico) return naoEncontrado(res, 'Serviço')
    const profissional = db.prepare('SELECT ativo FROM profissionais WHERE id = ?').get(profissionalId)
    if (!profissional) return naoEncontrado(res, 'Profissional')
    // Inativo só vale na remarcação do atendimento que já era dele (mesma regra de conferirRegras).
    const remarcado = ignorar ? db.prepare('SELECT servico_id, profissional_id FROM agendamentos WHERE id = ?').get(ignorar) : null
    if ((!servico.ativo && remarcado?.servico_id !== servicoId) || (!profissional.ativo && remarcado?.profissional_id !== profissionalId)) {
      return res.status(422).json({ erro: 'Serviço ou profissional inativo.' })
    }

    const horario = HORARIO[diaDaSemana(dia)]
    if (!horario) return res.json({ horarios: [], fechado: true })

    const ocupados = (coluna, id) => db.prepare(`
      SELECT inicio, fim FROM agendamentos
      WHERE ${coluna} = ? AND status <> 'cancelado' AND inicio < ? AND fim > ? AND id <> ?
    `).all(id, `${dia} 24:00`, `${dia} 00:00`, ignorar ?? 0)
      .map((a) => [paraMinutos(horaDe(a.inicio)), paraMinutos(horaDe(a.fim))])

    const intervalos = [...ocupados('profissional_id', profissionalId), ...(pacienteId ? ocupados('paciente_id', pacienteId) : [])]
    const agora = relogio()
    const [abre, fecha] = horario.map(paraMinutos)
    const horarios = []
    for (let m = abre; m + servico.duracao <= fecha; m += PASSO_MIN) {
      if (`${dia} ${paraHora(m)}` <= agora) continue
      if (intervalos.every(([i, f]) => m + servico.duracao <= i || m >= f)) horarios.push(paraHora(m))
    }
    res.json({ horarios, fechado: false })
  })

  app.get('/api/agendamentos/:id', exigirLogin, (req, res) => {
    const id = lerId(req.params.id)
    const agendamento = id && buscar(id)
    if (!agendamento) return naoEncontrado(res, 'Atendimento')
    const historico = db.prepare(`
      SELECT h.acao, h.criado_em AS criadoEm, u.nome AS usuario
      FROM historico h LEFT JOIN usuarios u ON u.id = h.usuario_id
      WHERE h.agendamento_id = ? ORDER BY h.id
    `).all(id)
    res.json({ ...agendamento, historico })
  })

  // Conferência e gravação na mesma transação: nada muda entre checar o conflito e gravar.
  app.post('/api/agendamentos', exigirLogin, (req, res) => {
    const dados = validarCorpo(esquemaAgendamento, req, res)
    if (!dados) return
    try {
      const id = transacao(db, () => {
        const { inicio, fim } = conferirRegras(dados)
        const novo = db.prepare(`
          INSERT INTO agendamentos (paciente_id, profissional_id, servico_id, inicio, fim, status, observacoes, criado_em)
          VALUES (?, ?, ?, ?, ?, 'agendado', ?, ?)
        `).run(dados.pacienteId, dados.profissionalId, dados.servicoId, inicio, fim, dados.observacoes ?? null, relogio()).lastInsertRowid
        registrar(novo, req, 'marcado')
        return novo
      })
      res.status(201).json(buscar(id))
    } catch (erro) {
      responderErroRegra(res, erro)
    }
  })

  // Remarcar ou trocar serviço/profissional. O paciente não muda.
  app.put('/api/agendamentos/:id', exigirLogin, (req, res) => {
    const id = lerId(req.params.id)
    if (!id || !buscar(id)) return naoEncontrado(res, 'Atendimento')
    const dados = validarCorpo(esquemaAgendamento, req, res)
    if (!dados) return
    try {
      // Leitura, conferência e gravação na mesma transação.
      transacao(db, () => {
        const atual = db.prepare('SELECT * FROM agendamentos WHERE id = ?').get(id)
        if (!['agendado', 'confirmado'].includes(atual.status)) {
          throw new ErroRegra(422, 'Só atendimentos agendados ou confirmados podem ser alterados.')
        }
        if (dados.pacienteId !== atual.paciente_id) {
          throw new ErroRegra(422, 'Para trocar o paciente, cancele este atendimento e marque outro.', 'pacienteId')
        }
        const { inicio, fim } = conferirRegras(dados, atual)
        // Mudou dia, hora ou profissional: a confirmação anterior não vale mais.
        const mudouHorario = inicio !== atual.inicio || dados.profissionalId !== atual.profissional_id
        // Salvou sem mudar nada: não grava nem registra no histórico.
        if (!mudouHorario && dados.servicoId === atual.servico_id && (dados.observacoes ?? null) === atual.observacoes) return
        const status = mudouHorario ? 'agendado' : atual.status
        db.prepare(`
          UPDATE agendamentos SET profissional_id = ?, servico_id = ?, inicio = ?, fim = ?, status = ?, observacoes = ? WHERE id = ?
        `).run(dados.profissionalId, dados.servicoId, inicio, fim, status, dados.observacoes ?? null, id)
        registrar(id, req, mudouHorario ? 'remarcado' : 'alterado')
      })
      res.json(buscar(id))
    } catch (erro) {
      responderErroRegra(res, erro)
    }
  })

  app.post('/api/agendamentos/:id/cancelar', exigirLogin, (req, res) => {
    const id = lerId(req.params.id)
    if (!id || !buscar(id)) return naoEncontrado(res, 'Atendimento')
    // A condição de status vai no próprio UPDATE: dois cancelamentos ao mesmo tempo não passam os dois.
    const cancelou = transacao(db, () => {
      const { changes } = db.prepare("UPDATE agendamentos SET status = 'cancelado' WHERE id = ? AND status IN ('agendado', 'confirmado')").run(id)
      if (changes) registrar(id, req, 'cancelado')
      return changes > 0
    })
    if (!cancelou) return res.status(422).json({ erro: 'Este atendimento já foi encerrado ou cancelado.' })
    res.json(buscar(id))
  })

  // Confirmar, registrar presença ou falta (e corrigir presença/falta trocada).
  app.post('/api/agendamentos/:id/status', exigirLogin, (req, res) => {
    const id = lerId(req.params.id)
    if (!id || !buscar(id)) return naoEncontrado(res, 'Atendimento')
    const dados = validarCorpo(esquemaStatus, req, res)
    if (!dados) return
    try {
      transacao(db, () => {
        const atual = db.prepare('SELECT status, inicio FROM agendamentos WHERE id = ?').get(id)
        const agora = relogio()
        // A tela estava desatualizada (outro computador mudou o status ou remarcou): não grava por cima.
        if (atual.status !== dados.de || atual.inicio !== dados.inicio) {
          throw new ErroRegra(409, 'Este atendimento foi alterado em outro computador. Confira os dados atualizados e tente de novo.')
        }
        if (!statusPermitidos(atual.status, atual.inicio, agora).includes(dados.status)) {
          throw new ErroRegra(422, motivoRecusa(atual.status, dados.status, atual.inicio, agora))
        }
        db.prepare('UPDATE agendamentos SET status = ? WHERE id = ?').run(dados.status, id)
        registrar(id, req, dados.status)
      })
      res.json(buscar(id))
    } catch (erro) {
      responderErroRegra(res, erro)
    }
  })
}
