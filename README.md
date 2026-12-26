# Painel Aurora (projeto demonstrativo)

Sistema de agendamentos da clínica fictícia Aurora Odontologia, a mesma da [landing page](https://aurora-odontologia.netlify.app/) ([código](https://github.com/IrlanmirandaDev/clinica-aurora)).

**Demonstração:** https://painel-aurora-j5mq.onrender.com/ (hospedagem gratuita: depois de um tempo sem visitas, o primeiro acesso pode levar cerca de 1 minuto).
Clínica, pacientes, telefones e e-mails são fictícios: os telefones usam DDD 00 e os e-mails, o domínio reservado `.example`.

**Stack:** React, Vite, React Router, TanStack Query, Tailwind CSS · Node, Express, SQLite nativo do Node · Zod · Vitest e Supertest.

## Telas
Painel inicial: atendimentos de hoje, confirmações do próximo dia, faltas e valor do mês.

![Painel inicial com quatro indicadores, a lista de hoje e a lista para confirmar](docs/capturas/inicio.png)

Agenda da semana, com uma cor por profissional, e um atendimento aberto com as ações e o histórico.

![Agenda da semana de 28 de dezembro com os atendimentos de três profissionais](docs/capturas/agenda-semana.png)

![Janela de um atendimento com paciente, horário, serviço, status, ações e histórico](docs/capturas/atendimento.png)

No celular, a agenda do dia vira uma lista.

<img src="docs/capturas/celular.png" width="300" alt="Agenda do dia no celular, em lista">

## Rodar
Requer Node.js 22.22 ou mais novo.

```
npm install
npm run dev        # API na porta 3002 e tela em http://127.0.0.1:5180
npm test           # testes da API
npm run resetar    # apaga as alterações e recarrega os dados de demonstração
```

Contas de demonstração (senha `demo1234`):
- `admin@aurora.example`: administração, altera tudo
- `recepcao@aurora.example`: recepção, cuida dos pacientes e só consulta serviços e equipe

A tela de entrar só mostra essas contas no modo de demonstração (`DEMO=sim`) e em desenvolvimento; num servidor de produção normal, a senha não aparece.

Produção (um servidor só, entregando a API e a tela):

```
npm run build
npm start
```

`npm start` foi feito para hospedagem com HTTPS: o cookie de sessão só é gravado em conexão segura.
Atrás de proxies, defina em `TRUST_PROXY` quantos ficam na frente do servidor. No Render, que fica atrás da Cloudflare e de balanceadores internos, o `render.yaml` usa `IP_CABECALHO=cf-connecting-ip`: o IP real que a Cloudflare informa. Para conferir, abra `/api/saude`: o campo `seuIp` tem de ser o seu IP público. Para testar em `http://localhost`, use `COOKIE_SEGURO=nao`. Veja `.env.example`.

## Segurança
- Senhas guardadas com scrypt e sal; o banco guarda só o hash do token de sessão.
- Cookie de sessão `HttpOnly`, `SameSite=Lax` e `Secure` em produção; expira em 8 horas.
- Alterações só aceitam JSON (proteção contra envio de formulário por outro site).
- Login limitado a 5 erros por IP a cada 15 minutos, inclusive quando enviados ao mesmo tempo; entrar na própria conta não zera os erros. E-mail inexistente e senha errada têm a mesma resposta. Entrar de novo invalida a sessão anterior do navegador.
- Cabeçalhos de segurança: CSP sem script nem estilo inline, bloqueio de iframe, Permissions-Policy e isolamento de janela; em produção, erros não mostram detalhes internos.
- As mesmas regras de validação (Zod) na tela e na API.
- Papéis: só o administrador altera serviços e equipe; a recepção cuida dos pacientes.
- Paciente com atendimentos não pode ser excluído; serviços e profissionais são desativados, nunca apagados, e o último ativo de cada um não pode ser desativado.
- Respostas da API com `Cache-Control: no-store` (dados de pacientes não ficam no navegador) e HSTS em produção.

## Regras da agenda
- Só marca dentro do horário da clínica (segunda a sexta, 8h às 18h; sábado, 8h às 12h), terminando até o fechamento. O fim é calculado pela duração do serviço.
- O mesmo profissional ou o mesmo paciente não pode ter dois atendimentos ao mesmo tempo. Atendimento cancelado libera o horário.
- Não marca no passado, nem com serviço ou profissional desativado.
- A tela só oferece horários livres, mas a API confere tudo de novo, na mesma transação em que grava. Se outra pessoa pegar o horário antes, a tela mostra quem ocupou.
- Remarcar um atendimento confirmado (outro dia, hora ou profissional) volta o status para Agendado.
- Dia, visão e profissional escolhidos ficam no endereço da página: dá para recarregar ou mandar o link.

## Status e painel
- Confirmar só antes do horário; registrar presença ou falta só depois que ele começa; presença e falta podem ser trocadas para corrigir engano; cancelado é final. A mesma regra (em `shared/status.js`) decide os botões da tela e é conferida na API.
- Cada atendimento tem histórico: quem marcou, remarcou, confirmou, registrou presença ou falta, cancelou, e quando.
- Mensagem de confirmação pronta para copiar. A clínica é fictícia e não tem WhatsApp, então a demo não tem número nem link; numa clínica real, esse passo abriria a conversa com o texto.
- Painel inicial: atendimentos de hoje por status (com ações rápidas), a confirmar no próximo dia de atendimento, taxa de faltas em 30 dias, valor concluído no mês e ocupação da semana por profissional.

## Demonstração pública
Com `DEMO=sim`, o servidor fica pronto para ficar aberto na internet:
- Os dados de exemplo são recriados ao iniciar, 30 minutos depois da última alteração e todo dia às 3h (horário da clínica), sempre a partir da semana atual. O aviso no topo da tela diz isso, e a tela de entrar e o cadastro de paciente pedem para não usar dados reais.
- Quem estava logado na hora da restauração volta para o login com o motivo explicado.
- Cada IP (no IPv6, cada bloco /64) pode fazer até 60 alterações a cada 10 minutos e 20 logins a cada 15 minutos. Há teto de registros (300 pacientes, 30 serviços, 10 profissionais, 3.000 atendimentos, 20.000 linhas de histórico) e de 500 sessões abertas por conta.
- Atrás dos proxies da hospedagem, o servidor precisa enxergar o IP real do visitante (`TRUST_PROXY` ou `IP_CABECALHO`, veja `.env.example`); senão, enxerga o IP do proxy e os limites deixam de valer por visitante. Só use `IP_CABECALHO` atrás de um proxy que sempre sobrescreve esse cabeçalho.
- `GET /api/saude` responde sem login, para o serviço de hospedagem saber se o servidor está no ar.

## Acessibilidade e desempenho
- Conferido em 320, 360, 390, 768, 1024 e 1366 px de largura, e com as janelas em telas baixas (como o celular com o teclado aberto).
- Contraste de texto AA (WCAG 2.1), alvos de toque com pelo menos 44 px, foco visível no teclado, todos os campos com rótulo e um título de aba por página.
- Janelas no `<dialog>` nativo: prendem o foco, fecham com Esc e devolvem o foco a quem abriu.
- Cada página é baixada só quando aberta; React e as bibliotecas ficam em arquivos separados, que o navegador guarda por um ano (o nome muda a cada versão). Respostas com gzip.

## Andamento
- [x] 1. Estrutura, banco, dados de exemplo e login
- [x] 2. Cadastros de pacientes, serviços e profissionais
- [x] 3. Agenda, regra de conflito e testes
- [x] 4. Status, mensagem de confirmação e painel inicial
- [x] 5. Celular, acessibilidade, desempenho, modo de demonstração e publicação

## Para uma versão real
Dados de pacientes são dados de saúde (sensíveis na LGPD). Uma versão real precisa de: contrato e política de privacidade, backup automático, registro de quem acessou o quê, usuários por função e hospedagem no Brasil ou com garantias equivalentes.
