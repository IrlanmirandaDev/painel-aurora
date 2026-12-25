import { esquemaPaciente } from '../../shared/esquemas.js'
import { lerId, semAcento } from '../db.js'
import { agoraLocal } from '../datas.js'
import { validarCorpo, naoEncontrado } from './validar.js'

const POR_PAGINA = 20
// % e _ são curingas no LIKE: escapa para buscar o caractere em si.
const escaparLike = (texto) => texto.replace(/[\\%_]/g, '\\$&')
const CAMPOS = 'id, nome, telefone, email, observacoes, criado_em AS criadoEm'

export function rotasPacientes(app, { db, exigirLogin }) {
  // Lista com busca por nome (sem acento) ou telefone, em páginas.
  app.get('/api/pacientes', exigirLogin, (req, res) => {
    const busca = String(req.query.busca ?? '').trim().slice(0, 100)
    const pagina = Math.min(100_000, Math.max(1, Number.parseInt(req.query.pagina, 10) || 1))
    const digitos = busca.replace(/\D/g, '')

    let filtro = ''
    const parametros = []
    if (busca) {
      filtro = "WHERE sem_acento(nome) LIKE ? ESCAPE '\\'"
      parametros.push(`%${escaparLike(semAcento(busca))}%`)
      // Busca pelo telefone só quando o texto tem números suficientes.
      if (digitos.length >= 3) {
        filtro += " OR REPLACE(REPLACE(REPLACE(REPLACE(telefone, '(', ''), ')', ''), ' ', ''), '-', '') LIKE ?"
        parametros.push(`%${digitos}%`)
      }
    }

    const total = db.prepare(`SELECT COUNT(*) AS total FROM pacientes ${filtro}`).get(...parametros).total
    const itens = db.prepare(`
      SELECT ${CAMPOS} FROM pacientes ${filtro}
      ORDER BY sem_acento(nome), id LIMIT ? OFFSET ?
    `).all(...parametros, POR_PAGINA, (pagina - 1) * POR_PAGINA)

    res.json({ itens, total, pagina, porPagina: POR_PAGINA })
  })

  // Um paciente, com os atendimentos mais recentes e os próximos.
  app.get('/api/pacientes/:id', exigirLogin, (req, res) => {
    const id = lerId(req.params.id)
    const paciente = id && db.prepare(`SELECT ${CAMPOS} FROM pacientes WHERE id = ?`).get(id)
    if (!paciente) return naoEncontrado(res, 'Paciente')

    const atendimentos = db.prepare(`
      SELECT a.id, a.inicio, a.status, s.nome AS servico, pr.nome AS profissional
      FROM agendamentos a
      JOIN servicos s ON s.id = a.servico_id
      JOIN profissionais pr ON pr.id = a.profissional_id
      WHERE a.paciente_id = ?
      ORDER BY a.inicio DESC LIMIT 15
    `).all(id)

    res.json({ ...paciente, atendimentos })
  })

  app.post('/api/pacientes', exigirLogin, (req, res) => {
    const dados = validarCorpo(esquemaPaciente, req, res)
    if (!dados) return
    const { lastInsertRowid } = db.prepare(`
      INSERT INTO pacientes (nome, telefone, email, observacoes, criado_em) VALUES (?, ?, ?, ?, ?)
    `).run(dados.nome, dados.telefone, dados.email ?? null, dados.observacoes ?? null, agoraLocal())
    res.status(201).json(db.prepare(`SELECT ${CAMPOS} FROM pacientes WHERE id = ?`).get(lastInsertRowid))
  })

  app.put('/api/pacientes/:id', exigirLogin, (req, res) => {
    const id = lerId(req.params.id)
    if (!id) return naoEncontrado(res, 'Paciente')
    const dados = validarCorpo(esquemaPaciente, req, res)
    if (!dados) return
    const { changes } = db.prepare(`
      UPDATE pacientes SET nome = ?, telefone = ?, email = ?, observacoes = ? WHERE id = ?
    `).run(dados.nome, dados.telefone, dados.email ?? null, dados.observacoes ?? null, id)
    if (!changes) return naoEncontrado(res, 'Paciente')
    res.json(db.prepare(`SELECT ${CAMPOS} FROM pacientes WHERE id = ?`).get(id))
  })

  // Só exclui quem não tem atendimentos: o histórico da clínica não pode sumir.
  app.delete('/api/pacientes/:id', exigirLogin, (req, res) => {
    const id = lerId(req.params.id)
    if (!id || !db.prepare('SELECT 1 FROM pacientes WHERE id = ?').get(id)) return naoEncontrado(res, 'Paciente')
    const { total } = db.prepare('SELECT COUNT(*) AS total FROM agendamentos WHERE paciente_id = ?').get(id)
    if (total > 0) {
      return res.status(409).json({
        erro: `Este paciente tem ${total} atendimento${total > 1 ? 's' : ''} registrado${total > 1 ? 's' : ''} e não pode ser excluído.`,
      })
    }
    db.prepare('DELETE FROM pacientes WHERE id = ?').run(id)
    res.status(204).end()
  })
}
