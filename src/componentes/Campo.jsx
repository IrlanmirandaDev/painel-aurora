// Campo de formulário com rótulo, dica e mensagem de erro ligadas ao campo (leitor de tela lê junto).
export default function Campo({ id, rotulo, erro, dica, como = 'input', className = '', ...props }) {
  const Tag = como
  const descricao = [erro && `${id}-erro`, dica && `${id}-dica`].filter(Boolean).join(' ') || undefined
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-2 block font-medium">{rotulo}</label>
      <Tag
        id={id}
        name={id}
        className={`campo ${como === 'textarea' ? 'min-h-24 resize-y' : ''}`}
        aria-invalid={erro ? 'true' : undefined}
        aria-describedby={descricao}
        {...props}
      />
      {dica && !erro && <p id={`${id}-dica`} className="mt-2 text-sm text-suave">{dica}</p>}
      {erro && <p id={`${id}-erro`} className="mt-2 text-sm text-erro">{erro}</p>}
    </div>
  )
}

export function Marcador({ id, rotulo, dica, ...props }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3">
      <input id={id} name={id} type="checkbox" className="mt-1 size-5 accent-verde" {...props} />
      <span>
        <span className="block font-medium">{rotulo}</span>
        {dica && <span className="block text-sm text-suave">{dica}</span>}
      </span>
    </label>
  )
}
