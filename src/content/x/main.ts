// MAIN world Draft.js editor bridge for X (Twitter)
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
      if (!props) return done(payload.rid, false, '未获取到 Draft.js 编辑器状态');

      const es = props.editorState;
      const EditorStateCtor = es.constructor;
      const ContentStateCtor = es.getCurrentContent().constructor;
      let next = EditorStateCtor.push(es, ContentStateCtor.createFromText(payload.text), 'insert-characters');
      next = EditorStateCtor.moveFocusToEnd(next);
      props.onChange(next);
      done(payload.rid, true);
    } catch (err) {
      done(payload.rid, false, String(err));
    }
  });
})();
