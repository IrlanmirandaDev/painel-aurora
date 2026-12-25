// Cores dos profissionais (mesmas opções validadas na API em CORES_PROFISSIONAL).
// borda: faixa usada nos atendimentos que já passaram (fundo neutro, para manter o contraste do texto).
export const CORES = {
  verde: { nome: 'Verde', classes: 'bg-verde text-lima', borda: 'border-verde' },
  lima: { nome: 'Lima', classes: 'bg-lima text-verde-escuro', borda: 'border-[#a8c063]' },
  areia: { nome: 'Areia', classes: 'bg-areia text-verde', borda: 'border-[#c9b391]' },
  ceu: { nome: 'Céu', classes: 'bg-[#cfe3ea] text-[#24465a]', borda: 'border-[#8fb9c8]' },
  terracota: { nome: 'Terracota', classes: 'bg-[#ecd0bd] text-[#6b3420]', borda: 'border-[#d29c78]' },
}

export const iniciais = (nome) =>
  nome.trim().split(/\s+/).map((parte) => parte[0]).slice(0, 2).join('').toUpperCase()

// Tom da etiqueta de cada status (ver Etiqueta em componentes/Pagina.jsx).
export const TOM_STATUS = { agendado: 'azul', confirmado: 'verde', concluido: 'neutro', faltou: 'alerta', cancelado: 'erro' }
