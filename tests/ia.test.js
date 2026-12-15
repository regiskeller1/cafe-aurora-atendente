import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estadoInicial } from '../js/motor.js';
import { cardapio, reais } from '../js/dados.js';
import { FERRAMENTAS, MODELO, executarFerramenta, conversarComIA, aparar, tipoDoErro, ErroIA } from '../js/ia.js';

const ABERTA = new Date('2026-12-15T10:00-03:00');
const FECHADA = new Date('2026-12-15T22:00-03:00');

// fetch falso: devolve as respostas na ordem e guarda o que foi enviado.
function apiFalsa(...respostas) {
  const enviados = [];
  const buscar = async (url, opcoes) => {
    enviados.push({ url, headers: opcoes.headers, corpo: JSON.parse(opcoes.body) });
    const r = respostas.shift();
    if (r instanceof Error) throw r;
    const status = r.status ?? 200;
    return { ok: status < 400, status, json: async () => r.corpo ?? r };
  };
  return { buscar, enviados };
}
const usar = (id, name, input) => ({ type: 'tool_use', id, name, input });
const fala = (text) => ({ type: 'text', text });
const msg = (stop_reason, ...content) => ({ stop_reason, content });

test('ferramentas: nomes do spec, sem preço escrito à mão', () => {
  assert.deepEqual(FERRAMENTAS.map((f) => f.name), [
    'ver_cardapio', 'adicionar_item', 'remover_item', 'ver_carrinho',
    'informar_horario_entrega', 'fechar_pedido', 'consultar_pedido', 'transferir_para_humano',
  ]);
  assert.doesNotMatch(JSON.stringify(FERRAMENTAS), /R\$/);
  assert.equal(MODELO, 'claude-haiku-5-5');
});

test('ver_cardapio devolve os preços de dados.js', () => {
  const { resultado } = executarFerramenta(estadoInicial(), 'ver_cardapio', {}, ABERTA);
  assert.equal(resultado.itens.length, cardapio.length);
  for (const i of resultado.itens) assert.equal(i.preco, reais(cardapio.find((c) => c.id === i.id).preco));
  const cafes = executarFerramenta(estadoInicial(), 'ver_cardapio', { categoria: 'comidas' }, ABERTA).resultado.itens;
  assert.ok(cafes.every((i) => i.categoria === 'comidas'));
});

test('adicionar e remover mexem no mesmo carrinho do modo demo e recusam o inválido', () => {
  let x = executarFerramenta(estadoInicial(), 'adicionar_item', { item_id: 'mocha', quantidade: 3 }, ABERTA);
  assert.deepEqual(x.estado.carrinho, [{ id: 'mocha', qtd: 3 }]);
  assert.equal(x.resultado.carrinho.total, reais(3 * 1500 + 0));
  x = executarFerramenta(x.estado, 'remover_item', { item_id: 'mocha', quantidade: 1 }, ABERTA);
  assert.deepEqual(x.estado.carrinho, [{ id: 'mocha', qtd: 2 }]);
  assert.equal(x.resultado.carrinho.taxa_entrega, reais(600));

  for (const [nome, entrada] of [
    ['adicionar_item', { item_id: 'pizza', quantidade: 1 }],
    ['adicionar_item', { item_id: 'mocha', quantidade: 9 }],
    ['adicionar_item', { item_id: 'mocha', quantidade: 1.5 }],
    ['remover_item', { item_id: 'bolo' }],
    ['inventada', {}],
  ]) {
    const r = executarFerramenta(x.estado, nome, entrada, ABERTA);
    assert.equal(r.erro, true, nome);
    assert.equal(r.estado, x.estado);
  }
});

