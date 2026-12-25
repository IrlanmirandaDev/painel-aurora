import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const ESQUEMA = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  senha_hash TEXT NOT NULL,
  papel TEXT NOT NULL CHECK (papel IN ('admin', 'recepcao'))
);

-- Guarda só o hash do token: quem ler o banco não consegue usar as sessões.
CREATE TABLE IF NOT EXISTS sessoes (
  token_hash TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  expira_em INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS profissionais (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  area TEXT NOT NULL,
  cor TEXT NOT NULL,
  ativo INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS servicos (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  duracao_min INTEGER NOT NULL CHECK (duracao_min > 0),
  preco_centavos INTEGER NOT NULL CHECK (preco_centavos >= 0),
  ativo INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS pacientes (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  telefone TEXT NOT NULL,
  email TEXT,
  observacoes TEXT,
  criado_em TEXT NOT NULL
);

-- inicio e fim: 'AAAA-MM-DD HH:MM' no fuso da clínica.
CREATE TABLE IF NOT EXISTS agendamentos (
  id INTEGER PRIMARY KEY,
  paciente_id INTEGER NOT NULL REFERENCES pacientes(id) ON DELETE RESTRICT,
  profissional_id INTEGER NOT NULL REFERENCES profissionais(id) ON DELETE RESTRICT,
  servico_id INTEGER NOT NULL REFERENCES servicos(id) ON DELETE RESTRICT,
  inicio TEXT NOT NULL,
  fim TEXT NOT NULL CHECK (fim > inicio),
  status TEXT NOT NULL DEFAULT 'agendado'
    CHECK (status IN ('agendado', 'confirmado', 'concluido', 'faltou', 'cancelado')),
  observacoes TEXT,
  criado_em TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_agendamentos_profissional_inicio ON agendamentos (profissional_id, inicio);
CREATE INDEX IF NOT EXISTS idx_agendamentos_inicio ON agendamentos (inicio);

-- Histórico de cada atendimento: quem fez o quê e quando. usuario_id vazio = dados de demonstração.
CREATE TABLE IF NOT EXISTS historico (
  id INTEGER PRIMARY KEY,
  agendamento_id INTEGER NOT NULL REFERENCES agendamentos(id) ON DELETE CASCADE,
  usuario_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  acao TEXT NOT NULL
    CHECK (acao IN ('marcado', 'remarcado', 'alterado', 'confirmado', 'concluido', 'faltou', 'cancelado')),
  criado_em TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_historico_agendamento ON historico (agendamento_id, id);
`

export function abrirBanco(caminho) {
  if (caminho !== ':memory:') mkdirSync(dirname(caminho), { recursive: true })
  const db = new DatabaseSync(caminho)
  db.exec(ESQUEMA)
  // Para buscas sem diferenciar acento e maiúscula: sem_acento('Otávio') = 'otavio'.
  db.function('sem_acento', { deterministic: true }, semAcento)
  return db
}

export function semAcento(texto) {
  return texto == null ? null : String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

// Ids vêm da URL como texto: aceita só inteiros positivos.
export function lerId(valor) {
  return /^[1-9]\d{0,15}$/.test(valor) ? Number(valor) : null
}

export function bancoVazio(db) {
  return db.prepare('SELECT COUNT(*) AS total FROM usuarios').get().total === 0
}

// Executa várias escritas como uma só: ou tudo é gravado, ou nada.
export function transacao(db, funcao) {
  db.exec('BEGIN')
  try {
    const resultado = funcao()
    db.exec('COMMIT')
    return resultado
  } catch (erro) {
    db.exec('ROLLBACK')
    throw erro
  }
}
