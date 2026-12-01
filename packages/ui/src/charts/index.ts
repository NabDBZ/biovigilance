/**
 * Graphiques accessibles de BioVigil (lot M8-11) : barres, courbes, Gantt, infobulle de
 * définition. Contraste AA, motifs en plus des couleurs, tableau de données équivalent,
 * navigation au clavier.
 */
export { BarChart } from './bar-chart.js';
export type { BarChartProps } from './bar-chart.js';
export { LineChart } from './line-chart.js';
export type { LineChartProps } from './line-chart.js';
export { GanttChart } from './gantt-chart.js';
export type { GanttChartProps, GanttTask } from './gantt-chart.js';
export { DefinitionTooltip } from './definition-tooltip.js';
export type {
  DefinitionInfo,
  DefinitionLabels,
  DefinitionTooltipProps,
} from './definition-tooltip.js';
export {
  SERIES_COLORS,
  SERIES_DASHES,
  SERIES_MARKERS,
  SERIES_PATTERNS,
  niceScale,
} from './common.js';
export type { ChartLabels, ChartPoint, ChartSeries } from './common.js';