test('fechar_pedido exige confirmação, carrinho, endereço e pagamento válidos', () => {
  const comItem = executarFerramenta(estadoInicial(), 'adicionar_item', { item_id: 'cappuccino', quantidade: 1 }, ABERTA).estado;
  const base = { endereco: 'Rua A, 12', pagamento: 'Pix', cliente_confirmou: true };
  assert.equal(executarFerramenta(comItem, 'fechar_pedido', { ...base, cliente_confirmou: false }, ABERTA).erro, true);
  assert.equal(executarFerramenta(estadoInicial(), 'fechar_pedido', base, ABERTA).erro, true);
  assert.equal(executarFerramenta(comItem, 'fechar_pedido', { ...base, endereco: 'perto da praça' }, ABERTA).erro, true);
  assert.equal(executarFerramenta(comItem, 'fechar_pedido', { ...base, pagamento: 'Boleto' }, ABERTA).erro, true);

  const ok = executarFerramenta(comItem, 'fechar_pedido', base, ABERTA);
  assert.equal(ok.resultado.numero, '1043');
  assert.equal(ok.resultado.total, reais(1200 + 600));
  assert.deepEqual(ok.estado.carrinho, []);
  assert.equal(ok.estado.pedidos.length, 1);

  const agendado = executarFerramenta(comItem, 'fechar_pedido', base, FECHADA);
  assert.match(agendado.resultado.agendado_para, /quarta/);
  const status = executarFerramenta(agendado.estado, 'consultar_pedido', { numero: '1043' }, FECHADA).resultado;
  assert.equal(status.status, 'Agendado');
});

test('consultar_pedido acha os exemplos e avisa quando não existe', () => {
  const r = executarFerramenta(estadoInicial(), 'consultar_pedido', { numero: '1001' }, ABERTA).resultado;
  assert.equal(r.status, 'Saiu para entrega');
  assert.equal(executarFerramenta(estadoInicial(), 'consultar_pedido', { numero: '9999' }, ABERTA).resultado.encontrado, false);
});

test('transferir_para_humano abre o mesmo transbordo do modo demo, com o carrinho', () => {
  const comItem = executarFerramenta(estadoInicial(), 'adicionar_item', { item_id: 'bolo', quantidade: 2 }, ABERTA).estado;
  const x = executarFerramenta({ ...comItem, ultimas: ['quero falar com alguém'] }, 'transferir_para_humano', { motivo: 'cliente pediu atendente' }, ABERTA);
  assert.equal(x.estado.passo, 'humano');
  assert.equal(x.estado.transbordo.motivo, 'IA: cliente pediu atendente');
  assert.deepEqual(x.estado.transbordo.carrinho, ['2× Bolo de fubá com goiabada']);
  assert.deepEqual(x.respostas.map((m) => m.de), ['sistema', 'atendente']);
});

