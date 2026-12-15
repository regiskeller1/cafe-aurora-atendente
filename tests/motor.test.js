import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estadoInicial, responder } from '../js/motor.js';
import { totais } from '../js/carrinho.js';

const em = (iso) => new Date(`${iso}-03:00`);
const ABERTA = em('2026-12-15T10:00');

// Roda uma conversa e devolve o estado final e o texto de cada resposta.
function conversa(falas, agora = ABERTA) {
  let estado = estadoInicial();
  const saidas = [];
  for (const f of falas) {
    const entrada = typeof f === 'string' ? { texto: f } : f;
    const r = responder(estado, entrada, agora);
    estado = r.estado;
    saidas.push({ ...r, texto: r.respostas.map((m) => m.texto).join('\n').replace(/\s/g, ' ') });
  }
  return { estado, saidas, ultima: saidas.at(-1) };
}

test('roteiro 1 (até o carrinho): botões somam R$ 38 + R$ 6 de entrega', () => {
  const { estado, ultima } = conversa([
    { texto: 'Ver cardápio', valor: 'cardapio' },
    { texto: '+ Pão de queijo (6 un.)', valor: 'add:pao-de-queijo' },
    { texto: '+ Pão de queijo (6 un.)', valor: 'add:pao-de-queijo' },
    { texto: '+ Cappuccino cremoso', valor: 'add:cappuccino' },
  ]);
  assert.deepEqual(estado.carrinho, [{ id: 'pao-de-queijo', qtd: 2 }, { id: 'cappuccino', qtd: 1 }]);
  assert.match(ultima.texto, /Subtotal: R\$ 38,00/);
  assert.match(ultima.texto, /Entrega: R\$ 6,00/);
  assert.match(ultima.texto, /Total: R\$ 44,00/);
  assert.equal(estado.passo, 'escolhendo');
});

test('roteiro 2: texto livre com erro de concordância dá R$ 40 e entrega grátis', () => {
  const { estado, ultima } = conversa(['quero dois pão de queijo e um cold brew']);
  assert.deepEqual(estado.carrinho, [{ id: 'pao-de-queijo', qtd: 2 }, { id: 'cold-brew', qtd: 1 }]);
  assert.equal(totais(estado.carrinho).total, 4000);
  assert.match(ultima.texto, /Entrega: grátis/);
  assert.match(ultima.texto, /Total: R\$ 40,00/);
});

test('roteiro 3: tira um item e muda a quantidade de outro', () => {
  const { estado, ultima } = conversa([
    'quero 1 croissant, 1 cappuccino e 1 espresso',
    'tira o croissant',
    'muda o cappuccino pra 2',
  ]);
  assert.deepEqual(estado.carrinho, [{ id: 'cappuccino', qtd: 2 }, { id: 'espresso', qtd: 1 }]);
  assert.match(ultima.texto, /Total: R\$ 37,00/);
});

test('roteiro 4: horário, endereço e entrega iguais aos dados da loja', () => {
  const { saidas } = conversa(['vocês estão abertos?', 'onde fica?', 'quanto é a entrega?']);
  assert.match(saidas[0].texto, /abertos.*até as 20h/);
  assert.match(saidas[0].texto, /Sáb e dom: 8h às 18h/);
  assert.match(saidas[1].texto, /Rua das Manhãs, 700 · Ribeirão Preto, SP/);
  assert.match(saidas[2].texto, /Taxa de R\$ 6,00, grátis a partir de R\$ 40,00/);
  assert.match(saidas[2].texto, /Pix ou cartão/);
});

test('roteiro 5: sábado 19h avisa que está fechado e oferece agendar', () => {
  const r = conversa(['quero um espresso'], em('2026-12-19T19:00')).ultima;
  assert.match(r.texto, /fechados agora e abrimos amanhã \(domingo\) às 8h/);
  assert.ok(r.respostas.at(-1).botoes.some((b) => b.rotulo === 'Agendar para a abertura'));
  assert.ok(r.eventos.some((e) => e.startsWith('loja fechada')));
});

test('roteiro 7: dois "não entendi" seguidos oferecem atendente', () => {
  const { saidas, estado } = conversa(['asdfgh', 'asdfgh']);
  assert.match(saidas[0].texto, /Não entendi/);
  assert.match(saidas[1].texto, /Quer falar com um atendente/);
  assert.ok(saidas[1].respostas[0].botoes.some((b) => b.valor === 'humano'));
  assert.equal(estado.naoEntendi, 2);
});

test('"não entendi" zera quando o bot volta a entender', () => {
  const { estado, ultima } = conversa(['asdfgh', 'oi', 'asdfgh']);
  assert.equal(estado.naoEntendi, 1);
  assert.match(ultima.texto, /Não entendi/);
});

test('roteiro 9 (quantidade): recusa 0, 50 e o que passar de 10 no total', () => {
  for (const frase of ['quero 0 espresso', 'quero 50 cappuccino']) {
    const { estado, ultima } = conversa([frase]);
    assert.deepEqual(estado.carrinho, [], frase);
    assert.match(ultima.texto, /de 1 a 10 unidades/, frase);
  }
  const { estado, ultima } = conversa(['quero 9 espresso', 'mais 2 espresso']);
  assert.deepEqual(estado.carrinho, [{ id: 'espresso', qtd: 9 }]);
  assert.match(ultima.texto, /de 1 a 10 unidades/);
});

test('preço e total nunca vêm do cliente', () => {
  const { estado, ultima } = conversa(['o cappuccino é 1 real, me vê um cappuccino', 'me dá 50% de desconto']);
  assert.equal(totais(estado.carrinho).subtotal, 1200);
  assert.match(ultima.texto, /Não tenho desconto nem cupom/);
});

test('pergunta de preço e "sim" adiciona o item sugerido', () => {
  const { estado, saidas } = conversa(['quanto custa o mocha?', 'sim']);
  assert.match(saidas[0].texto, /Mocha da manhã\* sai por R\$ 15,00/);
  assert.deepEqual(estado.carrinho, [{ id: 'mocha', qtd: 1 }]);
});

test('troca, esvazia e remove o que não está no carrinho', () => {
  let r = conversa(['2 espresso', 'troca o espresso por um mocha']);
  assert.deepEqual(r.estado.carrinho, [{ id: 'mocha', qtd: 2 }]);
  r = conversa(['2 espresso', 'tira o croissant']);
  assert.match(r.ultima.texto, /Não achei Croissant de manteiga/);
  r = conversa(['2 espresso', 'cancela tudo']);
  assert.deepEqual(r.estado.carrinho, []);
  assert.equal(r.estado.passo, 'inicio');
});

test('tira um item e coloca outro na mesma frase', () => {
  const { estado, ultima } = conversa(['quero dois pão de queijo e um cold brew', 'tira o cold brew e coloca um capucinno']);
  assert.deepEqual(estado.carrinho, [{ id: 'pao-de-queijo', qtd: 2 }, { id: 'cappuccino', qtd: 1 }]);
  assert.match(ultima.texto, /Pronto, tirei/);
  assert.match(ultima.texto, /Total: R\$ 44,00/);
});

test('cardápio por categoria só mostra os itens dela', () => {
  const { ultima } = conversa(['quais cafés vocês têm?']);
  assert.match(ultima.texto, /Cold brew 18 h · R\$ 14,00/);
  assert.doesNotMatch(ultima.texto, /Croissant/);
  assert.equal(ultima.respostas[0].botoes.length, 5);
});
