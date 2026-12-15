// Café Aurora · Atendente: interface do chat e do painel "por trás do bot".
// A lógica da conversa mora em motor.js; aqui só desenha e liga os eventos.
import { loja, reais } from './dados.js';
import { totais } from './carrinho.js';
import { estadoInicial, boasVindas, responder, ATENDENTE } from './motor.js';
import { conversarComIA, ErroIA, MODELO } from './ia.js';

const semMovimento = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esperar = (ms) => new Promise((r) => setTimeout(r, semMovimento ? 0 : ms));

const lista = $('[data-mensagens]');
const form = $('[data-form]');
const campo = $('#mensagem');
const status = $('[data-status]');

let estado = estadoInicial();
let ocupado = false;
let modo = 'demo';
let historicoIA = [];

// ---------- relógio (o simulado anda junto com o real) ----------
// Brasil sem horário de verão desde 2019: a loja está sempre em -03:00.
let deslocamento = 0;
const agora = () => new Date(Date.now() + deslocamento);
const naLoja = (d, opcoes) => d.toLocaleString('pt-BR', { timeZone: loja.fuso, ...opcoes });
const hora = (d) => naLoja(d, { hour: '2-digit', minute: '2-digit' });
const valorDoCampo = (d) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: loja.fuso, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};

const relogio = $('[data-relogio]');
const relogioInfo = $('[data-relogio-info]');
const mostrarRelogio = () => {
  relogio.value = valorDoCampo(agora());
  relogioInfo.textContent = deslocamento
    ? `Simulando ${naLoja(agora(), { weekday: 'long', hour: '2-digit', minute: '2-digit' })} na loja.`
    : 'Usando o horário real da loja.';
};
relogio.addEventListener('change', () => {
  if (!relogio.value) return;
  deslocamento = new Date(`${relogio.value}:00-03:00`).getTime() - Date.now();
  mostrarRelogio();
  registrar(`relógio simulado: ${naLoja(agora(), { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`);
});
$('[data-relogio-agora]').addEventListener('click', () => {
  deslocamento = 0;
  mostrarRelogio();
  registrar('relógio real');
});

// ---------- mensagens ----------
// *negrito* e _itálico_ como no WhatsApp, sem innerHTML: o texto do cliente nunca vira HTML.
const formatar = (el, texto) => {
  texto.split(/(\*[^*\n]+\*|\b_[^_\n]+_\b)/).forEach((parte) => {
    const marca = /^\*[^*\n]+\*$/.test(parte) ? 'strong' : /^_[^_\n]+_$/.test(parte) ? 'em' : null;
    if (marca) {
      const b = document.createElement(marca);
      b.textContent = parte.slice(1, -1);
      el.append(b);
    } else if (parte) {
      el.append(parte);
    }
  });
};

const tique = '<svg viewBox="0 0 16 11" aria-hidden="true"><path fill="currentColor" d="M11.1.7 5.3 7.4 2.9 5.1 2 6l3.4 3.3L12 1.6zm3 0L8.3 7.4l-.6-.6-.9.9 1.5 1.5L15 1.6z"/></svg>';

const rolar = () => lista.scrollTo({ top: lista.scrollHeight, behavior: semMovimento ? 'auto' : 'smooth' });

function mostrar(msg) {
  const li = document.createElement('li');
  if (msg.de === 'sistema') {
    li.className = 'msg-sistema';
    li.textContent = msg.texto;
    lista.append(li);
    rolar();
    return;
  }
  li.className = `msg msg-${msg.de}`;
  if (msg.de === 'atendente') {
    const autor = document.createElement('span');
    autor.className = 'msg-autor';
    autor.textContent = msg.autor || 'Atendente';
    li.append(autor);
  }
  const corpo = document.createElement('span');
  formatar(corpo, msg.texto);
  li.append(corpo);
  const meta = document.createElement('span');
  meta.className = 'msg-meta';
  meta.innerHTML = `<time>${hora(agora())}</time>${msg.de === 'cliente' ? tique : ''}`;
  if (msg.de === 'cliente') li.setAttribute('aria-label', `Você: ${msg.texto}`);
  li.append(meta);
  lista.append(li);

  if (msg.botoes?.length) {
    const grupo = document.createElement('li');
    grupo.className = 'respostas';
    msg.botoes.forEach((b) => {
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.textContent = b.rotulo;
      botao.addEventListener('click', () => {
        if (ocupado) return;
        $$('button', grupo).forEach((x) => { x.disabled = true; });
        enviar(b.rotulo, b.valor);
      });
      grupo.append(botao);
    });
    lista.append(grupo);
  }
  rolar();
}

function digitando(ligado) {
  const comAtendente = estado.passo === 'humano';
  status.textContent = ligado ? 'digitando...' : comAtendente ? `${ATENDENTE} (atendente) está na conversa` : 'online';
  $('.digitando', lista)?.remove();
  if (!ligado) return;
  const li = document.createElement('li');
  li.className = 'digitando';
  li.setAttribute('aria-hidden', 'true');
  li.innerHTML = '<span></span><span></span><span></span>';
  lista.append(li);
  rolar();
}

