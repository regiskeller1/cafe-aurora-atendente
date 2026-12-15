// Motor do modo demo. Função pura: recebe o estado, a entrada e a hora, devolve o
// novo estado, as respostas e o que o painel "por trás do bot" deve mostrar.
import { loja, entrega, categorias, cardapio, reais } from './dados.js';
import { entender } from './entender.js';
import { normalizar } from './texto.js';
import { situacao, quadroDeHorarios, formatarNaLoja, horaNaLoja } from './horario.js';
import * as carrinho from './carrinho.js';
import { criarPedido, acharPedido, statusDoPedido } from './pedidos.js';

// `pedidos`: os que o visitante fechou neste navegador (o app guarda no localStorage).
export const estadoInicial = (pedidos = []) => ({
  passo: 'inicio', carrinho: [], naoEntendi: 0, sugestao: null,
  fechamento: null, pedidos, ultimas: [], transbordo: null,
});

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

// ---------- fechamento do pedido: endereço → pagamento → confirmação ----------
const PASSOS_DO_FECHAMENTO = ['endereco', 'pagamento', 'confirmar'];
const BOTOES_DO_FECHAMENTO = ['pag', 'confirmar', 'endereco', 'cancelar'];
const botaoCancelar = b('Cancelar', 'cancelar');
const exemploEndereco = 'Rua das Flores, 120';

