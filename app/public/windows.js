export const make = (tag, className = '', text = '') => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};

export function makeButton(text, onClick, className = '') {
  const button = make('button', className, text);
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}

// As tall as office.css lets a window grow once it has content.
const tallest = () => Math.min(480, innerHeight - 90);

let topmost = 10;
let opened = 0;

function raise(node) {
  topmost += 1;
  node.style.zIndex = Math.min(topmost, 50);
  if (topmost < 50) return;
  // Start counting again from the bottom, keeping the order.
  const all = [...document.querySelectorAll('.agent')].toSorted(
    (a, b) => a.style.zIndex - b.style.zIndex
  );
  topmost = 10;
  for (const other of all) {
    topmost += 1;
    other.style.zIndex = topmost;
  }
}

function place(node, left, top) {
  const furthest = { left: innerWidth - 80, top: innerHeight - 50 };
  node.style.left = `${Math.min(furthest.left, Math.max(80 - node.offsetWidth, left))}px`;
  node.style.top = `${Math.min(furthest.top, Math.max(0, top))}px`;
}

function makeDraggable(node, handle) {
  let grip = null;
  handle.addEventListener('pointerdown', (event) => {
    if (event.target.closest('button')) return;
    handle.setPointerCapture(event.pointerId);
    grip = [event.clientX - node.offsetLeft, event.clientY - node.offsetTop];
  });
  handle.addEventListener('pointermove', (event) => {
    if (grip) place(node, event.clientX - grip[0], event.clientY - grip[1]);
  });
  for (const end of ['pointerup', 'pointercancel']) {
    handle.addEventListener(end, () => {
      grip = null;
    });
  }
}

/**
 * Opens a window that can be dragged by its title bar, starting below a panel.
 * isOnRight says, each time the window is placed, which side it belongs on.
 */
export function openWindow({ label, below, onClose, isOnRight = () => false }) {
  const node = make('section', 'window agent');
  node.setAttribute('role', 'dialog');
  node.setAttribute('aria-label', label);
  node.tabIndex = -1;
  const bar = make('header');
  const heading = make('div');
  const close = () => {
    node.remove();
    onClose();
  };
  bar.append(heading, makeButton('Close', close));
  node.append(bar);
  node.addEventListener('pointerdown', () => raise(node));
  node.addEventListener(
    'keydown',
    (event) => event.key === 'Escape' && close()
  );
  document.getElementById('windows').append(node);
  const cascade = (opened % 5) * 30;
  opened += 1;
  const settle = () => {
    const isNarrow = innerWidth < 760;
    const lowest = innerHeight - tallest() - 58;
    if (isNarrow) {
      place(node, 8, lowest);
      return;
    }
    const top = Math.min(lowest, below.getBoundingClientRect().bottom + 12);
    const left = isOnRight()
      ? innerWidth - node.offsetWidth - 12 - cascade
      : 12 + cascade;
    place(node, left, top + cascade);
  };
  settle();
  makeDraggable(node, bar);
  raise(node);
  node.focus({ preventScroll: true });
  return { node, heading, close, settle, raise: () => raise(node) };
}
