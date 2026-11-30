/**
 * Janela de dados do relatório de Métricas.
 *
 * Antes, a tela baixava TODO o histórico (todas as sessões, inscrições e
 * compras de sempre) a cada atualização de 10s — em blocos de 1.000 linhas,
 * em sequência. O custo crescia com o tempo e, passado o teto de linhas, as
 * lives mais recentes sumiam dos números.
 *
 * Agora o servidor busca só as lives que começaram a partir de um instante.
 * Uma live é formada por TODAS as linhas com o mesmo início, então filtrar
 * por início nunca corta uma live ao meio: os números de cada live continuam
 * idênticos, só deixam de vir as lives fora do período.
 */

export type MetricsPeriod = "7" | "30" | "90" | "all";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Folga antes do corte: os convidados (disparo do CRM) são atribuídos por DIA
 * entre as lives daquele dia, e o dia é contado no fuso do painel. Dois dias
 * de margem garantem que todo dia exibido chegue completo.
 */
const MARGIN_MS = 2 * DAY_MS;

/**
 * Início (ms) dos dados necessários para o filtro escolhido; 0 = tudo.
 * `fromDate` é o "de" do intervalo personalizado (AAAA-MM-DD).
 */
export function metricsWindowStart(period: MetricsPeriod, fromDate: string, nowMs: number): number {
  const byPeriod = period === "all" ? 0 : nowMs - Number(period) * DAY_MS;
  const byDate = fromDate ? Date.parse(`${fromDate}T00:00:00Z`) : 0;
  const start = Math.max(byPeriod, Number.isFinite(byDate) ? byDate : 0);
  return start > 0 ? start - MARGIN_MS : 0;
}

/** Os dados já carregados (a partir de `loaded`) cobrem o que se pede? */
export function windowCovers(loaded: number, required: number): boolean {
  if (loaded === 0) return true; // já está tudo carregado
  return required !== 0 && required >= loaded;
}
