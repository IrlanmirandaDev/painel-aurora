export class ErroApi extends Error {
  // campos: { campo: 'mensagem' } quando a API aponta erros de campos; null para erros gerais.
  constructor(status, mensagem, campos = null) {
    super(mensagem)
    this.status = status
    this.campos = campos
  }
}

// Chamada à API: envia JSON, usa o cookie da sessão e transforma erros em ErroApi.
export async function api(caminho, { metodo = 'GET', dados } = {}) {
  const leitura = metodo === 'GET'
  let resposta
  try {
    resposta = await fetch(`/api${caminho}`, {
      method: metodo,
      headers: leitura ? {} : { 'Content-Type': 'application/json' },
      body: leitura ? undefined : JSON.stringify(dados ?? {}),
      credentials: 'same-origin',
    })
  } catch {
    throw new ErroApi(0, 'Sem conexão com o servidor. Confira se a API está rodando.')
  }

  if (resposta.status === 204) return null
  const corpo = await resposta.json().catch(() => ({}))
  if (!resposta.ok) throw new ErroApi(resposta.status, corpo.erro ?? 'Algo deu errado. Tente de novo.', corpo.campos ?? null)
  return corpo
}