async function enviar(texto, valor) {
  ocupado = true;
  mostrar({ de: 'cliente', texto });
  await esperar(350);
  $$('.msg-cliente:not(.lida)', lista).forEach((m) => m.classList.add('lida'));
  digitando(true);
  try {
    // Com a atendente, quem responde é sempre o motor (a atendente é simulada nos dois modos).
    const r = modo === 'ia' && estado.passo !== 'humano'
      ? await responderComIA(texto)
      : responder(estado, { texto, valor }, agora());
    await esperar(500);
    if (r.estado.pedidos !== estado.pedidos) guardarPedidos(r.estado.pedidos);
    estado = r.estado;
    r.eventos.forEach(registrar);
    atualizarPainel(r.analise);
    for (const [i, msg] of r.respostas.entries()) {
      if (i) {
        if (msg.de !== 'sistema') digitando(true);
        await esperar(msg.atraso ?? 450);
      }
      digitando(false);
      mostrar(msg);
    }
  } finally {
    digitando(false);
    ocupado = false;
  }
}

// ---------- modo IA ----------
const CHAVE_IA = 'cafe-aurora:chave';
const lerChave = () => { try { return sessionStorage.getItem(CHAVE_IA) ?? ''; } catch { return ''; } };
const formChave = $('[data-chave-form]');
const campoChave = $('[data-chave]');
const chaveInfo = $('[data-chave-info]');
const radios = $$('input[name="modo"]');

async function responderComIA(texto) {
  try {
    const x = await conversarComIA(estado, historicoIA, texto, { chave: lerChave(), agora: agora() });
    historicoIA = x.historico;
    mostrarChamadas(x.chamadas);
    return { estado: x.estado, respostas: x.respostas, eventos: x.eventos, analise: { intencao: 'decidida pela IA' } };
  } catch (erro) {
    const tipo = erro instanceof ErroIA ? erro.tipo : 'outro';
    if (tipo === 'chave') apagarChave();
    ligarModo('demo', false);
    return {
      estado,
      respostas: [{ de: 'sistema', texto: `${erro instanceof ErroIA ? erro.message : 'A resposta da IA veio num formato inesperado.'} Voltei para o modo demo.` }],
      eventos: [`erro da IA: ${tipo}`, 'modo demo ligado'],
      analise: {},
    };
  }
}

let radioAtual = 'demo';
function ligarModo(novo, avisar = true) {
  radioAtual = novo;
  radios.forEach((r) => { r.checked = r.value === novo; });
  formChave.hidden = novo !== 'ia';
  if (novo === 'ia' && !lerChave()) {
    modo = 'demo';
    chaveInfo.textContent = 'Cole a sua chave para ligar o modo IA. Até lá, quem responde é a demo.';
    campoChave.focus();
    return;
  }
  if (novo === modo) return;
  modo = novo;
  historicoIA = [];
  chaveInfo.textContent = modo === 'ia' ? 'Chave guardada nesta aba. Modo IA ligado.' : '';
  if (avisar) {
    registrar(modo === 'ia' ? `modo IA ligado (${MODELO})` : 'modo demo ligado');
    mostrar({ de: 'sistema', texto: modo === 'ia' ? 'Modo IA: agora quem responde é o Claude' : 'Modo demo: respostas roteirizadas' });
  }
}

function apagarChave() {
  try { sessionStorage.removeItem(CHAVE_IA); } catch { /* sem sessionStorage */ }
  campoChave.value = '';
}

radios.forEach((r) => r.addEventListener('change', () => {
  if (!r.checked) return;
  if (ocupado) { radios.forEach((x) => { x.checked = x.value === radioAtual; }); return; }
  ligarModo(r.value);
}));
formChave.addEventListener('submit', (e) => {
  e.preventDefault();
  const chave = campoChave.value.trim();
  if (!chave) { campoChave.focus(); return; }
  try {
    sessionStorage.setItem(CHAVE_IA, chave);
  } catch {
    chaveInfo.textContent = 'Este navegador não deixou guardar a chave nesta aba.';
    return;
  }
  campoChave.value = '';
  ligarModo('ia');
});
$('[data-apagar-chave]').addEventListener('click', () => {
  if (ocupado) return;
  apagarChave();
  registrar('chave apagada deste navegador');
  ligarModo('demo');
});

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const texto = campo.value.trim();
  if (!texto || ocupado) return;
  campo.value = '';
  enviar(texto);
});

// ---------- painel "por trás do bot" ----------
const eventos = $('[data-eventos]');
function registrar(texto) {
  const li = document.createElement('li');
  const t = document.createElement('time');
  t.textContent = hora(agora());
  li.append(t, texto);
  eventos.append(li);
  eventos.scrollTop = eventos.scrollHeight;
}

