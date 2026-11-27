import type { Part, ChartSystem, MeasureBox } from '../../shared/model.ts';

export type LiveChartBlock = { start: number; end: number; system?: ChartSystem; box?: MeasureBox };

/** Map global bars to each part's printed blocks rather than a shared tile index. */
export function liveChartBlocks(part: Part, total: number): LiveChartBlock[] {
  const byBar = new Map<number, { system: ChartSystem; box: MeasureBox }>();
  for (const system of part.systems) for (const box of system.measures) byBar.set(box.bar, { system, box });
  const blocks: LiveChartBlock[] = [{ start: 0, end: 0 }];
  for (let bar = 1; bar <= total;) {
    const notation = byBar.get(bar), rest = notation?.box.restSpan;
    const end = rest && rest.start === bar ? Math.min(total, rest.end) : bar;
    blocks.push({ start: bar, end, ...notation }); bar = end + 1;
  }
  blocks.push({ start: total + 1, end: total + 1 }, { start: total + 2, end: total + 2 });
  return blocks;
}

export function liveBlockIndex(blocks: LiveChartBlock[], bar: number): number {
  return Math.max(1, blocks.findIndex(block => block.start <= bar && block.end >= bar));
}
