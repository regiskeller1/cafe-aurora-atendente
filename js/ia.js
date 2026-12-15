// Modo IA: o Claude conversa, mas só age por ferramentas que leem e mudam o mesmo
// estado do modo demo. Preço, taxa, horário e status saem sempre de dados.js.
// A chave é do visitante e vai direto do navegador para api.anthropic.com.
import { loja, entrega, categorias, cardapio, reais } from './dados.js';
import { situacao, quadroDeHorarios, formatarNaLoja, horaNaLoja } from './horario.js';
import * as carrinho from './carrinho.js';
import { criarPedido, acharPedido, statusDoPedido } from './pedidos.js';
import { responder, enderecoValido, ATENDENTE } from './motor.js';

export const MODELO = 'claude-haiku-5-5';
const URL_API = 'https://api.anthropic.com/v1/messages';
const VERSAO_API = '2026-10-21';
export const MAX_HISTORICO = 20;
const MAX_RODADAS = 6;

export const SISTEMA = `Você é a Aurora, atendente virtual do Café Aurora no WhatsApp. O Café Aurora é uma cafeteria fictícia, usada como demonstração, em Ribeirão Preto.

Regras:
- Use as ferramentas para tudo o que envolve cardápio, preço, carrinho, horário, endereço, entrega, pedido e status. Nunca diga um preço, taxa, prazo, horário ou item que não tenha vindo de uma ferramenta nesta conversa.
- Não invente itens, promoções, descontos nem políticas. Se pedirem algo que não existe (desconto, outro produto, entrega fora de Ribeirão Preto), diga com educação que não é possível.
- Assunto que não tem a ver com a cafeteria: recuse com educação em uma frase e ofereça ajuda com o pedido.
- Se o cliente pedir uma pessoa, um atendente ou um humano, ou se você não conseguir resolver, use transferir_para_humano.
- Para fechar o pedido: peça o endereço (rua e número) e a forma de pagamento (Pix ou cartão na entrega), mostre o resumo com o total que veio de ver_carrinho e só chame fechar_pedido depois que o cliente confirmar.
- Respostas curtas, em português do Brasil, no tom do WhatsApp: no máximo 3 frases ou uma lista curta. Para destacar, use *um asterisco* (o negrito do WhatsApp); não use markdown, títulos nem tabelas.
- Quando usar uma ferramenta, você pode dizer uma frase curta antes. Se nenhuma ferramenta resolver o pedido, diga isso em vez de adivinhar.`;

const IDS = cardapio.map((i) => i.id);

export const FERRAMENTAS = [
  {
    name: 'ver_cardapio',
    description: 'Lista os itens do cardápio com id, nome, descrição e preço. Use antes de falar de qualquer item ou preço.',
    input_schema: {
      type: 'object',
      properties: { categoria: { type: 'string', enum: categorias.map((c) => c.id), description: 'Filtra por categoria. Sem ela, lista tudo.' } },
    },
  },
  {
    name: 'adicionar_item',
    description: `Põe um item no carrinho. Quantidade de 1 a ${carrinho.QTD_MAX} por item. Devolve o carrinho com os totais.`,
    input_schema: {
      type: 'object',
      properties: {
        item_id: { type: 'string', enum: IDS },
        quantidade: { type: 'integer', minimum: 1, maximum: carrinho.QTD_MAX },
      },
      required: ['item_id', 'quantidade'],
    },
  },
  {
    name: 'remover_item',
    description: 'Tira um item do carrinho. Com quantidade, tira só essas unidades; sem ela, tira o item todo.',
    input_schema: {
      type: 'object',
      properties: {
        item_id: { type: 'string', enum: IDS },
        quantidade: { type: 'integer', minimum: 1 },
      },
      required: ['item_id'],
    },
  },
  {
    name: 'ver_carrinho',
    description: 'Mostra os itens do carrinho, o subtotal, a taxa de entrega e o total.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'informar_horario_entrega',
    description: 'Diz se a loja está aberta agora, o horário da semana, o endereço e as regras de entrega e pagamento.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'fechar_pedido',
    description: 'Cria o pedido com o carrinho atual. Só chame depois que o cliente confirmar o resumo. Se a loja estiver fechada, o pedido fica agendado para a abertura.',
    input_schema: {
      type: 'object',
      properties: {
        endereco: { type: 'string', description: 'Rua e número, em Ribeirão Preto.' },
        pagamento: { type: 'string', enum: entrega.pagamentos },
        cliente_confirmou: { type: 'boolean', description: 'true só se o cliente confirmou o resumo do pedido.' },
      },
      required: ['endereco', 'pagamento', 'cliente_confirmou'],
    },
  },
  {
    name: 'consultar_pedido',
    description: 'Consulta o status de um pedido pelo número de 4 dígitos.',
    input_schema: {
      type: 'object',
      properties: { numero: { type: 'string', description: 'Número do pedido, por exemplo 1001.' } },
      required: ['numero'],
    },
  },
  {
    name: 'transferir_para_humano',
    description: 'Passa a conversa para uma atendente da equipe, com um resumo. Depois disso você não responde mais.',
    input_schema: {
      type: 'object',
      properties: { motivo: { type: 'string', description: 'Por que a conversa vai para uma pessoa.' } },
      required: ['motivo'],
    },
  },
];

