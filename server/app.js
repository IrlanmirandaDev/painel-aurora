import express from 'express'
import compression from 'compression'
import { join } from 'node:path'
import { isIP } from 'node:net'
import { esquemaLogin, errosPorCampo } from '../shared/esquemas.js'
import {
  COOKIE,
  DURACAO_SESSAO,
  conferirSenha,
  conferirSenhaFalsa,
  criarSessao,
  buscarUsuarioDaSessao,
  apagarSessao,
  lerCookie,
  criarLimitador,
  chaveDoIp,
} from './auth.js'
import { agoraLocal } from './datas.js'
import { rotasPacientes } from './rotas/pacientes.js'
import { rotasCatalogo } from './rotas/catalogo.js'
import { rotasAgenda } from './rotas/agenda.js'
import { rotasPainel } from './rotas/painel.js'
import { HORA_RESTAURAR } from './demo.js'

// pastaTela: pasta com a tela compilada (dist), entregue pelo mesmo servidor em produção.
// proxies: quantos proxies confiáveis existem na frente (ex.: 1 na Render). Sem proxy, deixe 0,
// senão qualquer um troca de "IP" mandando um cabeçalho X-Forwarded-For inventado.
// relogio: devolve a hora atual da clínica ('AAAA-MM-DD HH:MM'); os testes passam um relógio fixo.
// demo: o modo demonstração de server/demo.js (null fora da demo pública).
// cabecalhoIp: nome de um cabeçalho que o proxy da hospedagem preenche com o IP real do visitante e
// sempre sobrescreve (ex.: cf-connecting-ip, da Cloudflare, na frente do Render). Quando definido,
// ele vale mais que o TRUST_PROXY, porque não depende de contar quantos proxies há no caminho.
export function criarApp({ db, producao = false, pastaTela = null, proxies = 0, cabecalhoIp = null, cookieSeguro = producao, relogio = agoraLocal, demo = null }) {
  const app = express()
  // IP do visitante usado nos limites. Só aceita um IP válido no cabeçalho; senão, usa o do Express.
  const ipDe = (req) => {
    const valor = cabecalhoIp && req.get(cabecalhoIp)?.trim()
    return valor && isIP(valor) ? valor : req.ip
  }
  const limitador = criarLimitador()
  const limitadorAlteracoes = demo && criarLimitador(demo.alteracoes)
  const limitadorEntradas = demo && criarLimitador(demo.entradas)
  const horaRestaurar = `${Number(HORA_RESTAURAR.slice(0, 2))}h`

  app.disable('x-powered-by')
  app.set('env', producao ? 'production' : 'development') // em produção, erros não mostram detalhes internos
  if (proxies > 0) app.set('trust proxy', proxies)

  // Cabeçalhos de segurança: só carrega arquivos do próprio site e não pode ser aberto dentro de outro site.
  app.use((_req, res, next) => {
    res.set({
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' data:; style-src 'self'; font-src 'self' data:; " +
        "connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Resource-Policy': 'same-origin',
    })
    // Com HTTPS, o navegador passa a usar sempre HTTPS neste endereço.
    if (cookieSeguro) res.set('Strict-Transport-Security', 'max-age=15552000')
    next()
  })

  app.use(compression())
  app.use(express.json({ limit: '50kb' }))
  // Respostas da API (dados de pacientes) não ficam guardadas no navegador.
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })

  // Sem login: a hospedagem confere se o servidor está no ar, e a tela sabe se é a demo pública.
  // seuIp: como o servidor enxerga quem pediu (o próprio IP de quem pede), para conferir se a
  // configuração de proxy está certa na hospedagem: tem de ser o IP público real do visitante.
  app.get('/api/saude', (req, res) => res.json({ ok: true, demo: Boolean(demo), restauraAs: demo ? HORA_RESTAURAR : null, restauraAposMin: demo ? demo.ociosoMin : null, seuIp: ipDe(req) }))

  // Alterações só aceitam JSON. Junto com o cookie SameSite, impede que outro site
  // envie um formulário escondido usando a sessão de quem está logado.
  app.use('/api', (req, res, next) => {
    const alteracao = !['GET', 'HEAD', 'OPTIONS'].includes(req.method)
    if (alteracao && !req.is('application/json')) {
      return res.status(415).json({ erro: 'Envie os dados em JSON.' })
    }
    next()
  })

  if (demo) {
    // Demo pública: limite de alterações por IP (o login tem o limite dele)…
    app.use('/api', (req, res, next) => {
      if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.path.startsWith('/auth/')) return next()
      const chave = chaveDoIp(ipDe(req))
      if (limitadorAlteracoes.bloqueado(chave)) {
        return res.status(429).json({ erro: 'Muitas alterações seguidas na demonstração. Espere alguns minutos.' })
      }
      limitadorAlteracoes.falhou(chave) // conta a alteração
      // Só alteração que deu certo conta para "a demo volta ao original depois de um tempo parada".
      res.on('finish', () => res.statusCode < 400 && demo.registrarAlteracao())
      next()
    })
    // …e teto de registros, para ninguém encher o banco. O Express aceita barra no fim e maiúsculas
    // (POST /api/Pacientes/ cai na mesma rota), então o caminho é normalizado antes de comparar.
    // Toda alteração em atendimento grava uma linha de histórico, que também tem teto.
    const tabelaDe = { '/pacientes': 'pacientes', '/servicos': 'servicos', '/profissionais': 'profissionais', '/agendamentos': 'agendamentos' }
    const passouDoTeto = (tabela) => db.prepare(`SELECT COUNT(*) AS total FROM ${tabela}`).get().total >= demo.limites[tabela]
    app.use('/api', (req, res, next) => {
      if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
      const caminho = req.path.toLowerCase().replace(/\/+$/, '')
      const tabela = req.method === 'POST' && tabelaDe[caminho]
      const cheio = (tabela && passouDoTeto(tabela)) || (caminho.startsWith('/agendamentos') && passouDoTeto('historico'))
      if (cheio) {
        return res.status(422).json({ erro: `Limite da demonstração atingido. Os dados voltam ao original às ${horaRestaurar}.` })
      }
      next()
    })
  }

  // Por que pedir login de novo: a tela mostra isso na página de entrar.
  function motivoSemSessao(token) {
    if (!token) return 'Faça login para continuar.'
    const restauradoEm = demo?.restauradoEm()
    if (restauradoEm && Date.now() - restauradoEm < DURACAO_SESSAO) return 'Os dados de demonstração foram restaurados. Entre de novo.'
    return 'Sua sessão terminou. Entre de novo.'
  }

  function exigirLogin(req, res, next) {
    const token = lerCookie(req, COOKIE)
    const usuario = buscarUsuarioDaSessao(db, token)
    if (!usuario) return res.status(401).json({ erro: motivoSemSessao(token) })
    req.usuario = usuario
    next()
  }

  function exigirAdmin(req, res, next) {
    if (req.usuario.papel !== 'admin') return res.status(403).json({ erro: 'Só o administrador pode fazer esta alteração.' })
    next()
  }

  // Autenticação

  app.post('/api/auth/login', async (req, res) => {
    const chave = chaveDoIp(ipDe(req))
    if (limitador.bloqueado(chave) || (limitadorEntradas && limitadorEntradas.bloqueado(chave))) {
      return res.status(429).json({ erro: 'Muitas tentativas. Aguarde 15 minutos e tente de novo.' })
    }

    const validacao = esquemaLogin.safeParse(req.body)
    if (!validacao.success) {
      return res.status(400).json({ erro: 'Confira os dados.', campos: errosPorCampo(validacao.error) })
    }

    // Conta a tentativa antes de conferir a senha: assim, vários envios ao mesmo tempo
    // não passam todos pela verificação antes de a primeira falha ser registrada.
    limitador.falhou(chave)
    if (limitadorEntradas) limitadorEntradas.falhou(chave) // na demo, conta também os logins certos

    const { email, senha } = validacao.data
    const registro = db.prepare('SELECT id, nome, email, papel, senha_hash FROM usuarios WHERE email = ?').get(email)
    const senhaCerta = registro ? await conferirSenha(senha, registro.senha_hash) : await conferirSenhaFalsa(senha)

    if (!senhaCerta) {
      return res.status(401).json({ erro: 'E-mail ou senha incorretos.' })
    }

    // Só desconta esta tentativa: zerar tudo deixaria quem tem uma conta chutar senhas de outra
    // (4 erros na conta alheia, 1 login na própria, e o contador voltava a zero).
    limitador.desfazer(chave)
    // A sessão que o navegador já tinha deixa de valer (5).
    apagarSessao(db, lerCookie(req, COOKIE))
    const { token, duracao } = criarSessao(db, registro.id)
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: cookieSeguro, maxAge: duracao, path: '/' })
    const { senha_hash: _, ...usuario } = registro
    res.json({ usuario })
  })

  app.post('/api/auth/sair', (req, res) => {
    apagarSessao(db, lerCookie(req, COOKIE))
    res.clearCookie(COOKIE, { path: '/' })
    res.status(204).end()
  })

  app.get('/api/auth/eu', exigirLogin, (req, res) => {
    res.json({ usuario: req.usuario })
  })

  // Painel

  app.get('/api/resumo', exigirLogin, (req, res) => {
    const agora = relogio()
    const hoje = agora.slice(0, 10)
    const pacientes = db.prepare('SELECT COUNT(*) AS total FROM pacientes').get().total
    const atendimentosHoje = db.prepare(`
      SELECT COUNT(*) AS total FROM agendamentos
      WHERE inicio >= ? AND inicio < ? AND status <> 'cancelado'
    `).get(`${hoje} 00:00`, `${hoje} 24:00`).total
    const proximo = db.prepare(`
      SELECT a.inicio, p.nome AS paciente, s.nome AS servico, pr.nome AS profissional
      FROM agendamentos a
      JOIN pacientes p ON p.id = a.paciente_id
      JOIN servicos s ON s.id = a.servico_id
      JOIN profissionais pr ON pr.id = a.profissional_id
      WHERE a.inicio >= ? AND a.status IN ('agendado', 'confirmado')
      ORDER BY a.inicio LIMIT 1
    `).get(agora) ?? null
    res.json({ agora, hoje, pacientes, atendimentosHoje, proximo })
  })

  // Cadastros
  rotasPacientes(app, { db, exigirLogin })
  rotasCatalogo(app, { db, exigirLogin, exigirAdmin })
  rotasAgenda(app, { db, exigirLogin, relogio })
  rotasPainel(app, { db, exigirLogin, relogio })

  app.use('/api', (_req, res) => res.status(404).json({ erro: 'Endereço não encontrado.' }))

  if (pastaTela) {
    // Arquivos com hash no nome (pasta assets) nunca mudam: cache de um ano. O index.html é sempre conferido.
    const pastaAssets = join(pastaTela, 'assets')
    app.use(express.static(pastaTela, {
      setHeaders: (res, caminho) => res.set('Cache-Control', caminho.startsWith(pastaAssets) ? 'public, max-age=31536000, immutable' : 'no-cache'),
    }))
    // Arquivo de uma versão antiga que não existe mais: 404 (devolver o index.html quebraria o import).
    app.use('/assets', (_req, res) => res.status(404).set('Cache-Control', 'no-store').end())
    // Qualquer outro endereço abre a tela; o React Router decide a página.
    app.get('/{*caminho}', (_req, res) => res.set('Cache-Control', 'no-cache').sendFile(join(pastaTela, 'index.html')))
  }

  // Erros inesperados: registra no servidor e responde sem expor detalhes.
  app.use((erro, _req, res, _next) => {
    if (erro.type === 'entity.parse.failed') return res.status(400).json({ erro: 'JSON inválido.' })
    if (erro.type === 'entity.too.large') return res.status(413).json({ erro: 'Dados grandes demais.' })
    // Erros do pedido (ex.: endereço malformado) não são falha do servidor.
    if (erro.status >= 400 && erro.status < 500) return res.status(erro.status).json({ erro: 'Pedido inválido.' })
    console.error(erro)
    res.status(500).json({ erro: 'Erro inesperado no servidor.' })
  })

  return app
}
