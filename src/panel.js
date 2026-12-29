// The panel over the picture: what the page is doing while it loads, and why it stopped.
// Once it has said that something went wrong, nothing takes that away again.

// panel: the element. reload: what the button does.
export function createPanel(panel, { document, reload }) {
  let over = false;
  const add = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
  return {
    get over() { return over; },
    say(text) { if (!over) panel.querySelector('p').textContent = text; },
    // The first thing that went wrong is the one that explains the rest.
    fail(title, text, button = 'Reload') {
      if (over) return;
      over = true;
      const action = Object.assign(add('button', button), { type: 'button', title: 'Load this page again' });
      action.addEventListener('click', () => { action.disabled = true; action.textContent = 'Reloading'; reload(); });
      panel.replaceChildren(add('h1', title), add('p', text), action);
      panel.hidden = false;
      action.focus();
    },
    done() { if (!over) panel.hidden = true; return !over; },
  };
}
