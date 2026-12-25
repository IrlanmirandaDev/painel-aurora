// Validações usadas na tela e na API, para as regras serem as mesmas nos dois lados.
import { z } from 'zod'
import { diaValido } from './datas.js'
import { STATUS } from './config.js'

export const esquemaLogin = z.object({
  email: z.string().trim().max(254, 'E-mail longo demais.').pipe(z.email('Informe um e-mail válido.')),
  senha: z.string().min(1, 'Informe a senha.').max(200, 'Senha longa demais.'),
})

// Telefone: aceita qualquer formatação; guarda como (DD) 9XXXX-XXXX ou (DD) XXXX-XXXX.
export function formatarTelefone(valor) {
  const d = String(valor ?? '').replace(/\D/g, '').slice(0, 11)
  if (d.length <= 2) return d.length ? `(${d}` : ''
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}

// Campo vazio diz "Informe…"; preenchido curto demais diz o mínimo.
const texto = (min, max, rotulo) =>
  z.string(`Informe ${rotulo}.`).trim()
    .min(1, `Informe ${rotulo}.`)
    .min(min, `Use pelo menos ${min} letras.`)
    .max(max, `Use no máximo ${max} caracteres.`)

// Campo opcional: vazio vira null.
const opcional = (esquema) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), esquema.nullable().optional())

export const esquemaPaciente = z.object({
  nome: texto(3, 100, 'o nome'),
  telefone: z.string('Informe o telefone.')
    .refine((v) => /^\d{10,11}$/.test(v.replace(/\D/g, '')), 'Informe DDD e número (10 ou 11 dígitos).')
    .transform(formatarTelefone),
  email: opcional(z.string().trim().max(254, 'E-mail longo demais.').pipe(z.email('Informe um e-mail válido.')).transform((v) => v.toLowerCase())),
  observacoes: opcional(z.string().trim().max(500, 'Use no máximo 500 caracteres.')),
})

export const esquemaServico = z.object({
  nome: texto(2, 80, 'o nome do serviço'),
  duracaoMin: z.number('Informe a duração.').int('Use minutos inteiros.')
    .min(10, 'Mínimo de 10 minutos.').max(480, 'Máximo de 8 horas.')
    .refine((v) => v % 5 === 0, 'Use múltiplos de 5 minutos.'),
  precoCentavos: z.number('Informe o preço.').int().min(0, 'O preço não pode ser negativo.').max(10_000_000, 'Preço alto demais.'),
  ativo: z.boolean().default(true),
})

export const CORES_PROFISSIONAL = ['verde', 'lima', 'areia', 'ceu', 'terracota']

export const esquemaProfissional = z.object({
  nome: texto(3, 100, 'o nome'),
  area: texto(2, 80, 'a área de atuação'),
  cor: z.enum(CORES_PROFISSIONAL, 'Escolha uma cor.'),
  ativo: z.boolean().default(true),
})

const idDe = (rotulo) => z.number(`Escolha ${rotulo}.`).int(`Escolha ${rotulo}.`).positive(`Escolha ${rotulo}.`)

// Marcar ou remarcar: o fim é calculado pela duração do serviço, na API.
export const esquemaAgendamento = z.object({
  pacienteId: idDe('o paciente'),
  profissionalId: idDe('o profissional'),
  servicoId: idDe('o serviço'),
  dia: z.string('Escolha o dia.').refine(diaValido, 'Escolha um dia válido.'),
  hora: z.string('Escolha o horário.')
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Escolha o horário.')
    .refine((h) => Number(h.slice(3)) % 5 === 0, 'Use horários de 5 em 5 minutos.'),
  observacoes: opcional(z.string().trim().max(500, 'Use no máximo 500 caracteres.')),
})

// de e inicio: o que a tela estava mostrando. Se o atendimento mudou em outro computador, a API recusa.
export const esquemaStatus = z.object({
  status: z.enum(['confirmado', 'concluido', 'faltou'], 'Escolha um status válido.'),
  de: z.enum(STATUS, 'Status atual inválido.'),
  inicio: z.string('Horário inválido.').max(16, 'Horário inválido.'),
})

// Transforma os erros do Zod em { campo: 'mensagem' } para mostrar ao lado de cada campo.
export function errosPorCampo(erro) {
  const campos = {}
  for (const item of erro.issues) {
    const campo = item.path.join('.') || 'geral'
    campos[campo] ??= item.message
  }
  return campos
}
