// Tiny DOM helpers (no framework: fast on phones, nothing to break).

type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, unknown> & { class?: string; style?: string | Partial<CSSStyleDeclaration> };

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null = null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = String(v);
    else if (k === 'style') typeof v === 'string' ? el.setAttribute('style', v) : Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else if (k in el && typeof v !== 'string') (el as any)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, children);
  return el;
}

function append(el: Node, children: Child[]) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function mount(root: HTMLElement, ...children: Child[]) { root.replaceChildren(); append(root, children); }

let toastT: number | undefined;
export function toast(msg: string) {
  let t = document.getElementById('toast');
  if (!t) { t = h('div', { id: 'toast', role: 'status' }); document.body.appendChild(t); }
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastT);
  toastT = window.setTimeout(() => { t!.hidden = true; }, 3200);
}

export const uid = (p = '') => p + Math.random().toString(36).slice(2, 9);
export const pct = (v: number) => Math.round(v * 100) + '%';

export function download(name: string, text: string, type = 'application/json') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.appendChild(a); a.click(); a.remove();
}

export function pickFile(accept: string): Promise<File | null> {
  return new Promise(res => {
    const i = h('input', { type: 'file', accept, onchange: () => res(i.files?.[0] ?? null) });
    i.click();
  });
}

/** A modal dialog. Returns a close function. */
export function modal(title: string, body: Node, actions: { label: string; primary?: boolean; danger?: boolean; onClick: () => void | boolean | Promise<void | boolean> }[] = []) {
  const close = () => wrap.remove();
  const wrap = h('div', { class: 'modal', onclick: (e: Event) => { if (e.target === wrap) close(); } },
    h('div', { class: 'modal-box', role: 'dialog', 'aria-label': title },
      h('h2', null, title), body,
      h('div', { class: 'row end' }, ...actions.map(a => h('button', { class: a.primary ? 'primary' : a.danger ? 'danger' : '', onclick: async () => { if ((await a.onClick()) !== false) close(); } }, a.label)),
        h('button', { onclick: close }, actions.length ? 'Cancel' : 'Close'))));
  document.body.appendChild(wrap);
  return close;
}
