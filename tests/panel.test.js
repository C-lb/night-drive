import { describe, expect, it, vi } from 'vitest';
import { createPanel } from '../src/panel.js';

const element = tag => ({ tag, children: [], hidden: false, on: {}, focus: vi.fn(), addEventListener(n, f) { this.on[n] = f; }, replaceChildren(...c) { this.children = c; }, querySelector(t) { return this.children.find(c => c.tag === t); } });
const set = () => {
  const el = element('div'), reload = vi.fn();
  el.children = [element('h1'), element('p')];
  return { el, reload, panel: createPanel(el, { document: { createElement: element }, reload }) };
};

describe('the loading panel', () => {
  it('tells how far loading is, and goes away when it is done', () => {
    const { el, panel } = set();
    panel.say('Building streets, 40%');
    expect(el.querySelector('p').textContent).toBe('Building streets, 40%');
    expect(panel.done()).toBe(true);
    expect(el.hidden).toBe(true);
  });
  it('stays up when the first draw failed before loading was done', () => {
    const { el, panel } = set();
    panel.fail('The drive stopped', 'Why');
    expect(panel.done()).toBe(false);
    expect(el.hidden).toBe(false);
    expect(el.querySelector('button').textContent).toBe('Reload');
  });
  it('comes back when drawing fails later on', () => {
    const { el, panel } = set();
    panel.done();
    panel.fail('The drive stopped', 'Why');
    expect(el.hidden).toBe(false);
  });
  it('keeps the explanation while loading winds down, and the first of several', () => {
    const { el, panel } = set();
    panel.fail('The drive stopped', 'The graphics card went away');
    panel.say('Building streets, 60%');
    panel.fail('The city didn’t load', 'Something else');
    expect(el.querySelector('h1').textContent).toBe('The drive stopped');
    expect(el.querySelector('p').textContent).toBe('The graphics card went away');
  });
  it('reloads from its button', () => {
    const { el, panel, reload } = set();
    panel.fail('The drive stopped', 'Why');
    el.querySelector('button').on.click();
    expect(reload).toHaveBeenCalledOnce();
  });
});
