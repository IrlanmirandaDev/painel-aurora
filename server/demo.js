// Modo demonstração (DEMO=sim): para publicar a demo sem que ela fique velha ou bagunçada.
// Os dados voltam ao original ao ligar o servidor, 30 minutos depois da última alteração
// (o que um visitante escreve não fica muito tempo à vista dos outros) e todo dia às 3h (horário da clínica);
// como o seed é montado a partir da data de hoje, a agenda nunca fica no passado.
import { popular } from './seed.js'
import { agoraLocal } from './datas.js'

export const HORA_RESTAURAR = '03:00'

// Tetos da demo pública, para ninguém encher o banco.
export const LIMITES_DEMO = { pacientes: 300, servicos: 30, profissionais: 10, agendamentos: 3000, historico: 20000 }

// Alterações por IP (login tem limite próprio).
export const ALTERACOES_DEMO = { maximo: 60, janela: 10 * 60 * 1000 }
// Logins por IP, certos ou errados (a senha da demo é pública e cada login gasta CPU com o scrypt).
export const ENTRADAS_DEMO = { maximo: 20, janela: 15 * 60 * 1000 }
// Minutos sem alterações até a demo voltar ao original.
export const OCIOSO_MIN = 30

export function criarDemo(db, { relogio = agoraLocal, limites = LIMITES_DEMO, alteracoes = ALTERACOES_DEMO, entradas = ENTRADAS_DEMO, ociosoMin = OCIOSO_MIN, agoraMs = Date.now } = {}) {
  let restauradoEm = null // Date.now() da última restauração
  let ultimaRestauracao = '' // momento da clínica ('AAAA-MM-DD HH:MM') da última restauração
  let emAndamento = null
  let ultimaAlteracao = null // agoraMs() da última alteração desde a restauração

  function restaurar() {
    // Duas chamadas ao mesmo tempo esperam a mesma restauração.
    emAndamento ??= popular(db, { agora: relogio() })
      .then(() => {
        restauradoEm = Date.now()
        ultimaRestauracao = relogio()
        ultimaAlteracao = null
      })
      .finally(() => (emAndamento = null))
    return emAndamento
  }

  // Chamada de minuto em minuto: restaura se passou das 3h de hoje desde a última restauração,
  // ou se alguém alterou algo e ninguém mais alterou nada há ociosoMin minutos.
  async function conferir() {
    const agora = relogio()
    const limite = `${agora.slice(0, 10)} ${HORA_RESTAURAR}`
    const passouDasTres = agora >= limite && ultimaRestauracao < limite
    const ficouParada = ultimaAlteracao !== null && agoraMs() - ultimaAlteracao >= ociosoMin * 60_000
    if (passouDasTres || ficouParada) await restaurar()
  }

  const registrarAlteracao = () => (ultimaAlteracao = agoraMs())

  return { restaurar, conferir, registrarAlteracao, restauradoEm: () => restauradoEm, limites, alteracoes, entradas, ociosoMin }
}
