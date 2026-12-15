// Entendimento do modo demo: palavras-chave + itens do cardápio, sem IA.
// Devolve { intencao, confianca, itens: [{ id, qtd }], qtdNova?, numero?, topicos?, categoria? }.
import { cardapio } from './dados.js';
import { normalizar, distancia, numero, NUMEROS } from './texto.js';

const tem = (re, n) => re.test(n);
const PALAVRA_NUM = `\\d+|${Object.keys(NUMEROS).join('|')}`;

const RE = {
  humano: /\b(atendente|humano|humana|pessoa|gerente|falar com alguem|atendimento humano)\b/,
  status: /\b(status|cade|chegou|rastre\w*|acompanhar|andamento|ja saiu)\b/,
  desconto: /\b(desconto|cupom|promocao|promo|mais barato|abatimento)\b/,
  remover: /\b(tira|tirar|retira|retirar|remove|remover|exclui|excluir|apaga|apagar|cancela|cancelar)\b/,
  limpar: /\b(tudo|carrinho|pedido|todos)\b/,
  colocar: /\b(coloca|colocar|adiciona|adicionar|acrescenta|inclui|incluir|poe|bota|quero|mais|manda|me ve)\b/,
  alterar: /\b(muda|mudar|altera|alterar|troca|trocar|deixa|coloca|colocar)\b/,
  preco: /\b(quanto custa|quanto e|quanto ta|quanto sai|preco|valor)\b/,
  carrinho: /\b(carrinho|meu pedido|ver pedido|o que eu pedi|resumo)\b/,
  finalizar: /\b(finalizar|finaliza|fechar|fecha o pedido|so isso|e so|pode fechar|confirmar|concluir|terminar)\b/,
  horario: /\b(horario|abre|abrem|aberto|abertos|aberta|fecha|fecham|fechado|funciona|funcionam|que horas|ate que horas)\b/,
  endereco: /\b(endereco|onde fica|onde voces ficam|onde e|localizacao|local|rua|mapa)\b/,
  entrega: /\b(entrega|entregam|entregar|taxa|frete|delivery|bairro|demora|quanto tempo|pagamento|pagar|pix|cartao)\b/,
  cardapio: /\b(cardapio|menu|opcoes|o que tem|o que voces tem|sabores|pedir|pedido|fazer pedido|comprar)\b/,
  cafes: /\b(cafe|cafes|bebida|bebidas|beber)\b/,
  comidas: /\b(comida|comidas|comer|salgado|salgados|doce|doces|lanche)\b/,
  saudacao: /^(oi+|ola|opa|bom dia|boa tarde|boa noite|e ai|eai|hey|alo)\b/,
  agradecer: /\b(obrigad\w*|brigad\w*|valeu|vlw|agradeco)\b/,
  sim: /^(sim|s|isso|pode|pode ser|claro|quero|ok|beleza|blz|confirmo|confirmar|isso mesmo|certo)$/,
  nao: /^(nao|n|nao quero|agora nao|nem|negativo)$/,
};

// Apelidos do mais longo para o mais curto, para "espresso tonica" ganhar de "espresso".
// Cada palavra aceita um "s" no fim: "croissants", "cappuccinos".
const APELIDOS = cardapio
  .flatMap((c) => c.apelidos.map((a) => ({ id: c.id, a })))
  .sort((x, y) => y.a.length - x.a.length)
  .map(({ id, a }) => ({ id, re: new RegExp(`\\b${a.split(' ').map((p) => `${p}s?`).join(' ')}\\b`, 'g') }));

const UMA_PALAVRA = cardapio.flatMap((c) => c.apelidos.filter((a) => !a.includes(' ') && a.length >= 5).map((a) => ({ id: c.id, a })));

