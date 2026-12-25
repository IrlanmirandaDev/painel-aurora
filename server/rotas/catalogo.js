// Serviços e profissionais: só o administrador altera. Não há exclusão: quem já tem
// atendimentos registrados é desativado e deixa de aparecer para novos agendamentos.
import { esquemaServico, esquemaProfissional } from '../../shared/esquemas.js'
import { lerId } from '../db.js'
import { validarCorpo, naoEncontrado } from './validar.js'

const CAMPOS_SERVICO = 'id, nome, duracao_min AS duracaoMin, preco_centavos AS precoCentavos, ativo'
const CAMPOS_PROFISSIONAL = 'id, nome, area, cor, ativo'

// SQLite guarda booleanos como 0/1; a API devolve true/false.
const comAtivo = (linha) => linha && { ...linha, ativo: Boolean(linha.ativo) }

// A agenda precisa de pelo menos um serviço e um profissional ativos para marcar atendimentos.
function ultimoAtivo(db, tabela, id) {
  const { ativos } = db.prepare(`SELECT COUNT(*) AS ativos FROM ${tabela} WHERE ativo = 1 AND id <> ?`).get(id)
  const { ativo } = db.prepare(`SELECT ativo FROM ${tabela} WHERE id = ?`).get(id) ?? {}
  return ativo === 1 && ativos === 0
}

export function rotasCatalogo(app, { db, exigirLogin, exigirAdmin }) {
  // Serviços

  app.get('/api/servicos', exigirLogin, (_req, res) => {
    const itens = db.prepare(`SELECT ${CAMPOS_SERVICO} FROM servicos ORDER BY ativo DESC, sem_acento(nome)`).all()
    res.json({ itens: itens.map(comAtivo) })
  })

  app.post('/api/servicos', exigirLogin, exigirAdmin, (req, res) => {
    const d = validarCorpo(esquemaServico, req, res)
    if (!d) return
    const { lastInsertRowid } = db.prepare('INSERT INTO servicos (nome, duracao_min, preco_centavos, ativo) VALUES (?, ?, ?, ?)')
      .run(d.nome, d.duracaoMin, d.precoCentavos, d.ativo ? 1 : 0)
    res.status(201).json(comAtivo(db.prepare(`SELECT ${CAMPOS_SERVICO} FROM servicos WHERE id = ?`).get(lastInsertRowid)))
  })

  app.put('/api/servicos/:id', exigirLogin, exigirAdmin, (req, res) => {
    const id = lerId(req.params.id)
    if (!id) return naoEncontrado(res, 'Serviço')
    const d = validarCorpo(esquemaServico, req, res)
    if (!d) return
    if (!d.ativo && ultimoAtivo(db, 'servicos', id)) {
      return res.status(422).json({ erro: 'Este é o único serviço ativo. Ative outro antes de desativar este.' })
    }
    const { changes } = db.prepare('UPDATE servicos SET nome = ?, duracao_min = ?, preco_centavos = ?, ativo = ? WHERE id = ?')
      .run(d.nome, d.duracaoMin, d.precoCentavos, d.ativo ? 1 : 0, id)
    if (!changes) return naoEncontrado(res, 'Serviço')
    res.json(comAtivo(db.prepare(`SELECT ${CAMPOS_SERVICO} FROM servicos WHERE id = ?`).get(id)))
  })

  // Profissionais

  app.get('/api/profissionais', exigirLogin, (_req, res) => {
    const itens = db.prepare(`SELECT ${CAMPOS_PROFISSIONAL} FROM profissionais ORDER BY ativo DESC, sem_acento(nome)`).all()
    res.json({ itens: itens.map(comAtivo) })
  })

  app.post('/api/profissionais', exigirLogin, exigirAdmin, (req, res) => {
    const d = validarCorpo(esquemaProfissional, req, res)
    if (!d) return
    const { lastInsertRowid } = db.prepare('INSERT INTO profissionais (nome, area, cor, ativo) VALUES (?, ?, ?, ?)')
      .run(d.nome, d.area, d.cor, d.ativo ? 1 : 0)
    res.status(201).json(comAtivo(db.prepare(`SELECT ${CAMPOS_PROFISSIONAL} FROM profissionais WHERE id = ?`).get(lastInsertRowid)))
  })

  app.put('/api/profissionais/:id', exigirLogin, exigirAdmin, (req, res) => {
    const id = lerId(req.params.id)
    if (!id) return naoEncontrado(res, 'Profissional')
    const d = validarCorpo(esquemaProfissional, req, res)
    if (!d) return
    if (!d.ativo && ultimoAtivo(db, 'profissionais', id)) {
      return res.status(422).json({ erro: 'Este é o único profissional ativo. Ative outro antes de desativar este.' })
    }
    const { changes } = db.prepare('UPDATE profissionais SET nome = ?, area = ?, cor = ?, ativo = ? WHERE id = ?')
      .run(d.nome, d.area, d.cor, d.ativo ? 1 : 0, id)
    if (!changes) return naoEncontrado(res, 'Profissional')
    res.json(comAtivo(db.prepare(`SELECT ${CAMPOS_PROFISSIONAL} FROM profissionais WHERE id = ?`).get(id)))
  })
}
