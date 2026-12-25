import { errosPorCampo } from '../../shared/esquemas.js'

// Valida o corpo com um esquema Zod. Se for inválido, responde 400 e devolve null.
export function validarCorpo(esquema, req, res) {
  const validacao = esquema.safeParse(req.body)
  if (!validacao.success) {
    res.status(400).json({ erro: 'Confira os campos destacados.', campos: errosPorCampo(validacao.error) })
    return null
  }
  return validacao.data
}

export const naoEncontrado = (res, oQue) => res.status(404).json({ erro: `${oQue} não encontrado.` })