// Acha os itens citados, na ordem do texto, com a quantidade escrita logo antes.
export function acharItens(n) {
  const achados = [];
  const livre = (ini, fim) => achados.every((x) => fim <= x.ini || ini >= x.fim);
  for (const { id, re } of APELIDOS) {
    for (const m of n.matchAll(re)) {
      const ini = m.index, fim = m.index + m[0].length;
      if (livre(ini, fim)) achados.push({ id, ini, fim, exato: true });
    }
  }
  // Um erro de digitação por palavra longa: "capucinno", "croisant".
  for (const m of n.matchAll(/[a-z]{5,}/g)) {
    const ini = m.index, fim = ini + m[0].length;
    if (!livre(ini, fim)) continue;
    const parecido = UMA_PALAVRA.find(({ a }) => distancia(m[0], a) <= (a.length >= 8 ? 2 : 1));
    if (parecido) achados.push({ id: parecido.id, ini, fim, exato: false });
  }
  achados.sort((x, y) => x.ini - y.ini);

  const lidos = achados.map((x, i) => {
    const antes = n.slice(i ? achados[i - 1].fim : 0, x.ini);
    const q = antes.match(new RegExp(`(?:^|\\s)(${PALAVRA_NUM})\\s*x?(?:\\s+(?:de|do|da|dos|das|o|a|os|as))?\\s*$`));
    return { id: x.id, qtd: q ? numero(q[1]) : 1, explicita: Boolean(q), exato: x.exato, ini: x.ini };
  });
  // O mesmo item citado duas vezes ("o cappuccino é bom? me vê um cappuccino") conta uma vez,
  // valendo a quantidade escrita, se houver.
  const porId = new Map();
  lidos.forEach((x) => {
    const antes = porId.get(x.id);
    if (!antes || (!antes.explicita && x.explicita)) porId.set(x.id, x);
  });
  return [...porId.values()];
}

export function entender(texto = '', valor) {
  if (valor) {
    // Botões: "add:mocha" põe item; "status:1043", "pag:pix" levam um argumento.
    const [acao, arg] = valor.split(':');
    if (acao === 'add') return { intencao: 'add', confianca: 1, itens: [{ id: arg, qtd: 1 }] };
    return { intencao: acao, confianca: 1, itens: [], ...(arg ? { arg } : {}) };
  }
  const n = normalizar(texto);
  const achados = acharItens(n);
  const itens = achados.map(({ id, qtd }) => ({ id, qtd }));
  const confianca = achados.length && achados.every((x) => x.exato) ? 0.9 : achados.length ? 0.7 : 0.85;
  const r = (intencao, extra = {}) => ({ intencao, confianca, itens, ...extra });

  const numPedido = n.match(/#?\b(\d{4,})\b/);
  if (!n) return { intencao: 'nao_entendi', confianca: 0, itens: [] };
  if (tem(RE.humano, n)) return r('humano');
  if (tem(RE.status, n) || (numPedido && /\bpedido\b/.test(n))) return r('status', { numero: numPedido?.[1] ?? null });
  if (tem(RE.desconto, n)) return r('desconto');

  if (itens.length) {
    if (tem(RE.remover, n)) {
      // "tira o cold brew e coloca um cappuccino": cada item segue o último verbo antes dele.
      const ultimo = (re, ate) => Math.max(-1, ...[...n.slice(0, ate).matchAll(new RegExp(re.source, 'g'))].map((m) => m.index));
      const marcados = achados.map(({ id, qtd, ini }) => ({ id, qtd, tirar: ultimo(RE.remover, ini) > ultimo(RE.colocar, ini) }));
      return r('remover', { itens: marcados });
    }
    if (tem(RE.alterar, n)) {
      const nova = n.match(new RegExp(`\\b(?:pra|para|por)\\s+(${PALAVRA_NUM})\\b`));
      if (itens.length >= 2 && /\bpor\b/.test(n)) return r('trocar');
      if (nova) return r('alterar', { qtdNova: numero(nova[1]) });
    }
    if (tem(RE.preco, n)) return r('preco');
    return r('adicionar');
  }

  if (tem(RE.remover, n) && tem(RE.limpar, n)) return r('limpar');
  if (tem(RE.carrinho, n) && !/\b(fazer|novo)\b/.test(n)) return r('carrinho');
  if (tem(RE.finalizar, n)) return r('finalizar');
  if (/^#?\d{4,}$/.test(n)) return r('numero', { numero: numPedido[1] });

  const topicos = ['horario', 'endereco', 'entrega'].filter((t) => tem(RE[t], n));
  if (topicos.length) return r('loja', { topicos });

  if (tem(RE.cafes, n) && !tem(RE.comidas, n)) return r('cardapio', { categoria: 'cafes' });
  if (tem(RE.comidas, n) && !tem(RE.cafes, n)) return r('cardapio', { categoria: 'comidas' });
  if (tem(RE.cardapio, n) || tem(RE.preco, n)) return r('cardapio');
  if (tem(RE.sim, n)) return r('sim');
  if (tem(RE.nao, n)) return r('nao');
  if (tem(RE.agradecer, n)) return r('agradecer');
  if (tem(RE.saudacao, n)) return r('saudacao');
  return { intencao: 'nao_entendi', confianca: 0, itens: [] };
}
