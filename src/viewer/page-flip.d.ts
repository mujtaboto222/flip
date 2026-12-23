// Minimal types for StPageFlip 2.0.7 (MIT, © 2020 Nodlik), the page-turn engine OrthoBoard uses.
declare module 'page-flip/dist/js/page-flip.module.js' {
  export type FlipState = 'user_fold' | 'fold_corner' | 'flipping' | 'read';
  export interface FlipEvent<T> { data: T; object: PageFlip }
  export class PageFlip {
    constructor(el: HTMLElement, settings: Record<string, unknown>);
    loadFromHTML(items: HTMLElement[]): void;
    on(event: 'flip', cb: (e: FlipEvent<number>) => void): PageFlip;
    on(event: 'changeState', cb: (e: FlipEvent<FlipState>) => void): PageFlip;
    on(event: 'changeOrientation', cb: (e: FlipEvent<'portrait' | 'landscape'>) => void): PageFlip;
    on(event: 'init', cb: (e: FlipEvent<{ page: number; mode: string }>) => void): PageFlip;
    flipNext(corner?: 'top' | 'bottom'): void;
    flipPrev(corner?: 'top' | 'bottom'): void;
    flip(page: number, corner?: 'top' | 'bottom'): void;
    turnToPage(page: number): void;
    getCurrentPageIndex(): number;
    getPageCount(): number;
    getOrientation(): 'portrait' | 'landscape';
    getState(): FlipState;
    update(): void;
    getSettings(): Record<string, unknown>;   // the live settings object
    destroy(): void;
  }
}
