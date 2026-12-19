const PAGE_CONTENT = 'a, button, input, select, textarea, label, [role="button"], [contenteditable], .photos > div';

export function bindFlipbookEdges(holder, book) {
  let press;
  holder.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  }, true);
  holder.addEventListener('pointermove', event => {
    if (press?.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) {
      press.moved = true;
    }
  }, true);
  holder.addEventListener('pointercancel', () => { press = undefined; }, true);
  holder.addEventListener('click', event => {
    const start = press;
    press = undefined;
    if (!start || start.moved || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8 ||
        event.defaultPrevented || event.detail > 1 || !(event.target instanceof Element) || event.target.closest(PAGE_CONTENT)) return;
    if (!['read', 'fold_corner'].includes(book.getState())) return;
    const page = event.target.closest('.stf__item');
    if (!page) return;
    const { left, right, width, top, height } = page.getBoundingClientRect();
    const edge = Math.min(48, width * .1);
    const prev = event.clientX >= left && event.clientX - left <= edge;
    const next = event.clientX <= right && right - event.clientX <= edge;
    if (!prev && !next) return;
    const index = book.getCurrentPageIndex(), last = book.getPageCount() - 1;
    const singlePage = book.getOrientation() === 'portrait' || index === 0 || index === last;
    const spread = holder.getBoundingClientRect();
    const onLeftPage = left + width / 2 < spread.left + spread.width / 2;
    const corner = event.clientY < top + height / 2 ? 'top' : 'bottom';
    const turn = prev && index > 0 && (singlePage || onLeftPage) ? 'flipPrev' :
      next && index < last && (singlePage || !onLeftPage) ? 'flipNext' : null;
    if (!turn) return;
    const settings = book.getSettings(), guarded = settings.disableFlipByClick;
    // PageFlip's native corner check rejects a programmatic backward turn on a portrait page.
    settings.disableFlipByClick = false;
    try { book[turn](corner); }
    finally { settings.disableFlipByClick = guarded; }
  });
}
