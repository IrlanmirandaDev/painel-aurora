// Dados fictícios de demonstração. Nenhuma pessoa, telefone ou e-mail é real:
// os telefones usam DDD 00, que não existe, e os e-mails usam o domínio reservado .example.
import { gerarHash } from './auth.js'
import { transacao } from './db.js'
import { HORARIO, ACESSOS_DEMO } from '../shared/config.js'
import { agoraLocal, somarDias, diaDaSemana, segundaDaSemana, paraMinutos, paraHora } from './datas.js'

const [ADMIN] = ACESSOS_DEMO
export const USUARIO_DEMO = { email: ADMIN.email, senha: ADMIN.senha } // conta de administração, usada nos testes

const PROFISSIONAIS = [
  ['Marina Costa', 'Clínica geral', 'verde'],
  ['Rafael Lima', 'Estética do sorriso', 'lima'],
  ['Luiza Martins', 'Prevenção e cuidado', 'areia'],
]

const SERVICOS = [
  ['Avaliação inicial', 30, 12000],
  ['Limpeza e prevenção', 45, 18000],
  ['Restauração', 60, 25000],
  ['Clareamento (sessão)', 60, 45000],
  ['Manutenção de aparelho', 30, 15000],
  ['Urgência', 30, 20000],
]

const PACIENTES = [
  'Ana Beatriz Rocha', 'Bruno Carvalho', 'Camila Duarte', 'Diego Fernandes', 'Elisa Moura',
  'Felipe Andrade', 'Gabriela Nunes', 'Henrique Prado', 'Isabela Ribeiro', 'João Pedro Alves',
  'Larissa Teixeira', 'Mateus Barros', 'Natália Pires', 'Otávio Mendes', 'Paula Siqueira',
  'Renato Farias', 'Sofia Cardoso', 'Thiago Lopes',
]