const chamadas = $('[data-chamadas]');
const curto = (valor, max = 160) => {
  const t = JSON.stringify(valor);
  return t.length > max ? `${t.slice(0, max)}…` : t;
};
function mostrarChamadas(lista) {
  lista.forEach((c) => {
    const li = document.createElement('li');
    if (c.erro) li.className = 'falhou';
    const nome = document.createElement('strong');
    nome.textContent = c.nome;
    const saida = document.createElement('span');
    saida.className = 'saida';
    saida.textContent = `→ ${curto(c.resultado)}`;
    li.append(nome, `(${curto(c.entrada, 100)})`, saida);
    chamadas.append(li);
  });
  $('[data-chamadas-vazio]').hidden = chamadas.children.length > 0;
  chamadas.scrollTop = chamadas.scrollHeight;
}

function atualizarPainel(analise = {}) {
  $('[data-intencao]').textContent = analise.intencao || '—';
  $('[data-confianca]').textContent = analise.confianca == null ? '—' : `${Math.round(analise.confianca * 100)}%`;
  $('[data-passo]').textContent = estado.passo;

  const { linhas, subtotal, taxa, total } = totais(estado.carrinho);
  $('[data-carrinho]').replaceChildren(...linhas.map((l) => {
    const li = document.createElement('li');
    const nome = document.createElement('span');
    nome.textContent = `${l.qtd}× ${l.nome}`;
    const valor = document.createElement('span');
    valor.textContent = reais(l.valor);
    li.append(nome, valor);
    return li;
  }));
  $('[data-carrinho-vazio]').hidden = linhas.length > 0;
  $('[data-subtotal]').textContent = reais(subtotal);
  $('[data-taxa]').textContent = subtotal && !taxa ? 'grátis' : reais(taxa);
  $('[data-total]').textContent = reais(total);

  const t = estado.transbordo;
  $('[data-transbordo-vazio]').hidden = Boolean(t);
  $('[data-transbordo]').hidden = !t;
  if (t) {
    const campos = {
      situacao: t.situacao === 'encerrado' ? 'Encerrado: a conversa voltou para o bot' : `Com ${ATENDENTE}, o bot parou de responder`,
      motivo: t.motivo,
      abertoEm: hora(new Date(t.abertoEm)),
      carrinho: t.carrinho.length ? `${t.carrinho.join('\n')}\nTotal ${reais(t.total)}` : 'vazio',
      ultimas: t.ultimas.length ? t.ultimas.map((m) => `“${m}”`).join('\n') : '—',
    };
    Object.entries(campos).forEach(([k, v]) => { $(`[data-t="${k}"]`).textContent = v; });
  }
}

// ---------- abas (tablet e celular) ----------
const palco = $('[data-palco]');
const abas = $$('[data-aba-botao]');
const abrirAba = (botao, focar) => {
  abas.forEach((b) => {
    const ativa = b === botao;
    b.setAttribute('aria-selected', String(ativa));
    b.tabIndex = ativa ? 0 : -1;
  });
  palco.dataset.aba = botao.dataset.abaBotao;
  if (focar) botao.focus();
};
abas.forEach((b, i) => {
  b.addEventListener('click', () => abrirAba(b));
  b.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    abrirAba(abas[(i + (e.key === 'ArrowRight' ? 1 : abas.length - 1)) % abas.length], true);
  });
});

// ---------- pedidos do visitante (só neste navegador) ----------
const CHAVE_PEDIDOS = 'cafe-aurora:pedidos';
function lerPedidos() {
  try {
    const salvos = JSON.parse(localStorage.getItem(CHAVE_PEDIDOS) ?? '[]');
    return Array.isArray(salvos) ? salvos : [];
  } catch {
    return [];
  }
}
function guardarPedidos(pedidos) {
  try {
    localStorage.setItem(CHAVE_PEDIDOS, JSON.stringify(pedidos));
  } catch {
    registrar('não deu para salvar o pedido neste navegador');
  }
}

// ---------- início ----------
function comecar() {
  estado = estadoInicial(lerPedidos());
  historicoIA = [];
  lista.replaceChildren();
  eventos.replaceChildren();
  chamadas.replaceChildren();
  $('[data-chamadas-vazio]').hidden = false;
  registrar(`conversa iniciada (modo ${modo === 'ia' ? 'IA' : 'demo'})`);
  if (estado.pedidos.length) registrar(`${estado.pedidos.length} pedido(s) salvos neste navegador`);
  atualizarPainel();
  mostrar(boasVindas());
}
$('[data-reiniciar]').addEventListener('click', () => { if (!ocupado) comecar(); });

// O navegador pode restaurar o rádio de uma visita anterior: a página sempre abre na demo.
radios.forEach((r) => { r.checked = r.value === 'demo'; });
mostrarRelogio();
comecar();