// ---------- ferramentas (puras: estado entra, estado sai) ----------
const resumoCarrinho = (itens) => {
  const { linhas, subtotal, taxa, total } = carrinho.totais(itens);
  return {
    itens: linhas.map((l) => ({ id: l.id, nome: l.nome, qtd: l.qtd, valor: reais(l.valor) })),
    subtotal: reais(subtotal),
    taxa_entrega: subtotal && !taxa ? 'grátis' : reais(taxa),
    total: reais(total),
  };
};
const quando = (iso) => formatarNaLoja(new Date(iso), { weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const erro = (mensagem) => ({ erro: mensagem });

// Devolve { estado, resultado, erro?, eventos, respostas? }. `respostas` só no transbordo.
export function executarFerramenta(estado, nome, entrada = {}, agora = new Date()) {
  const eventos = [];
  const novo = { ...estado };
  const falha = (mensagem) => ({ estado, resultado: erro(mensagem), erro: true, eventos: [`${nome}: ${mensagem}`] });

  switch (nome) {
    case 'ver_cardapio': {
      const itens = cardapio
        .filter((i) => !entrada.categoria || i.categoria === entrada.categoria)
        .map(({ id, nome: n, categoria, descricao, preco }) => ({ id, nome: n, categoria, descricao, preco: reais(preco) }));
      return { estado, resultado: { itens }, eventos };
    }
    case 'adicionar_item': {
      const { item_id: id, quantidade: qtd } = entrada;
      if (!carrinho.item(id)) return falha(`item desconhecido: ${id}`);
      if (!Number.isInteger(qtd) || qtd < 1) return falha('quantidade precisa ser um número inteiro a partir de 1');
      if (carrinho.qtdNoCarrinho(estado.carrinho, id) + qtd > carrinho.QTD_MAX) {
        return falha(`o máximo é ${carrinho.QTD_MAX} unidades por item`);
      }
      novo.carrinho = carrinho.adicionar(estado.carrinho, id, qtd);
      eventos.push(`carrinho: +${qtd} ${id}`);
      const s = situacao(agora);
      const resultado = { carrinho: resumoCarrinho(novo.carrinho) };
      if (!s.aberta) resultado.aviso = `Loja fechada agora. Se fechar o pedido, ele fica agendado para a abertura (${s.abre.quando}).`;
      return { estado: novo, resultado, eventos };
    }
    case 'remover_item': {
      const { item_id: id, quantidade: qtd } = entrada;
      const atual = carrinho.qtdNoCarrinho(estado.carrinho, id);
      if (!atual) return falha(`${id} não está no carrinho`);
      if (qtd != null && (!Number.isInteger(qtd) || qtd < 1)) return falha('quantidade precisa ser um número inteiro a partir de 1');
      const sobra = qtd != null && qtd < atual ? atual - qtd : 0;
      novo.carrinho = carrinho.definir(estado.carrinho, id, sobra);
      eventos.push(`carrinho: -${atual - sobra} ${id}`);
      return { estado: novo, resultado: { carrinho: resumoCarrinho(novo.carrinho) }, eventos };
    }
    case 'ver_carrinho':
      return { estado, resultado: { carrinho: resumoCarrinho(estado.carrinho) }, eventos };
    case 'informar_horario_entrega': {
      const s = situacao(agora);
      return {
        estado,
        resultado: {
          agora_na_loja: formatarNaLoja(agora, { weekday: 'long', hour: '2-digit', minute: '2-digit' }),
          aberta_agora: s.aberta,
          ...(s.aberta ? { fecha_hoje_as: s.fecha } : { abre: s.abre.quando }),
          horarios: quadroDeHorarios,
          endereco: `${loja.endereco} · ${loja.cidade}, ${loja.uf}`,
          entrega: {
            cidade: entrega.cidade,
            prazo: `até ${entrega.prazoMinutos} min`,
            taxa: reais(entrega.taxa),
            gratis_a_partir_de: reais(entrega.gratisAPartirDe),
            pagamento_na_entrega: entrega.pagamentos,
          },
        },
        eventos,
      };
    }
    case 'fechar_pedido': {
      if (entrada.cliente_confirmou !== true) return falha('mostre o resumo e peça a confirmação do cliente antes de fechar');
      if (!estado.carrinho.length) return falha('o carrinho está vazio');
      const endereco = enderecoValido(String(entrada.endereco ?? ''));
      if (!endereco) return falha('o endereço precisa ter rua e número');
      if (!entrega.pagamentos.includes(entrada.pagamento)) return falha(`pagamento aceito: ${entrega.pagamentos.join(' ou ')}`);
      const s = situacao(agora);
      const pedido = criarPedido(estado.carrinho, { endereco, pagamento: entrada.pagamento, agendadoPara: s.aberta ? null : s.abre.em }, estado.pedidos, agora);
      novo.pedidos = [...estado.pedidos, pedido];
      novo.carrinho = [];
      eventos.push(`pedido #${pedido.numero} criado · ${reais(pedido.total)}`);
      return {
        estado: novo,
        resultado: {
          numero: pedido.numero,
          total: reais(pedido.total),
          endereco: pedido.endereco,
          pagamento: `${pedido.pagamento} (na entrega)`,
          ...(pedido.agendadoPara ? { agendado_para: quando(pedido.agendadoPara) } : { prazo: `até ${entrega.prazoMinutos} min` }),
          acompanhar: `o cliente pode pedir o status do pedido ${pedido.numero}`,
        },
        eventos,
      };
    }
    case 'consultar_pedido': {
      const pedido = acharPedido(String(entrada.numero ?? '').trim(), estado.pedidos);
      if (!pedido) {
        eventos.push(`consulta #${entrada.numero}: não encontrado`);
        return { estado, resultado: { encontrado: false, dica: 'o número tem 4 dígitos, como 1001' }, eventos };
      }
      const st = statusDoPedido(pedido, agora);
      eventos.push(`consulta #${pedido.numero}: ${st.id}`);
      return {
        estado,
        resultado: {
          encontrado: true,
          numero: pedido.numero,
          status: st.nome,
          itens: pedido.itens.map((i) => `${i.qtd}× ${i.nome}`),
          total: reais(pedido.total),
          pagamento: pedido.pagamento,
          endereco: pedido.endereco,
          ...(pedido.agendadoPara ? { agendado_para: quando(pedido.agendadoPara) } : pedido.criadoEm ? { feito_as: horaNaLoja(new Date(pedido.criadoEm)) } : {}),
        },
        eventos,
      };
    }
    case 'transferir_para_humano': {
      // Mesmo transbordo do modo demo: resumo no painel e atendente simulada.
      const r = responder({ ...estado, fechamento: null }, { texto: '', valor: 'humano' }, agora);
      const motivo = String(entrada.motivo ?? '').slice(0, 120) || 'cliente pediu atendente';
      const transbordo = { ...r.estado.transbordo, motivo: `IA: ${motivo}` };
      return {
        estado: { ...r.estado, transbordo },
        resultado: { transferido: true, atendente: ATENDENTE },
        eventos: r.eventos.map((e) => (e.startsWith('transbordo aberto') ? `transbordo aberto: IA: ${motivo}` : e)),
        // A IA escreve o aviso; daqui vêm só a entrada da atendente e a fala dela.
        respostas: r.respostas.filter((m) => m.de !== 'bot'),
      };
    }
    default:
      return falha(`ferramenta desconhecida: ${nome}`);
  }
}

// ---------- histórico ----------
// Corta o histórico no começo de uma fala do cliente, para nunca começar no meio de uma
// rodada de ferramentas. Quando corta, tira os blocos de raciocínio das rodadas antigas:
// eles ficam presos ao começo da conversa que deixou de ser enviado.
export function aparar(historico, max = MAX_HISTORICO) {
  if (historico.length <= max) return historico;
  const inicios = historico
    .map((m, i) => (m.role === 'user' && typeof m.content === 'string' ? i : -1))
    .filter((i) => i > 0);
  const corte = inicios.find((i) => historico.length - i <= max) ?? inicios.at(-1);
  if (corte == null) return historico;
  return historico.slice(corte).map((m) => (m.role === 'assistant' && Array.isArray(m.content)
    ? { ...m, content: m.content.filter((b) => b.type !== 'thinking' && b.type !== 'redacted_thinking') }
    : m));
}

// ---------- erros ----------
const MENSAGENS = {
  chave: 'A Anthropic não aceitou essa chave. Confira se colou a chave inteira.',
  credito: 'A conta dessa chave está sem crédito na Anthropic.',
  limite: 'Essa chave atingiu o limite de uso por minuto.',
  sobrecarga: 'O serviço da Anthropic está sobrecarregado agora.',
  rede: 'Não consegui falar com a Anthropic. A internet caiu?',
  permissao: 'Essa chave não tem permissão para usar o modelo.',
  outro: 'A Anthropic recusou o pedido.',
};

export class ErroIA extends Error {
  constructor(tipo, status = null) {
    super(`${MENSAGENS[tipo]}${status && tipo === 'outro' ? ` (erro ${status})` : ''}`);
    this.tipo = tipo;
    this.status = status;
  }
}

export function tipoDoErro(status, corpo) {
  const texto = `${corpo?.error?.type ?? ''} ${corpo?.error?.message ?? ''}`;
  if (status === 401) return 'chave';
  if (status === 402 || /credit|billing/i.test(texto)) return 'credito';
  if (status === 403 || status === 404) return 'permissao';
  if (status === 429) return 'limite';
  if (status === 529 || status >= 500) return 'sobrecarga';
  return 'outro';
}

async function chamarAPI(chave, corpo, buscar) {
  let r;
  try {
    r = await buscar(URL_API, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': chave,
        'anthropic-version': VERSAO_API,
        // Sem servidor nosso: a chamada sai do navegador com a chave do próprio visitante.
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify(corpo),
      // Conexão travada sem erro também volta para a demo, em vez de "digitando..." para sempre.
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw new ErroIA('rede');
  }
  let dados = null;
  try { dados = await r.json(); } catch { /* corpo vazio */ }
  if (!r.ok) throw new ErroIA(tipoDoErro(r.status, dados), r.status);
  return dados;
}

// O app desenha *negrito* do WhatsApp; se o modelo escapar para markdown, ajeita.
const paraWhatsApp = (texto) => texto
  .replace(/\*\*([^*\n]+)\*\*/g, '*$1*')
  .replace(/^#+\s*/gm, '')
  .trim();

// ---------- conversa ----------
// Uma fala do cliente: roda o loop de ferramentas e devolve o que o app mostra.
// Não altera o histórico recebido; em caso de erro, lança ErroIA e nada muda.
export async function conversarComIA(estado, historico, texto, { chave, agora = new Date(), buscar = fetch }) {
  let novo = { ...estado, fechamento: null, naoEntendi: 0, ultimas: [...estado.ultimas, texto].slice(-3) };
  const mensagens = [...aparar([...historico, { role: 'user', content: texto }])];
  const chamadas = [];
  const eventos = [];
  const textos = [];
  const extras = [];

  for (let rodada = 0; rodada < MAX_RODADAS; rodada++) {
    const r = await chamarAPI(chave, {
      model: MODELO,
      max_tokens: 1024,
      output_config: { effort: 'low' },
      system: SISTEMA,
      tools: FERRAMENTAS,
      messages: mensagens,
    }, buscar);
    mensagens.push({ role: 'assistant', content: r.content });
    r.content.filter((b) => b.type === 'text' && b.text.trim()).forEach((b) => textos.push(paraWhatsApp(b.text)));

    if (r.stop_reason === 'refusal') {
      eventos.push('IA recusou a mensagem');
      if (!textos.length) textos.push('Desculpe, não posso ajudar com isso. Posso ajudar com o cardápio ou com o seu pedido? 🙂');
      break;
    }
    if (r.stop_reason !== 'tool_use') {
      if (r.stop_reason === 'max_tokens') eventos.push('IA: resposta cortada pelo limite de tamanho');
      break;
    }

    const resultados = [];
    for (const uso of r.content.filter((b) => b.type === 'tool_use')) {
      const x = executarFerramenta(novo, uso.name, uso.input, agora);
      novo = x.estado;
      eventos.push(...x.eventos);
      if (x.respostas) extras.push(...x.respostas);
      chamadas.push({ nome: uso.name, entrada: uso.input, resultado: x.resultado, erro: Boolean(x.erro) });
      resultados.push({
        type: 'tool_result',
        tool_use_id: uso.id,
        content: JSON.stringify(x.resultado),
        ...(x.erro ? { is_error: true } : {}),
      });
    }
    // Todos os resultados numa única mensagem, como a API espera.
    mensagens.push({ role: 'user', content: resultados });
    if (rodada === MAX_RODADAS - 1) eventos.push('IA: limite de rodadas de ferramenta');
  }

  if (novo.passo !== 'humano') novo.passo = novo.carrinho.length ? 'escolhendo' : 'inicio';
  if (!textos.length && !extras.length) textos.push('Hmm, me perdi aqui 😅 Pode repetir de outro jeito?');
  return {
    estado: novo,
    historico: mensagens,
    respostas: [...textos.map((t) => ({ de: 'bot', texto: t })), ...extras],
    chamadas,
    eventos,
  };
}
