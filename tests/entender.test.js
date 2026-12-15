import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entender } from '../js/entender.js';

const casos = [
  ['quero dois pão de queijo e um cold brew', 'adicionar', [['pao-de-queijo', 2], ['cold-brew', 1]]],
  ['2 cappuccinos e 1 croissant', 'adicionar', [['cappuccino', 2], ['croissant', 1]]],
  ['me vê 3x espresso', 'adicionar', [['espresso', 3]]],
  ['um espresso tônica', 'adicionar', [['tonica', 1]]],
  ['quero um capucinno', 'adicionar', [['cappuccino', 1]]],
  ['um cappuccino sem açúcar', 'adicionar', [['cappuccino', 1]]],
  ['oi, quero uma fatia de bolo', 'adicionar', [['bolo', 1]]],
  ['tira o croissant', 'remover', [['croissant', 1]]],
  ['muda o cappuccino pra 2', 'alterar', [['cappuccino', 1]]],
  ['troca o espresso por um mocha', 'trocar', [['espresso', 1], ['mocha', 1]]],
  ['quanto custa o mocha?', 'preco', [['mocha', 1]]],
  ['cancela tudo', 'limpar', []],
  ['vocês estão abertos?', 'loja', []],
  ['onde fica?', 'loja', []],
  ['quanto é a entrega?', 'loja', []],
  ['entrega no meu bairro?', 'loja', []],
  ['quero ver o cardápio', 'cardapio', []],
  ['quais cafés vocês têm?', 'cardapio', []],
  ['ver meu pedido', 'carrinho', []],
  ['pode fechar', 'finalizar', []],
  ['status do pedido 1001', 'status', []],
  ['1043', 'numero', []],
  ['quero falar com um atendente', 'humano', []],
  ['me dá 50% de desconto', 'desconto', []],
  ['sim', 'sim', []],
  ['não', 'nao', []],
  ['valeu!', 'agradecer', []],
  ['bom dia', 'saudacao', []],
  ['asdfgh', 'nao_entendi', []],
  ['', 'nao_entendi', []],
];

for (const [frase, intencao, itens] of casos) {
  test(`"${frase}" → ${intencao}`, () => {
    const e = entender(frase);
    assert.equal(e.intencao, intencao);
    assert.deepEqual(e.itens.map((i) => [i.id, i.qtd]), itens);
  });
}

test('detalhes: tópicos, categoria, quantidade nova e número do pedido', () => {
  assert.deepEqual(entender('vocês estão abertos? onde fica?').topicos, ['horario', 'endereco']);
  assert.equal(entender('quais cafés vocês têm?').categoria, 'cafes');
  assert.equal(entender('muda o cappuccino pra 2').qtdNova, 2);
  assert.equal(entender('muda o cappuccino para três').qtdNova, 3);
  assert.equal(entender('status do pedido #1001').numero, '1001');
});

test('botão manda o valor e tem confiança total', () => {
  assert.deepEqual(entender('+ Mocha da manhã', 'add:mocha'), { intencao: 'add', confianca: 1, itens: [{ id: 'mocha', qtd: 1 }] });
});