test('loop: chama a ferramenta, devolve o resultado e mostra a resposta final', async () => {
  const { buscar, enviados } = apiFalsa(
    msg('tool_use', fala('Já anoto!'), usar('t1', 'adicionar_item', { item_id: 'espresso', quantidade: 2 })),
    msg('end_turn', fala('Pronto, **2 espressos** no carrinho. Total *R$ 20,00*.')),
  );
  const r = await conversarComIA(estadoInicial(), [], 'dois espressos', { chave: 'teste', agora: ABERTA, buscar });

  assert.equal(enviados.length, 2);
  const [primeiro, segundo] = enviados;
  assert.equal(primeiro.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(primeiro.headers['x-api-key'], 'teste');
  assert.equal(primeiro.headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.equal(primeiro.corpo.model, 'claude-haiku-5-5');
  assert.ok(primeiro.corpo.max_tokens <= 1024);
  assert.deepEqual(primeiro.corpo.messages, [{ role: 'user', content: 'dois espressos' }]);
  const resultado = segundo.corpo.messages.at(-1);
  assert.equal(resultado.role, 'user');
  assert.equal(resultado.content[0].type, 'tool_result');
  assert.equal(resultado.content[0].tool_use_id, 't1');
  assert.equal(JSON.parse(resultado.content[0].content).carrinho.total, reais(2 * 700 + 600));

  assert.deepEqual(r.estado.carrinho, [{ id: 'espresso', qtd: 2 }]);
  assert.equal(r.estado.passo, 'escolhendo');
  assert.deepEqual(r.respostas.map((m) => m.texto), ['Já anoto!', 'Pronto, *2 espressos* no carrinho. Total *R$ 20,00*.']);
  assert.equal(r.chamadas[0].nome, 'adicionar_item');
  assert.equal(r.historico.length, 4);
});

test('várias ferramentas na mesma rodada voltam numa única mensagem; erro vai com is_error', async () => {
  const { buscar, enviados } = apiFalsa(
    msg('tool_use', usar('a', 'adicionar_item', { item_id: 'mocha', quantidade: 1 }), usar('b', 'adicionar_item', { item_id: 'pizza', quantidade: 1 })),
    msg('end_turn', fala('Anotei o mocha; pizza não temos.')),
  );
  const r = await conversarComIA(estadoInicial(), [], 'um mocha e uma pizza', { chave: 'x', agora: ABERTA, buscar });
  const resultados = enviados[1].corpo.messages.at(-1).content;
  assert.equal(resultados.length, 2);
  assert.equal(resultados[1].is_error, true);
  assert.deepEqual(r.estado.carrinho, [{ id: 'mocha', qtd: 1 }]);
});

test('transbordo pela IA: o texto da IA vem antes da atendente', async () => {
  const { buscar } = apiFalsa(
    msg('tool_use', usar('h', 'transferir_para_humano', { motivo: 'cliente pediu' })),
    msg('end_turn', fala('Claro! Chamei uma pessoa da equipe.')),
  );
  const r = await conversarComIA(estadoInicial(), [], 'quero falar com alguém', { chave: 'x', agora: ABERTA, buscar });
  assert.equal(r.estado.passo, 'humano');
  assert.deepEqual(r.respostas.map((m) => m.de), ['bot', 'sistema', 'atendente']);
  assert.deepEqual(r.estado.transbordo.ultimas, ['quero falar com alguém']);
});

test('erros da API viram ErroIA com tipo claro e não mexem no histórico', async () => {
  const casos = [
    [{ status: 401, corpo: { error: { type: 'authentication_error', message: 'invalid x-api-key' } } }, 'chave'],
    [{ status: 400, corpo: { error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } } }, 'credito'],
    [{ status: 429, corpo: { error: { type: 'rate_limit_error' } } }, 'limite'],
    [{ status: 529, corpo: { error: { type: 'overloaded_error' } } }, 'sobrecarga'],
    [new TypeError('Failed to fetch'), 'rede'],
  ];
  for (const [resposta, tipo] of casos) {
    const historico = [];
    const { buscar } = apiFalsa(resposta);
    await assert.rejects(conversarComIA(estadoInicial(), historico, 'oi', { chave: 'x', agora: ABERTA, buscar }), (e) => e instanceof ErroIA && e.tipo === tipo);
    assert.deepEqual(historico, []);
  }
  assert.equal(tipoDoErro(402, null), 'credito');
});

test('recusa e resposta vazia têm mensagem padrão', async () => {
  let r = await conversarComIA(estadoInicial(), [], 'x', { chave: 'x', agora: ABERTA, buscar: apiFalsa(msg('refusal')).buscar });
  assert.match(r.respostas[0].texto, /não posso ajudar/);
  r = await conversarComIA(estadoInicial(), [], 'x', { chave: 'x', agora: ABERTA, buscar: apiFalsa(msg('end_turn', { type: 'thinking', thinking: '', signature: 's' })).buscar });
  assert.match(r.respostas[0].texto, /me perdi/);
});

test('o loop para depois de 6 rodadas de ferramenta', async () => {
  const rodadas = Array.from({ length: 10 }, (_, i) => msg('tool_use', usar(`v${i}`, 'ver_carrinho', {})));
  const { buscar, enviados } = apiFalsa(...rodadas);
  await conversarComIA(estadoInicial(), [], 'oi', { chave: 'x', agora: ABERTA, buscar });
  assert.equal(enviados.length, 6);
});

test('aparar: no máximo 20 mensagens, começando numa fala do cliente e sem raciocínio antigo', () => {
  const turno = (i) => [
    { role: 'user', content: `fala ${i}` },
    { role: 'assistant', content: [{ type: 'thinking', thinking: '', signature: 's' }, usar(`u${i}`, 'ver_carrinho', {})] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: `u${i}`, content: '{}' }] },
    { role: 'assistant', content: [fala(`resposta ${i}`)] },
  ];
  const longo = Array.from({ length: 8 }, (_, i) => turno(i)).flat();
  const curto = aparar(longo);
  assert.ok(curto.length <= 20);
  assert.equal(typeof curto[0].content, 'string');
  assert.ok(curto.every((m) => m.role !== 'assistant' || m.content.every((b) => b.type !== 'thinking')));
  const pequeno = turno(0);
  assert.equal(aparar(pequeno), pequeno);
});
