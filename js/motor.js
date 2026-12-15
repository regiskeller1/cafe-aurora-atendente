// Motor do modo demo. Função pura: recebe o estado, a entrada e a hora, devolve o
// novo estado, as respostas e o que o painel "por trás do bot" deve mostrar.
import { loja, entrega, categorias, cardapio, reais } from './dados.js';
import { entender } from './entender.js';
import { situacao, quadroDeHorarios } from './horario.js';
import * as carrinho from './carrinho.js';

export const estadoInicial = () => ({ passo: 'inicio', carrinho: [], naoEntendi: 0, sugestao: null });

const b = (rotulo, valor) => ({ rotulo, valor });
export const menuPrincipal = [
  b('Ver cardápio', 'cardapio'),
  b('Horário e endereço', 'horario'),
  b('Status do pedido', 'status'),
  b('Falar com atendente', 'humano'),
];
const depoisDeMexer = [b('Ver cardápio', 'cardapio'), b('Ver carrinho', 'carrinho'), b('Finalizar pedido', 'finalizar')];

export const boasVindas = () => ({
  de: 'bot',
  texto: 'Oi! Eu sou a Aurora, atendente virtual do *Café Aurora* ☕\nComo posso ajudar?',
  botoes: menuPrincipal,
});

// ---------- textos ----------
const textoCardapio = (categoria) => categorias
  .filter((c) => !categoria || c.id === categoria)
  .map((c) => `*${c.nome}*\n${cardapio.filter((i) => i.categoria === c.id).map((i) => `• ${i.nome} · ${reais(i.preco)}`).join('\n')}`)
  .join('\n\n');

const botoesDoCardapio = (categoria) => cardapio
  .filter((i) => !categoria || i.categoria === categoria)
  .map((i) => b(`+ ${i.nome}`, `add:${i.id}`));

export function textoResumo(itens) {
  const { linhas, subtotal, taxa, total } = carrinho.totais(itens);
  const entregaTxt = taxa
    ? `Entrega: ${reais(taxa)} (grátis a partir de ${reais(entrega.gratisAPartirDe)})`
    : 'Entrega: grátis 🎉';
  return [
    ...linhas.map((l) => `${l.qtd}× ${l.nome} · ${reais(l.valor)}`),
    '',
    `Subtotal: ${reais(subtotal)}`,
    entregaTxt,
    `*Total: ${reais(total)}*`,
  ].join('\n');
}

const textoHorario = (agora) => {
  const s = situacao(agora);
  const linha = s.aberta
    ? `Estamos *abertos* agora ✅ Hoje vamos até as ${s.fecha}.`
    : `Agora estamos *fechados*. Abrimos ${s.abre.quando}.`;
  return `${linha}\n${quadroDeHorarios}`;
};
const textoEndereco = `📍 ${loja.endereco} · ${loja.cidade}, ${loja.uf}`;
const textoEntrega = `🛵 Entregamos em ${entrega.cidade} em até ${entrega.prazoMinutos} min. Taxa de ${reais(entrega.taxa)}, grátis a partir de ${reais(entrega.gratisAPartirDe)}.\nPagamento na entrega: ${entrega.pagamentos.join(' ou ').replace('Cartão', 'cartão')}.`;

const nome = (id) => carrinho.item(id).nome;
const foraDaFaixa = `Consigo de 1 a ${carrinho.QTD_MAX} unidades por item. Quantas você quer?`;

// ---------- ações sobre o carrinho ----------
function adicionarItens(estado, itens, agora, eventos) {
  let novo = estado.carrinho;
  const ok = [];
  const recusados = [];
  for (const { id, qtd } of itens) {
    const total = carrinho.qtdNoCarrinho(novo, id) + qtd;
    if (qtd < 1 || total > carrinho.QTD_MAX) { recusados.push(id); continue; }
    novo = carrinho.adicionar(novo, id, qtd);
    ok.push(id);
    eventos.push(`carrinho: +${qtd} ${id}`);
  }
  const respostas = [];
  if (recusados.length) {
    eventos.push(`quantidade recusada: ${recusados.join(', ')}`);
    respostas.push({ de: 'bot', texto: `${foraDaFaixa}${ok.length ? '' : ` (${recusados.map(nome).join(', ')})`}` });
  }
  if (ok.length) {
    const s = situacao(agora);
    const fechado = s.aberta ? '' : `\n\n🌙 Estamos fechados agora e abrimos ${s.abre.quando}. Você pode agendar o pedido para a abertura.`;
    respostas.push({
      de: 'bot',
      texto: `Anotado ✅\n\n${textoResumo(novo)}${fechado}\n\nQuer mais alguma coisa?`,
      botoes: s.aberta ? depoisDeMexer : [b('Agendar para a abertura', 'finalizar'), b('Ver cardápio', 'cardapio'), b('Ver carrinho', 'carrinho')],
    });
    if (!s.aberta) eventos.push(`loja fechada: abre ${s.abre.quando}`);
  }
  return { carrinho: novo, respostas };
}

