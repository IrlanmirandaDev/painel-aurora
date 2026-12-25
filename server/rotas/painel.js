// Painel inicial: o dia da recepção e alguns números da clínica.
import { HORARIO, STATUS } from '../../shared/config.js'
import { diaDaSemana, paraMinutos, segundaDaSemana, somarDias } from '../datas.js'
import { SELECT_AGENDAMENTO } from './agenda.js'

const DIAS_FALTAS = 30

const minutosDe = (momento) => paraMinutos(momento.slice(11, 16))

// Próximo dia em que a clínica abre (sábado → segunda).
function proximoDiaAberto(dia) {
  let proximo = somarDias(dia, 1)
  while (!HORARIO[diaDaSemana(proximo)]) proximo = somarDias(proximo, 1)
  return proximo
}

export function rotasPainel(app, { db, exigirLogin, relogio }) {
  const doDia = db.prepare(`${SELECT_AGENDAMENTO} WHERE a.inicio >= ? AND a.inicio < ? ORDER BY a.inicio, pr.nome`)

  app.get('/api/painel', exigirLogin, (req, res) => {
    const agora = relogio()
    const hoje = agora.slice(0, 10)
    const proximoDia = proximoDiaAberto(hoje)

    const atendimentosHoje = doDia.all(`${hoje} 00:00`, `${hoje} 24:00`)
    const contagemHoje = Object.fromEntries(STATUS.map((s) => [s, 0]))
    for (const a of atendimentosHoje) contagemHoje[a.status]++

    const doProximoDia = doDia.all(`${proximoDia} 00:00`, `${proximoDia} 24:00`)
    const confirmarProximoDia = doProximoDia.filter((a) => a.status === 'agendado')

    const proximo = db.prepare(`
      ${SELECT_AGENDAMENTO}
      WHERE a.inicio >= ? AND a.status IN ('agendado', 'confirmado')
      ORDER BY a.inicio LIMIT 1
    `).get(agora) ?? null

    // Faltas: entre os atendimentos encerrados (presença ou falta) dos últimos 30 dias.
    const faltas = db.prepare(`
      SELECT COUNT(*) AS encerrados, COALESCE(SUM(status = 'faltou'), 0) AS faltas
      FROM agendamentos WHERE status IN ('concluido', 'faltou') AND inicio >= ? AND inicio < ?
    `).get(`${somarDias(hoje, -(DIAS_FALTAS - 1))} 00:00`, agora) // 30 dias contando hoje

    // Valor dos atendimentos concluídos no mês (preço atual do serviço).
    const mes = hoje.slice(0, 7)
    const concluidosMes = db.prepare(`
      SELECT COUNT(*) AS quantidade, COALESCE(SUM(s.preco_centavos), 0) AS valorCentavos
      FROM agendamentos a JOIN servicos s ON s.id = a.servico_id
      WHERE a.status = 'concluido' AND a.inicio >= ? AND a.inicio < ?
    `).get(`${mes}-01 00:00`, `${mes}-32`)

    // Ocupação da semana (segunda a sábado): minutos marcados sobre minutos de funcionamento.
    const segunda = segundaDaSemana(hoje)
    const sabado = somarDias(segunda, 5)
    let minutosAbertos = 0
    for (let i = 0; i < 6; i++) {
      const horario = HORARIO[diaDaSemana(somarDias(segunda, i))]
      if (horario) minutosAbertos += paraMinutos(horario[1]) - paraMinutos(horario[0])
    }
    const marcados = db.prepare(`
      SELECT profissional_id AS id, inicio, fim FROM agendamentos
      WHERE status <> 'cancelado' AND inicio >= ? AND inicio < ?
    `).all(`${segunda} 00:00`, `${sabado} 24:00`)
    // Ativos, mais quem foi desativado mas ainda tem atendimento na semana (mesma regra da Agenda).
    const ocupacao = db.prepare('SELECT id, nome, cor, ativo FROM profissionais ORDER BY sem_acento(nome)').all()
      .map((p) => {
        const minutos = marcados.filter((m) => m.id === p.id).reduce((total, m) => total + minutosDe(m.fim) - minutosDe(m.inicio), 0)
        return { id: p.id, nome: p.nome, cor: p.cor, ativo: Boolean(p.ativo), minutos, percentual: minutosAbertos ? Math.round((minutos / minutosAbertos) * 100) : 0 }
      })
      .filter((p) => p.ativo || p.minutos > 0)

    res.json({
      agora,
      hoje,
      proximoDia,
      pacientes: db.prepare('SELECT COUNT(*) AS total FROM pacientes').get().total,
      contagemHoje,
      atendimentosHoje,
      confirmarProximoDia,
      totalProximoDia: doProximoDia.filter((a) => a.status !== 'cancelado').length,
      proximo,
      faltas: { ...faltas, dias: DIAS_FALTAS, percentual: faltas.encerrados ? Math.round((faltas.faltas / faltas.encerrados) * 100) : null },
      concluidosMes,
      ocupacao: { de: segunda, ate: sabado, minutosAbertos, profissionais: ocupacao },
    })
  })
}
