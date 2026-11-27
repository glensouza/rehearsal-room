export type ScrollElement = {
  scrollTop: number; scrollLeft: number; clientHeight: number; clientWidth: number; clientTop?: number;
  getBoundingClientRect(): { top: number; left: number; width: number; height: number };
  scrollTo?: (options: ScrollToOptions) => void;
};
function move(element: ScrollElement, axis: 'top' | 'left', value: number) {
  const target = Math.max(0, value); const previous = axis === 'top' ? element.scrollTop : element.scrollLeft;
  if (Math.abs(target - previous) < 1) return;
  // Immediate positioning avoids overlapping smooth-scroll animations at tempo.
  if (typeof element.scrollTo === 'function') element.scrollTo({ [axis]: target, behavior: 'auto' });
  else if (axis === 'top') element.scrollTop = target;
  else element.scrollLeft = target;
}
export function followChartRow(viewport: ScrollElement, row: ScrollElement, horizontal: ScrollElement, measure: ScrollElement) {
  const view = viewport.getBoundingClientRect(); const rect = row.getBoundingClientRect();
  const height = viewport.clientHeight; const margin = 16;
  if (height > 0 && rect.height > 0) {
    const top = rect.top - view.top + viewport.scrollTop - (viewport.clientTop || 0);
    const bottom = top + rect.height;
    const above = top < viewport.scrollTop + margin;
    const below = bottom > viewport.scrollTop + height - margin;
    // A full conductor page can be taller than the window. Keep a chosen staff
    // visible within that page; scroll to the next page when it enters below it.
    const oversized = rect.height > height - margin * 2;
    if ((!oversized && (above || below)) || (oversized && (top > viewport.scrollTop + margin || bottom < viewport.scrollTop + margin))) move(viewport, 'top', top - margin);
  }
  const clip = horizontal.getBoundingClientRect(); const note = measure.getBoundingClientRect();
  if (horizontal.clientWidth > 0 && note.width > 0) {
    const right = note.left + note.width; const edge = clip.left + horizontal.clientWidth;
    if (note.left < clip.left + margin || right > edge - margin) move(horizontal, 'left', horizontal.scrollLeft + note.left + note.width / 2 - clip.left - horizontal.clientWidth / 2);
  }
}