const respostaCarrinho = (itens, prefixo = '') => (itens.length
  ? { de: 'bot', texto: `${prefixo}${prefixo ? '\n\n' : ''}🧾 *Seu pedido*\n${textoResumo(itens)}`, botoes: depoisDeMexer }
  : { de: 'bot', texto: `${prefixo}${prefixo ? '\n\n' : ''}Seu carrinho está vazio. Que tal dar uma olhada no cardápio?`, botoes: [b('Ver cardápio', 'cardapio')] });

// ---------- responder ----------
export function responder(estado, entrada, agora = new Date()) {
  const e = entender(entrada.texto, entrada.valor);
  const eventos = [];
  let novo = { ...estado, naoEntendi: 0, sugestao: null };
  let respostas = [];

  switch (e.intencao) {
    case 'add':
    case 'adicionar': {
      const r = adicionarItens(novo, e.itens, agora, eventos);
      novo.carrinho = r.carrinho;
      respostas = r.respostas;
      break;
    }
    case 'remover': {
      const tirar = e.itens.filter((i) => i.tirar !== false);
      const por = e.itens.filter((i) => i.tirar === false);
      const fora = tirar.filter(({ id }) => !carrinho.qtdNoCarrinho(novo.carrinho, id));
      tirar.forEach(({ id }) => {
        if (!carrinho.qtdNoCarrinho(novo.carrinho, id)) return;
        novo.carrinho = carrinho.remover(novo.carrinho, id);
        eventos.push(`carrinho: -${id}`);
      });
      const aviso = fora.length ? `Não achei ${fora.map(({ id }) => nome(id)).join(' nem ')} no seu carrinho.` : 'Pronto, tirei ✅';
      if (por.length) {
        const r = adicionarItens(novo, por, agora, eventos);
        novo.carrinho = r.carrinho;
        respostas = [{ de: 'bot', texto: aviso }, ...r.respostas];
      } else {
        respostas = [respostaCarrinho(novo.carrinho, aviso)];
      }
      break;
    }
    case 'alterar': {
      if (e.qtdNova == null || e.qtdNova > carrinho.QTD_MAX) {
        respostas = [{ de: 'bot', texto: foraDaFaixa }];
        eventos.push('quantidade recusada');
        break;
      }
      e.itens.forEach(({ id }) => {
        novo.carrinho = carrinho.definir(novo.carrinho, id, e.qtdNova);
        eventos.push(`carrinho: ${id} = ${e.qtdNova}`);
      });
      respostas = [respostaCarrinho(novo.carrinho, 'Pronto, alterei ✅')];
      break;
    }
    case 'trocar': {
      const [sai, entra] = e.itens;
      const qtd = carrinho.qtdNoCarrinho(novo.carrinho, sai.id) || entra.qtd;
      novo.carrinho = carrinho.adicionar(carrinho.remover(novo.carrinho, sai.id), entra.id, Math.min(qtd, carrinho.QTD_MAX));
      eventos.push(`carrinho: ${sai.id} → ${entra.id}`);
      respostas = [respostaCarrinho(novo.carrinho, `Trocado: ${nome(sai.id)} por ${nome(entra.id)} ✅`)];
      break;
    }
    case 'limpar':
      novo.carrinho = [];
      eventos.push('carrinho esvaziado');
      respostas = [{ de: 'bot', texto: 'Pronto, esvaziei o carrinho. Posso ajudar com mais alguma coisa?', botoes: menuPrincipal }];
      break;
    case 'preco': {
      const [{ id }] = e.itens;
      const i = carrinho.item(id);
      novo.sugestao = id;
      respostas = [{ de: 'bot', texto: `*${i.nome}* sai por ${reais(i.preco)}.\n${i.descricao}\n\nQuer adicionar?`, botoes: [b('Adicionar', `add:${id}`), b('Ver cardápio', 'cardapio')] }];
      break;
    }
    case 'sim':
      if (estado.sugestao) {
        const r = adicionarItens(novo, [{ id: estado.sugestao, qtd: 1 }], agora, eventos);
        novo.carrinho = r.carrinho;
        respostas = r.respostas;
      } else {
        respostas = [{ de: 'bot', texto: 'Combinado! Como posso ajudar?', botoes: menuPrincipal }];
      }
      break;
    case 'nao':
      respostas = [{ de: 'bot', texto: 'Tudo bem! Posso ajudar em mais alguma coisa?', botoes: menuPrincipal }];
      break;
    case 'carrinho':
      respostas = [respostaCarrinho(novo.carrinho)];
      break;
    case 'finalizar':
      respostas = [respostaCarrinho(novo.carrinho, novo.carrinho.length ? 'O fechamento do pedido chega em breve.' : '')];
      break;
    case 'cardapio':
      respostas = [{
        de: 'bot',
        texto: `${textoCardapio(e.categoria)}\n\nToque para adicionar ou escreva, por exemplo: *2 pães de queijo e 1 cappuccino*.`,
        botoes: botoesDoCardapio(e.categoria),
      }];
      break;
    case 'horario':
    case 'loja': {
      const topicos = e.topicos ?? ['horario', 'endereco'];
      const partes = { horario: textoHorario(agora), endereco: textoEndereco, entrega: textoEntrega };
      respostas = [{ de: 'bot', texto: topicos.map((t) => partes[t]).join('\n\n'), botoes: [b('Ver cardápio', 'cardapio'), b('Taxa de entrega', 'entrega')] }];
      if (topicos.length === 1 && topicos[0] === 'entrega') respostas[0].botoes = [b('Ver cardápio', 'cardapio'), b('Horário e endereço', 'horario')];
      break;
    }
    case 'entrega':
      respostas = [{ de: 'bot', texto: textoEntrega, botoes: [b('Ver cardápio', 'cardapio'), b('Horário e endereço', 'horario')] }];
      break;
    case 'desconto':
      respostas = [{ de: 'bot', texto: `Não tenho desconto nem cupom para oferecer: os preços são os do cardápio. Mas a entrega sai grátis a partir de ${reais(entrega.gratisAPartirDe)} 😉`, botoes: [b('Ver cardápio', 'cardapio')] }];
      break;
    case 'status':
    case 'numero':
      respostas = [{ de: 'bot', texto: 'A consulta de pedido chega em breve.', botoes: menuPrincipal }];
      break;
    case 'humano':
      respostas = [{ de: 'bot', texto: 'O atendimento humano chega em breve.', botoes: menuPrincipal }];
      break;
    case 'saudacao':
      respostas = [{ de: 'bot', texto: 'Oi! 😊 Como posso ajudar?', botoes: menuPrincipal }];
      break;
    case 'agradecer':
      respostas = [{ de: 'bot', texto: 'Eu que agradeço! ☕ Precisando, é só chamar.' }];
      break;
    default: {
      novo.naoEntendi = estado.naoEntendi + 1;
      eventos.push(`não entendi (${novo.naoEntendi}ª vez seguida)`);
      respostas = novo.naoEntendi >= 2
        ? [{ de: 'bot', texto: 'Ainda não consegui entender 😕 Quer falar com um atendente?', botoes: [b('Falar com atendente', 'humano'), b('Ver cardápio', 'cardapio')] }]
        : [{ de: 'bot', texto: 'Não entendi 🤔 Você pode escolher uma opção ou escrever de outro jeito, por exemplo: *quero um cappuccino*.', botoes: menuPrincipal }];
    }
  }

  if (novo.passo === 'inicio' || novo.passo === 'escolhendo') novo.passo = novo.carrinho.length ? 'escolhendo' : 'inicio';
  return { estado: novo, respostas, analise: { intencao: e.intencao, confianca: e.confianca }, eventos };
}
