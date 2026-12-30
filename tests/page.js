// As much of a page as the music card needs, for tests without a browser. page: stands in for
// `document`. Sizes and what is seen are told to it, as nothing is laid out.
import { vi } from 'vitest';

export function createPage(page) {
  const canvases = [], sizes = new Set(), watchers = new Set();
  const pen = canvas => new Proxy({ measureText: text => ({ width: text.length * 7 }), getImageData: (x, y, width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }) }, {
    get(own, name) {
      if (name in own) return own[name];
      return () => { if (name === 'clearRect' && canvas.parent) canvas.drawn++; };
    },
  });

  class Element extends EventTarget {
    attributes = new Map();
    children = [];
    parent = null;
    style = {};
    value = '';
    drawn = 0;
    constructor(tag) { super(); this.tag = tag; }
    get hidden() { return this.hasAttribute('hidden'); }
    set hidden(on) { this.toggleAttribute('hidden', on); }
    get closed() { return Boolean(this.parent && (this.parent.hidden || this.parent.closed)); }
    get textContent() { return this.children.map(child => child.textContent ?? child).join(''); }
    set textContent(text) { this.children = text ? [String(text)] : []; }
    hasAttribute(name) { return this.attributes.has(name); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    setAttribute(name, value) { this.attributes.set(name, String(value)); this.told(name); }
    removeAttribute(name) { this.attributes.delete(name); this.told(name); }
    toggleAttribute(name, on) { if (on) this.setAttribute(name, ''); else this.removeAttribute(name); }
    // At once and not a moment later, as a browser would
    told(name) { for (const watcher of [...watchers]) if (watcher.node === this && watcher.names.includes(name)) watcher.fn(); }
    append(...nodes) { for (const node of nodes) { if (node instanceof Element) node.parent = this; this.children.push(node); } }
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); this.parent = null; }
    contains(node) { return node === this || this.children.some(child => child instanceof Element && child.contains(node)); }
    focus() { page.activeElement = this; }
    blur() { if (page.activeElement === this) page.activeElement = null; }
    getContext() { return this.pen ??= pen(this); }
  }
  const make = tag => { const node = new Element(tag); if (tag === 'canvas') canvases.push(node); return node; };
  Object.assign(page, { createElement: make, createElementNS: (_, tag) => make(tag), activeElement: null });

  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('devicePixelRatio', 2);
  vi.stubGlobal('requestAnimationFrame', fn => setTimeout(fn, 16));
  vi.stubGlobal('cancelAnimationFrame', id => clearTimeout(id));
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }));
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: name => name === '--dot' ? '1.5' : '#fff' }));
  vi.stubGlobal('ResizeObserver', class { constructor(fn) { this.fn = fn; } observe(node) { sizes.add(this); this.node = node; } disconnect() { sizes.delete(this); } });
  vi.stubGlobal('MutationObserver', class {
    constructor(fn) { this.fn = fn; }
    observe(node, { attributeFilter }) { Object.assign(this, { node, names: attributeFilter }); watchers.add(this); }
    disconnect() { watchers.delete(this); }
  });

  const all = (node, tag) => node.children.flatMap(child => child instanceof Element ? [...(child.tag === tag ? [child] : []), ...all(child, tag)] : []);
  return {
    canvases, all, element: make,
    // Gives whatever inside this has its size watched a width
    resize(node, width) { for (const { fn, node: watched } of sizes) if (node.contains(watched)) fn([{ contentRect: { width } }]); },
  };
}