const quandoAgendado = (iso) => formatarNaLoja(new Date(iso), { weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const pedirEndereco = (prefixo = '') => ({
  de: 'bot',
  texto: `${prefixo}Para onde entregamos? Mande a rua e o número, por exemplo: *${exemploEndereco}*.\n(Entregamos só em ${entrega.cidade}.)`,
  botoes: [botaoCancelar],
});
const pedirPagamento = () => ({
  de: 'bot',
  texto: 'Como prefere pagar na entrega?',
  botoes: [b('Pix', 'pag:pix'), b('Cartão na entrega', 'pag:cartao'), botaoCancelar],
});
const pedirConfirmacao = (novo) => {
  const f = novo.fechamento;
  const prazo = f.agendadoPara ? `🗓️ Agendado para ${quandoAgendado(f.agendadoPara)}` : `🛵 Chega em até ${entrega.prazoMinutos} min`;
  return {
    de: 'bot',
    texto: `Confere o pedido? 👇\n\n${textoResumo(novo.carrinho)}\n\n📍 ${f.endereco}\n💳 ${f.pagamento}\n${prazo}`,
    botoes: [b('Confirmar pedido', 'confirmar'), b('Alterar endereço', 'endereco'), botaoCancelar],
  };
};

export const enderecoValido = (texto) => {
  const limpo = texto.replace(/\s+/g, ' ').trim();
  return /[a-zà-ú]{3,}/i.test(limpo) && /\d/.test(limpo) && limpo.length <= 120 ? limpo : null;
};
const pagamentoDe = (e, n) => {
  if (e.arg === 'pix' || /\bpix\b/.test(n)) return entrega.pagamentos[0];
  if (e.arg === 'cartao' || /\b(cartao|credito|debito|maquininha)\b/.test(n)) return entrega.pagamentos[1];
  return null;
};

function comecarFechamento(novo, agora, eventos) {
  if (!novo.carrinho.length) return [respostaCarrinho([])];
  const s = situacao(agora);
  novo.fechamento = { endereco: null, pagamento: null, agendadoPara: s.aberta ? null : s.abre.em.toISOString() };
  novo.passo = 'endereco';
  eventos.push('fechamento: pedindo endereço');
  if (!s.aberta) eventos.push(`pedido será agendado: ${s.abre.quando}`);
  const aviso = s.aberta ? '' : `🌙 Estamos fechados agora, então seu pedido fica *agendado para ${s.abre.quando}*.\n\n`;
  return [pedirEndereco(aviso)];
}

// Tentativa inválida dentro do fechamento: repete o pedido e, na segunda, oferece atendente.
function insistir(estado, novo, eventos, resposta) {
  novo.naoEntendi = estado.naoEntendi + 1;
  eventos.push(`resposta inválida no passo ${novo.passo} (${novo.naoEntendi}ª vez)`);
  if (novo.naoEntendi >= 2) return [{ ...resposta, botoes: [...(resposta.botoes ?? []), b('Falar com atendente', 'humano')] }];
  return [resposta];
}

// Devolve as respostas se a mensagem pertence ao passo atual, ou null para seguir o fluxo normal.
function noFechamento(estado, novo, e, entrada, agora, eventos) {
  if (!PASSOS_DO_FECHAMENTO.includes(estado.passo)) return null;
  const n = normalizar(entrada.texto ?? '');
  const sair = () => { novo.passo = 'inicio'; novo.fechamento = null; return null; };
  if (entrada.valor && !BOTOES_DO_FECHAMENTO.includes(e.intencao)) return sair();
  if (e.intencao === 'humano' || e.intencao === 'limpar') return sair();

  const cancelou = e.intencao === 'cancelar' || (!e.itens.length && /\b(cancela|cancelar|desisto|deixa pra la|voltar)\b/.test(n));
  if (cancelou || (estado.passo === 'confirmar' && e.intencao === 'nao')) {
    novo.passo = 'inicio';
    novo.fechamento = null;
    eventos.push('fechamento cancelado');
    return [respostaCarrinho(novo.carrinho, 'Tudo bem, parei o fechamento. Seu carrinho continua aqui.')];
  }

  if (estado.passo === 'endereco') {
    const endereco = !entrada.valor && enderecoValido(entrada.texto ?? '');
    if (!endereco) return insistir(estado, novo, eventos, pedirEndereco(`Preciso da rua *e do número* 🙂\n`));
    novo.fechamento = { ...novo.fechamento, endereco };
    novo.passo = 'pagamento';
    eventos.push('fechamento: endereço anotado');
    return [pedirPagamento()];
  }

  if (estado.passo === 'pagamento') {
    const pagamento = pagamentoDe(e, n);
    if (!pagamento) return insistir(estado, novo, eventos, { ...pedirPagamento(), texto: 'Aceitamos *Pix* ou *cartão* na entrega. Qual prefere?' });
    novo.fechamento = { ...novo.fechamento, pagamento };
    novo.passo = 'confirmar';
    eventos.push(`fechamento: pagamento ${pagamento}`);
    return [pedirConfirmacao(novo)];
  }

  // passo 'confirmar'
  if (e.intencao === 'endereco') {
    novo.passo = 'endereco';
    return [pedirEndereco()];
  }
  if (!['confirmar', 'sim', 'finalizar'].includes(e.intencao)) {
    return insistir(estado, novo, eventos, { ...pedirConfirmacao(novo), texto: 'Posso confirmar o pedido?' });
  }
  const f = novo.fechamento;
  const pedido = criarPedido(novo.carrinho, { ...f, agendadoPara: f.agendadoPara && new Date(f.agendadoPara) }, novo.pedidos, agora);
  novo.pedidos = [...novo.pedidos, pedido];
  novo.carrinho = [];
  novo.fechamento = null;
  novo.passo = 'inicio';
  eventos.push(`pedido #${pedido.numero} criado · ${reais(pedido.total)}`);
  const prazo = pedido.agendadoPara
    ? `🗓️ Agendado para ${quandoAgendado(pedido.agendadoPara)}. Separamos tudo assim que abrirmos.`
    : `🛵 Chega em até ${entrega.prazoMinutos} min.`;
  return [{
    de: 'bot',
    texto: `Pedido *#${pedido.numero}* confirmado ✅\n${prazo}\nPagamento na entrega: ${pedido.pagamento}.\n\nPara acompanhar, mande *status ${pedido.numero}*.`,
    botoes: [b('Acompanhar pedido', `status:${pedido.numero}`), b('Ver cardápio', 'cardapio')],
  }];
}

// ---------- status do pedido ----------
function consultarStatus(novo, numero, agora, eventos) {
  const pedido = acharPedido(numero, novo.pedidos);
  if (!pedido) {
    novo.passo = 'status';
    eventos.push(`consulta #${numero}: não encontrado`);
    return [{ de: 'bot', texto: `Não encontrei o pedido *#${numero}* 🤔 Confira o número: ele tem 4 dígitos, como *1001*.`, botoes: [b('Falar com atendente', 'humano')] }];
  }
  novo.passo = 'inicio';
  const st = statusDoPedido(pedido, agora);
  eventos.push(`consulta #${pedido.numero}: ${st.id}`);
  const linhas = [
    `Pedido *#${pedido.numero}* · ${st.emoji} *${st.nome}*`,
    ...pedido.itens.map((i) => `${i.qtd}× ${i.nome}`),
    `Total: ${reais(pedido.total)} · ${pedido.pagamento}`,
    `📍 ${pedido.endereco}`,
  ];
  if (pedido.agendadoPara) linhas.push(`🗓️ Agendado para ${quandoAgendado(pedido.agendadoPara)}`);
  else if (pedido.criadoEm) linhas.push(`Feito às ${horaNaLoja(new Date(pedido.criadoEm))}`);
  if (!pedido.exemplo && st.id !== 'entregue') linhas.push('\n_Na demo o status anda a cada poucos minutos. Para adiantar, use "Simular horário" no painel._');
  return [{ de: 'bot', texto: linhas.join('\n'), botoes: [b('Atualizar status', `status:${pedido.numero}`), b('Ver cardápio', 'cardapio')] }];
}

function pedirNumero(novo) {
  novo.passo = 'status';
  return [{ de: 'bot', texto: 'Qual o número do pedido? Por exemplo: *1001*.' }];
}

// ---------- transbordo para atendente (simulada na demo) ----------
export const ATENDENTE = 'Júlia';
const botaoEncerrar = b('Encerrar atendimento', 'encerrar');

function transbordar(estado, novo, entrada, agora, eventos) {
  const motivo = estado.naoEntendi >= 2 ? 'o bot não entendeu 2 vezes seguidas' : 'cliente pediu atendente';
  const { linhas, total } = carrinho.totais(novo.carrinho);
  novo.transbordo = {
    situacao: 'com_atendente',
    motivo,
    abertoEm: agora.toISOString(),
    carrinho: linhas.map((l) => `${l.qtd}× ${l.nome}`),
    total,
    ultimas: estado.ultimas,
    jaRespondeu: false,
  };
  novo.passo = 'humano';
  novo.fechamento = null;
  eventos.push(`transbordo aberto: ${motivo}`, 'resumo enviado para a equipe', `${ATENDENTE} assumiu a conversa`);

  const contexto = linhas.length
    ? `Vi aqui que você está montando um pedido (${linhas.map((l) => `${l.qtd}× ${l.nome}`).join(', ')}).`
    : motivo.startsWith('o bot') ? 'Vi que a nossa assistente não conseguiu entender.' : 'Já estou com o resumo da conversa.';
  return [
    { de: 'bot', texto: 'Certo! Vou chamar uma pessoa da equipe. Já mandei o resumo da conversa, para você não precisar repetir nada 😉' },
    { de: 'sistema', texto: `${ATENDENTE} entrou na conversa`, atraso: 1200 },
    { de: 'atendente', autor: ATENDENTE, texto: `Oi! Aqui é a ${ATENDENTE}, do Café Aurora. ${contexto} Como posso ajudar?`, atraso: 900, botoes: [botaoEncerrar] },
  ];
}

function encerrarAtendimento(novo, eventos) {
  novo.transbordo = { ...novo.transbordo, situacao: 'encerrado' };
  novo.passo = 'inicio';
  eventos.push('atendimento encerrado: volta para o bot');
  return [
    { de: 'atendente', autor: ATENDENTE, texto: 'Por nada! Vou te devolver para a Aurora, nossa atendente virtual. Até mais! 👋' },
    { de: 'sistema', texto: `${ATENDENTE} saiu da conversa`, atraso: 700 },
    { de: 'bot', texto: 'Voltei! 😊 Posso ajudar com mais alguma coisa?', atraso: 700, botoes: menuPrincipal },
  ];
}

// Com a atendente, o bot não responde: a mensagem vai para ela.
function comAtendente(estado, novo, e, entrada, eventos) {
  const n = normalizar(entrada.texto ?? '');
  if (e.intencao === 'encerrar' || /\b(encerrar|encerra|voltar (pro|para o) bot|pode encerrar|tchau|so isso)\b/.test(n)) {
    return encerrarAtendimento(novo, eventos);
  }
  eventos.push(`mensagem encaminhada para ${ATENDENTE}`);
  if (estado.transbordo.jaRespondeu) return [{ de: 'sistema', texto: `Mensagem entregue para ${ATENDENTE}` }];
  novo.transbordo = { ...estado.transbordo, jaRespondeu: true };
  return [{
    de: 'atendente',
    autor: ATENDENTE,
    texto: 'Anotado! Nesta demonstração eu sou uma atendente simulada 🙂 No atendimento de verdade, sua mensagem chega para a equipe no WhatsApp da loja, já com o resumo que você vê no painel.',
    botoes: [botaoEncerrar],
  }];
}

// ---------- responder ----------
export function responder(estado, entrada, agora = new Date()) {
  const e = entender(entrada.texto, entrada.valor);
  const eventos = [];
  let novo = { ...estado, naoEntendi: 0, sugestao: null };
  if (entrada.texto && !entrada.valor) novo.ultimas = [...estado.ultimas, entrada.texto].slice(-3);

  if (estado.passo === 'humano') {
    return fim(novo, comAtendente(estado, novo, e, entrada, eventos), { ...e, intencao: 'com_atendente', confianca: null }, eventos);
  }

  const doFechamento = noFechamento(estado, novo, e, entrada, agora, eventos);
  if (doFechamento) {
    // No fechamento, o painel mostra o que a mensagem foi para o passo, não a palavra-chave solta.
    const doPasso = { endereco: 'informar_endereco', pagamento: 'informar_pagamento', confirmar: 'confirmar_pedido' }[estado.passo];
    const intencao = eventos.includes('fechamento cancelado') ? 'cancelar' : e.intencao === 'endereco' ? 'alterar_endereco' : doPasso;
    return fim(novo, doFechamento, { ...e, intencao }, eventos);
  }

  if (estado.passo === 'status') {
    novo.passo = 'inicio';
    const num = e.numero ?? e.arg ?? normalizar(entrada.texto ?? '').match(/\b(\d{4})\b/)?.[1];
    if (num) return fim(novo, consultarStatus(novo, num, agora, eventos), e, eventos);
  }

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
      respostas = comecarFechamento(novo, agora, eventos);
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
    case 'numero': {
      const num = e.numero ?? e.arg ?? novo.pedidos.at(-1)?.numero;
      respostas = num ? consultarStatus(novo, num, agora, eventos) : pedirNumero(novo);
      break;
    }
    case 'humano':
      respostas = transbordar(estado, novo, entrada, agora, eventos);
      break;
    // Botões antigos continuam clicáveis, como no WhatsApp: respostas para quando já passaram da hora.
    case 'encerrar':
      respostas = [{ de: 'bot', texto: 'O atendimento com a equipe já foi encerrado. Agora é comigo, a Aurora 😊 Posso ajudar?', botoes: menuPrincipal }];
      break;
    case 'confirmar':
    case 'pag':
    case 'endereco':
    case 'cancelar':
      eventos.push('botão de um fechamento que já terminou');
      respostas = [respostaCarrinho(novo.carrinho, 'Esse fechamento não está mais em andamento.')];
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

  return fim(novo, respostas, e, eventos);
}

function fim(novo, respostas, e, eventos) {
  if (novo.passo === 'inicio' || novo.passo === 'escolhendo') novo.passo = novo.carrinho.length ? 'escolhendo' : 'inicio';
  return { estado: novo, respostas, analise: { intencao: e.intencao, confianca: e.confianca }, eventos };
}