// Gerador de números aleatórios com semente: os mesmos dados a cada restauração.
function aleatorio(semente) {
  return () => {
    semente |= 0
    semente = (semente + 0x6d2b79f5) | 0
    let t = Math.imul(semente ^ (semente >>> 15), 1 | semente)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const emailDe = (nome) =>
  nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(' ').slice(0, 2).join('.') + '@email.example'

function statusPara(inicio, agora, sorte) {
  if (inicio < agora) return sorte < 0.1 ? 'faltou' : sorte < 0.15 ? 'cancelado' : 'concluido'
  if (inicio.slice(0, 10) === agora.slice(0, 10)) return sorte < 0.65 ? 'confirmado' : 'agendado'
  return sorte < 0.05 ? 'cancelado' : sorte < 0.35 ? 'confirmado' : 'agendado'
}

export async function popular(db, { agora = agoraLocal() } = {}) {
  const senhas = await Promise.all(ACESSOS_DEMO.map((conta) => gerarHash(conta.senha)))
  const sorte = aleatorio(2026)

  transacao(db, () => {
    for (const tabela of ['sessoes', 'historico', 'agendamentos', 'pacientes', 'servicos', 'profissionais', 'usuarios']) {
      db.exec(`DELETE FROM ${tabela}`)
    }

    const inserirUsuario = db.prepare('INSERT INTO usuarios (nome, email, senha_hash, papel) VALUES (?, ?, ?, ?)')
    ACESSOS_DEMO.forEach((conta, i) => inserirUsuario.run(conta.nome, conta.email, senhas[i], conta.papel))

    const inserirProfissional = db.prepare('INSERT INTO profissionais (nome, area, cor) VALUES (?, ?, ?)')
    const profissionais = PROFISSIONAIS.map((p) => Number(inserirProfissional.run(...p).lastInsertRowid))

    const inserirServico = db.prepare('INSERT INTO servicos (nome, duracao_min, preco_centavos) VALUES (?, ?, ?)')
    const servicos = SERVICOS.map(([nome, duracao, preco]) => ({
      id: Number(inserirServico.run(nome, duracao, preco).lastInsertRowid),
      duracao,
    }))

    const inserirPaciente = db.prepare(
      'INSERT INTO pacientes (nome, telefone, email, observacoes, criado_em) VALUES (?, ?, ?, ?, ?)',
    )
    const pacientes = PACIENTES.map((nome, i) => {
      const telefone = `(00) 9${String(1000 + i * 37).padStart(4, '0')}-${String(2000 + i * 53).padStart(4, '0')}`
      const observacao = i % 5 === 0 ? 'Prefere horários pela manhã.' : null
      return Number(inserirPaciente.run(nome, telefone, emailDe(nome), observacao, agora).lastInsertRowid)
    })

    // Agenda de três semanas: a passada, a atual e a próxima.
    const hoje = agora.slice(0, 10)
    const segundaPassada = somarDias(segundaDaSemana(hoje), -7)
    const inserirAgendamento = db.prepare(`
      INSERT INTO agendamentos (paciente_id, profissional_id, servico_id, inicio, fim, status, criado_em)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)

    // Horários já ocupados por paciente, para ninguém ficar em dois atendimentos ao mesmo tempo.
    const ocupados = new Map(pacientes.map((id) => [id, []]))
    const livre = (paciente, inicio, fim) => ocupados.get(paciente).every(([i, f]) => fim <= i || inicio >= f)

    for (let d = 0; d < 21; d++) {
      const dia = somarDias(segundaPassada, d)
      const horario = HORARIO[diaDaSemana(dia)]
      if (!horario) continue
      const [abre, fecha] = horario.map(paraMinutos)

      for (const profissional of profissionais) {
        let minuto = abre
        while (minuto < fecha) {
          if (sorte() < 0.4) {
            minuto += 30
            continue
          }
          const servico = servicos[Math.floor(sorte() * servicos.length)]
          const fim = minuto + servico.duracao
          if (fim > fecha) break
          const inicio = `${dia} ${paraHora(minuto)}`
          const termino = `${dia} ${paraHora(fim)}`
          let paciente = null
          for (let tentativa = 0; tentativa < 10 && !paciente; tentativa++) {
            const sorteado = pacientes[Math.floor(sorte() * pacientes.length)]
            if (livre(sorteado, inicio, termino)) paciente = sorteado
          }
          if (paciente) {
            ocupados.get(paciente).push([inicio, termino])
            inserirAgendamento.run(paciente, profissional, servico.id, inicio, termino, statusPara(inicio, agora, sorte()), agora)
          }
          minuto = Math.ceil(fim / 30) * 30
        }
      }
    }

    // Histórico dos dados de demonstração, sem usuário (aparece como "dados de demonstração"),
    // com horários plausíveis e nunca no futuro: marcado de 2 a 8 dias antes, confirmado ou cancelado
    // na véspera, presença ou falta registrada no fim do atendimento.
    const antesDe = (momento, dias, hora) => `${somarDias(momento.slice(0, 10), -dias)} ${hora}`
    const ate = (momento) => (momento < agora ? momento : agora)
    const inserirHistorico = db.prepare('INSERT INTO historico (agendamento_id, usuario_id, acao, criado_em) VALUES (?, NULL, ?, ?)')
    const atualizarCriacao = db.prepare('UPDATE agendamentos SET criado_em = ? WHERE id = ?')
    for (const a of db.prepare('SELECT id, inicio, fim, status FROM agendamentos ORDER BY id').all()) {
      const marcado = ate(antesDe(a.inicio, 2 + (a.id % 7), `${String(8 + (a.id % 9)).padStart(2, '0')}:${a.id % 2 ? '15' : '40'}`))
      atualizarCriacao.run(marcado, a.id)
      inserirHistorico.run(a.id, 'marcado', marcado)
      if (a.status === 'agendado') continue
      const quando = ['concluido', 'faltou'].includes(a.status) ? ate(a.fim) : ate(antesDe(a.inicio, 1, '16:30'))
      inserirHistorico.run(a.id, a.status, quando < marcado ? marcado : quando)
    }
  })
}
