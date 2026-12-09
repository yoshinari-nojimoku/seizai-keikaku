// 取れる時に取っておく（2026-12-09 専務）
//   長い期間かけて、取れる丸太が来たときに少しずつ挽きためる注文。
//   生産順の部屋で工場ごとに一覧にし、その工場の印刷・送る1枚の下に、済にするまで常に載せる。
//   1つ目の欄＝見出し（1行）、2つ目の欄＝くわしく（改行してよい）

const K = { items: [], form: null };

async function kLoad() {
  try { K.items = await Store.keepList(); } catch (e) { K.items = []; console.warn(e); }
}
const kOf = laneId => K.items.filter(x => Number(x.lane_id) === Number(laneId));
const kText = s => esc(s || '').replace(/\r?\n/g, '<br>');

// 生産順の部屋（工場の列の下）
function keepColHtml(laneId) {
  const list = kOf(laneId);
  return `<div class="keepbox"><div class="kb-h"><b>取れる時に取っておく</b><small>印刷・送るにいつも載ります</small></div>` +
    (list.length ? list.map(x => `<div class="kb-i" data-kact="edit" data-kid="${x.id}"><b>${esc(x.title)}</b>` +
      (x.body ? `<span>${kText(x.body)}</span>` : '') + `</div>`).join('')
      : `<div class="kb-none">ありません</div>`) +
    `<button type="button" class="kb-add" data-kact="add" data-lane="${laneId}">＋ 取っておくを足す</button></div>`;
}

// 印刷・送る1枚の下（その工場の分）
function keepPrintHtml(laneIds, withName) {
  const blocks = laneIds.map(id => {
    const list = kOf(id);
    if (!list.length) return '';
    const name = withName ? `<span class="tk-f">${esc(laneName(id))}</span>` : '';
    return list.map(x => `<div class="tk-i">${name}<b>${esc(x.title)}</b>${x.body ? `<div class="tk-b">${kText(x.body)}</div>` : ''}</div>`).join('');
  }).join('');
  return blocks ? `<div class="keepprint"><div class="tk-h">取れる時に取っておく</div>${blocks}</div>` : '';
}

// ---- 足す・直す ----
function kDlg() {
  let d = document.getElementById('keepdlg');
  if (!d) {
    d = document.createElement('dialog'); d.id = 'keepdlg';
    d.innerHTML = '<div class="dlg-one block" id="keep-body"></div>';
    document.body.appendChild(d);
  }
  return d;
}
function kOpen(item) {
  K.form = { ...item };
  kDraw();
  kDlg().showModal();
}
function kDraw() {
  const f = K.form;
  kDlg();
  document.getElementById('keep-body').innerHTML =
    `<h2>${f.id ? '直す' : '足す'}：取れる時に取っておく</h2>` +
    `<div class="lbl">工場</div><div class="seg">${factories().map(x =>
      `<button type="button" class="chip sm${Number(f.lane_id) === x.id ? ' on' : ''}" data-kset2="${x.id}">${esc(x.name)}</button>`).join('')}</div>` +
    `<div class="lbl">見出し（1行）</div><input class="txt" id="kd-title" value="${esc(f.title || '')}" placeholder="例）中野材木店様　桧4M 32×37㎜（柾）1,600本">` +
    `<div class="lbl">くわしく（改行してよい）</div><textarea class="txt" id="kd-body" rows="9" placeholder="例）広い37㎜取ったとき製材してください。">${esc(f.body || '')}</textarea>` +
    `<div class="acts">` + (f.id ? `<button type="button" class="dbtn" data-kact="done">済にする（印刷から外す）</button><button type="button" class="dbtn danger" data-kact="del">削除</button>` : '') +
    `<span class="spacer"></span><button type="button" class="dbtn" data-kact="close">閉じる</button><button type="button" class="dbtn primary" data-kact="save">${f.id ? 'これで直す' : '入れる'}</button></div>`;
}
async function kAfter(msg) {
  await kLoad();
  if (typeof qDraw === 'function') qDraw();
  kDlg().close();
  toast(msg);
}

document.addEventListener('click', async ev => {
  const s2 = ev.target.closest('#keepdlg [data-kset2]');
  if (s2) { K.form.title = document.getElementById('kd-title').value; K.form.body = document.getElementById('kd-body').value; K.form.lane_id = Number(s2.dataset.kset2); kDraw(); return; }
  const a = ev.target.closest('[data-kact]');
  if (!a) return;
  const act = a.dataset.kact;
  if (act === 'add') return kOpen({ lane_id: Number(a.dataset.lane), title: '', body: '' });
  if (act === 'edit') { const it = K.items.find(x => String(x.id) === a.dataset.kid); if (it) kOpen(it); return; }
  if (act === 'close') { kDlg().close(); return; }
  const f = K.form;
  if (!f) return;
  try {
    if (act === 'save') {
      f.title = document.getElementById('kd-title').value.trim();
      f.body = document.getElementById('kd-body').value;
      if (!f.title) return toast('見出しを入れてください');
      if (!f.id) f.seq = (kOf(f.lane_id).length ? Math.max(...kOf(f.lane_id).map(x => x.seq)) : 0) + 1;
      await Store.keepSave(f);
      return kAfter(f.id ? '直しました' : '入れました');
    }
    if (act === 'done') {
      if (!confirm(`「${f.title}」を済にしますか？（印刷・送るに載らなくなります）`)) return;
      await Store.keepSave({ ...f, status: '済', done_at: new Date().toISOString() });
      return kAfter('済にしました');
    }
    if (act === 'del') {
      if (!confirm(`「${f.title}」を消しますか？`)) return;
      await Store.keepRemove(f.id);
      return kAfter('消しました');
    }
  } catch (e) { alert(e.message); }
});
