import '@testing-library/jest-dom/vitest';
import { Temporal } from 'temporal-polyfill';

if (typeof (globalThis as { Temporal?: unknown }).Temporal === 'undefined') {
  (globalThis as { Temporal?: unknown }).Temporal = Temporal;
}

if (typeof window !== 'undefined') {
  if (!window.matchMedia) {
    window.matchMedia = (query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList;
  }

  if (!window.ResizeObserver) {
    window.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }

  if (!window.IntersectionObserver) {
    window.IntersectionObserver = class IntersectionObserver {
      readonly root = null;
      readonly rootMargin = '';
      readonly thresholds = [];
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    } as unknown as typeof IntersectionObserver;
  }

  if (typeof HTMLDialogElement !== 'undefined') {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal() {
        this.setAttribute('open', '');
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function close() {
        this.removeAttribute('open');
      };
    }
  }

  if (!Element.prototype.scrollTo) {
    Element.prototype.scrollTo = () => {};
  }

  if (!window.CSS) {
    (window as unknown as { CSS: { supports: () => boolean } }).CSS = {
      supports: () => false,
    };
  } else if (!window.CSS.supports) {
    window.CSS.supports = () => false;
  }
}
