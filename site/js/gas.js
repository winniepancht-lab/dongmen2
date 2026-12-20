// 呼叫 Apps Script：GAS.call('apiXxx', 參數…) → Promise。
// 管理頁的舊程式是用 google.script.run 寫的，這裡也提供一個相同用法的替身。
(function () {
  const C = window.CONFIG || {};
  async function call(fn, ...args) {
    let r;
    try {
      const res = await fetch(C.GAS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn, args }) });
      r = await res.json();
    } catch (e) { throw new Error('連線失敗，請確認網路後再試一次'); }
    if (!r || !r.ok) throw new Error((r && r.error) || '伺服器沒有回應');
    return r.result;
  }
  async function get(params) {
    const res = await fetch(C.GAS_URL + '?' + new URLSearchParams(params));
    if (!res.ok) throw new Error('讀取失敗（' + res.status + '）');
    return res.json();
  }
  function runner(ok, fail) {
    return new Proxy({}, {
      get(_, k) {
        if (k === 'withSuccessHandler') return (f) => runner(f, fail);
        if (k === 'withFailureHandler') return (f) => runner(ok, f);
        return (...args) => { call(k, ...args).then((v) => ok && ok(v), (e) => fail && fail(e)); };
      },
    });
  }
  window.GAS = { call, get };
  window.google = window.google || {};
  window.google.script = { run: runner(null, null) };
})();
