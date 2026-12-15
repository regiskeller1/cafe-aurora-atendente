// Horário da loja. Brasil sem horário de verão desde 2019: a loja está sempre em -03:00,
// então basta deslocar 3 horas e ler os campos UTC, sem depender do fuso do visitante.
import { horarios } from './dados.js';

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const OFFSET_MS = -3 * 60 * 60 * 1000;

const emMinutos = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

// "07:00" vira "7h"; "18:30" vira "18h30".
export const horaCurta = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h}h${m ? String(m).padStart(2, '0') : ''}`;
};

export const momentoNaLoja = (data) => {
  const d = new Date(data.getTime() + OFFSET_MS);
  return { dia: d.getUTCDay(), minutos: d.getUTCHours() * 60 + d.getUTCMinutes() };
};

// { aberta, fecha } se aberta; { aberta: false, abre: { dia, hora, quando } } se fechada.
export function situacao(data) {
  const { dia, minutos } = momentoNaLoja(data);
  const hoje = horarios[dia];
  if (minutos >= emMinutos(hoje.abre) && minutos < emMinutos(hoje.fecha)) {
    return { aberta: true, fecha: horaCurta(hoje.fecha) };
  }
  const antesDeAbrir = minutos < emMinutos(hoje.abre);
  const diaAbre = antesDeAbrir ? dia : (dia + 1) % 7;
  const hora = horaCurta(horarios[diaAbre].abre);
  // A loja abre todo dia, então a próxima abertura é hoje ou amanhã.
  const quando = antesDeAbrir ? `hoje às ${hora}` : `amanhã (${DIAS[diaAbre]}) às ${hora}`;
  const meiaNoite = data.getTime() + OFFSET_MS - minutos * 60000 - (data.getTime() % 60000);
  const em = new Date(meiaNoite + (antesDeAbrir ? 0 : 86400000) + emMinutos(horarios[diaAbre].abre) * 60000 - OFFSET_MS);
  return { aberta: false, abre: { dia: diaAbre, hora, quando, em } };
}

// Data e hora como a loja vê: formatarNaLoja(d, { weekday: 'long', hour: '2-digit', minute: '2-digit' }).
export const formatarNaLoja = (data, opcoes) => data.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', ...opcoes });
export const horaNaLoja = (data) => formatarNaLoja(data, { hour: '2-digit', minute: '2-digit' });

export const quadroDeHorarios = 'Seg a sex: 7h às 20h\nSáb e dom: 8h às 18h';
