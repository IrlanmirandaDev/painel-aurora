import { scrypt, randomBytes, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'

const scryptAsync = promisify(scrypt)
export const DURACAO_SESSAO = 8 * 60 * 60 * 1000 // 8 horas
export const COOKIE = 'sessao'

export async function gerarHash(senha) {
  const sal = randomBytes(16)
  const hash = await scryptAsync(senha, sal, 64)
  return `scrypt:${sal.toString('hex')}:${hash.toString('hex')}`
}

export async function conferirSenha(senha, guardado) {
  const [tipo, salHex, hashHex] = guardado.split(':')
  if (tipo !== 'scrypt' || !salHex || !hashHex) return false
  const esperado = Buffer.from(hashHex, 'hex')
  const hash = await scryptAsync(senha, Buffer.from(salHex, 'hex'), esperado.length)
  return timingSafeEqual(hash, esperado)
}

// Usado quando o e-mail não existe, para a resposta levar o mesmo tempo
// e não revelar quais e-mails estão cadastrados.
const HASH_FALSO = await gerarHash(randomBytes(16).toString('hex'))
export const conferirSenhaFalsa = (senha) => conferirSenha(senha, HASH_FALSO).then(() => false)

const hashDoToken = (token) => createHash('sha256').update(token).digest('hex')

export const SESSOES_POR_USUARIO = 500

export function criarSessao(db, usuarioId) {
  const token = randomBytes(32).toString('base64url')
  db.prepare('DELETE FROM sessoes WHERE expira_em <= ?').run(Date.now())
  db.prepare('INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES (?, ?, ?)')
    .run(hashDoToken(token), usuarioId, Date.now() + DURACAO_SESSAO)
  // No máximo SESSOES_POR_USUARIO abertas: as mais antigas saem (a conta da demo é pública).
  db.prepare(`
    DELETE FROM sessoes WHERE usuario_id = ? AND rowid NOT IN
      (SELECT rowid FROM sessoes WHERE usuario_id = ? ORDER BY expira_em DESC LIMIT ?)
  `).run(usuarioId, usuarioId, SESSOES_POR_USUARIO)
  return { token, duracao: DURACAO_SESSAO }
}

export function buscarUsuarioDaSessao(db, token) {
  if (!token) return null
  return db.prepare(`
    SELECT u.id, u.nome, u.email, u.papel
    FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
    WHERE s.token_hash = ? AND s.expira_em > ?
  `).get(hashDoToken(token), Date.now()) ?? null
}

export function apagarSessao(db, token) {
  if (token) db.prepare('DELETE FROM sessoes WHERE token_hash = ?').run(hashDoToken(token))
}

export function lerCookie(req, nome) {
  for (const parte of (req.headers.cookie ?? '').split(';')) {
    const [chave, ...valor] = parte.trim().split('=')
    if (chave === nome) {
      try {
        return decodeURIComponent(valor.join('='))
      } catch {
        return null
      }
    }
  }
  return null
}

// Chave do limite por visitante: o IP. No IPv6, o bloco /64, porque uma mesma conexão
// de casa ou de celular pode trocar de endereço à vontade dentro dele.
export function chaveDoIp(ip = '') {
  const semZona = ip.split('%')[0]
  if (!semZona.includes(':') || /^::ffff:\d/i.test(semZona)) return semZona
  const [esquerda, direita] = semZona.split('::')
  const a = esquerda ? esquerda.split(':') : []
  const b = direita ? direita.split(':') : []
  const grupos = direita === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b]
  return grupos.slice(0, 4).map((g) => g.toLowerCase().replace(/^0+(?=.)/, '')).join(':') + '::/64'
}

// Limita tentativas por visitante (login errado, alterações na demo).
// teto: máximo de visitantes guardados; acima dele, sai o mais antigo, para a memória não crescer sem parar.
export function criarLimitador({ maximo = 5, janela = 15 * 60 * 1000, teto = 10_000 } = {}) {
  const tentativas = new Map()
  let ultimaLimpeza = 0
  return {
    bloqueado(chave) {
      const registro = tentativas.get(chave)
      if (!registro) return false
      if (registro.ate < Date.now()) {
        tentativas.delete(chave)
        return false
      }
      return registro.total >= maximo
    },
    falhou(chave) {
      // Apaga os vencidos no máximo uma vez por minuto (percorrer o mapa a cada pedido gastaria CPU).
      const agora = Date.now()
      if (agora - ultimaLimpeza > 60_000) {
        ultimaLimpeza = agora
        for (const [k, r] of tentativas) if (r.ate < agora) tentativas.delete(k)
      }
      const registro = tentativas.get(chave)
      if (!registro || registro.ate < agora) {
        tentativas.delete(chave)
        if (tentativas.size >= teto) tentativas.delete(tentativas.keys().next().value)
        tentativas.set(chave, { total: 1, ate: agora + janela })
      } else {
        registro.total += 1
      }
    },
    limpar(chave) {
      tentativas.delete(chave)
    },
    // Desconta uma tentativa (login certo): os erros anteriores continuam contando.
    desfazer(chave) {
      const registro = tentativas.get(chave)
      if (registro && registro.total > 0) registro.total -= 1
    },
    tamanho: () => tentativas.size,
  }
}
