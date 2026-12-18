// MAIN world editor bridge for X (Twitter)
// Supports both New Tailwind X (React controlled <textarea>) and Classic X (Draft.js contenteditable).
(() => {
  const w = window as unknown as { __paralineXMain?: boolean };
  if (w.__paralineXMain) return;
  w.__paralineXMain = true;

  const done = (rid: string, ok: boolean, err?: string) => {
    document.dispatchEvent(new CustomEvent('paraline:x-set-done', { detail: JSON.stringify({ rid, ok, err }) }));
  };

  document.addEventListener('paraline:x-set', (e) => {
    let payload: { rid: string; text: string };
    try {
      payload = JSON.parse((e as CustomEvent<string>).detail);
    } catch {
      return;
    }
    try {
      const ed = document.querySelector<HTMLElement>(`[data-paraline-ed="${payload.rid}"]`);
      if (!ed) return done(payload.rid, false, '未找到 X 输入框');

      // 1. New Tailwind X: native React controlled <textarea> / <input>
      if (ed instanceof HTMLTextAreaElement || ed instanceof HTMLInputElement) {
        ed.focus();
        const proto = ed instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const desc = Object.getOwnPropertyDescriptor(proto, 'value');
        const prev = ed.value;
        if (desc?.set) desc.set.call(ed, payload.text);
        else ed.value = payload.text;

        const tracker = (ed as unknown as { _valueTracker?: { setValue?: (v: string) => void } })._valueTracker;
        if (tracker && typeof tracker.setValue === 'function') {
          tracker.setValue(prev === payload.text ? '' : prev);
        }

        ed.dispatchEvent(
          new InputEvent('input', {
            bubbles: true,
            cancelable: true,
            inputType: 'insertText',
            data: payload.text,
          }),
        );
        ed.dispatchEvent(new Event('change', { bubbles: true }));
        try {
          ed.setSelectionRange(payload.text.length, payload.text.length);
        } catch {}
        return done(payload.rid, true);
      }

      // 2. Classic X: Draft.js editor via React Fiber editorState
      const fiberKey = Object.keys(ed).find((k) => k.startsWith('__reactFiber'));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let fiber: any = fiberKey ? (ed as any)[fiberKey] : null;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let props: any = null;
      for (let i = 0; fiber && i < 45; i++, fiber = fiber.return) {
        const mp = fiber.memoizedProps;
        if (mp && mp.editorState && typeof mp.onChange === 'function') {
          props = mp;
          break;
        }
      }
      if (props) {
        const es = props.editorState;
        const EditorStateCtor = es.constructor;
        const ContentStateCtor = es.getCurrentContent().constructor;
        let next = EditorStateCtor.push(es, ContentStateCtor.createFromText(payload.text), 'insert-characters');
        next = EditorStateCtor.moveFocusToEnd(next);
        props.onChange(next);
        return done(payload.rid, true);
      }

      // 3. Fallback for generic contenteditable editors
      if (ed.isContentEditable) {
        ed.focus();
        const sel = window.getSelection();
        if (sel) {
          const range = document.createRange();
          range.selectNodeContents(ed);
          sel.removeAllRanges();
          sel.addRange(range);
        }
        if (document.execCommand('insertText', false, payload.text)) {
          return done(payload.rid, true);
        }
      }

      done(payload.rid, false, '未获取到 X 编辑器状态');
    } catch (err) {
      done(payload.rid, false, String(err));
    }
  });
})();
