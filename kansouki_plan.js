// 乾燥機の予定表（2026-11-28）：乾燥機スケジュール表（スプシ「ガントチャート」）の代わり。
// 行＝乾燥機・列＝日。バーは入庫日〜出庫日の前日（出庫日のマスは次の便の入庫に使う）。
// 書けるのは専務と kiln_writers の人（樋口さん）。表は kiln_plans（supabase/kansouki_plans.sql）。
// 色はスプシと同じ：桧＝オレンジ・杉＝水色・段取り済＝ピンク（別の担当者が段取りした印）・青・白。

const KP_GROUPS = [
  { name: '本社', kilns: ['3号'] },
  { name: '飛鳥工場', kilns: ['飛鳥'] },
  { name: '第2倉庫', kilns: ['6号', '7号'] },   // 除湿右・左／飛鳥 元除湿右／5号／ウッドピアは使わない（2026-11-28 専務）
  { name: 'セカンド（太陽熱）', kilns: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => (i < 4 ? '飛鳥セカンド' : i < 7 ? '鮒田セカンド' : '倉庫セカンド') + i + '号') },
];
const KP_KILNS = KP_GROUPS.flatMap(g => g.kilns);
const KP_COLORS = { '桧': '#F6B26B', '杉': '#A6DCF5', '段取り済': '#ECA3BD', '青': '#C9DAF8', '白': '#FFFFFF' };
// 新しく入れるときの乾燥日数の目安（入庫日→出庫日）
const KP_DAYS = { '3号': 6, '飛鳥': 6, '6号': 7, '7号': 12 };
const kpDefaultDays = k => KP_DAYS[k] || (k.includes('セカンド') ? 90 : 6);

// 見る幅：4週（28日）か2か月（9週＝63日。スプシと同じくらい見渡せる幅・2026-12-19 専務）。前の「8週」(56)は2か月に読み替える
const KP_WIDE = 63;
const KP = { from: D.add(D.monday(D.today()), -7), days: (n => (n === 56 ? KP_WIDE : n))(Number(localStorage.getItem('kp-days') || 28)), plans: [], mem: null, error: '', edit: null };

async function kpLoad() {
  const box = document.getElementById('kp-box');
  if (!box) return;
  const to = D.add(KP.from, KP.days);
  KP.error = '';
  try {
    if (!Store.remote) {
      if (!KP.mem) KP.mem = kpSample();
      KP.plans = KP.mem.filter(p => p.date_from < to && p.date_to > KP.from);
      KP.hasMeisai = true;
      KP.hasOutput = true;
      KP.hasShougo = true;
    } else {
      const { data, error } = await Store.sb.from('kiln_plans').select('*').lt('date_from', to).gt('date_to', KP.from).order('date_from');
      if (error) throw new Error(/kiln_plans/.test(error.message) ? '予定表の準備がまだです（DBに表を作る操作が済んでいません）' : error.message);
      KP.plans = data;
      KP.hasMeisai = data.length ? 'meisai' in data[0] : KP.hasMeisai;
      KP.hasOutput = data.length ? 'output_at' in data[0] : KP.hasOutput;
      KP.hasShougo = data.length ? 'shougo_in_at' in data[0] : KP.hasShougo;
    }
  } catch (e) { KP.plans = []; KP.error = e.message; }
  kpDraw();
}

function kpDraw() {
  const box = document.getElementById('kp-box');
  if (!box) return;
  const N = KP.days, today = D.today();
  const days = Array.from({ length: N }, (_, i) => D.add(KP.from, i));
  const off = d => (typeof isOffDay === 'function' ? isOffDay(d, Store.holidays || {}) : D.isSun(d));
  const tools = `<div class="kp-tools"><b class="dg kp-title">乾燥機の予定</b>` +
    `<button class="btn" data-kp="prev">◀ 2週前</button><button class="btn" data-kp="today">今日</button><button class="btn" data-kp="next">2週後 ▶</button>` +
    `<span class="kp-range">${D.md(KP.from)}〜${D.md(D.add(KP.from, N - 1))}</span>` +
    `<button class="btn ${N === 28 ? 'on' : ''}" data-kp="w4">4週</button><button class="btn ${N === KP_WIDE ? 'on' : ''}" data-kp="w8">2か月</button>` +
    `<span class="kp-hint">空いたマスを押すと予定を足せます。バーを押すと直せます。</span></div>`;
  if (KP.error) { box.innerHTML = tools + `<div class="block msg">${esc(KP.error)}</div>`; return; }
  // 2か月のときは1日の幅を細くして、ふつうの画面幅で横に動かさずに見渡せるようにする
  const wide = N > 40;
  const cols = `grid-template-columns: ${wide ? 112 : 118}px repeat(${N}, minmax(${wide ? 20 : 30}px, 1fr));min-width:${wide ? 112 + N * 20 : 118 + N * 30}px`;
  let h = `<div class="kp-scroll block"><div class="kp-grid ${wide ? 'wide' : ''}" style="${cols}">`;
  // 見出し：月日・曜日
  h += `<div class="kp-corner" style="grid-row: 1 / span 2">乾燥機</div>`;
  days.forEach((d, i) => {
    const dt = D.parse(d), first = i === 0 || dt.getDate() === 1;
    h += `<div class="kp-dh ${off(d) ? 'off' : ''} ${d === today ? 'today' : ''}" style="grid-column:${i + 2};grid-row:1">${first ? `<small>${dt.getMonth() + 1}月</small>` : ''}${dt.getDate()}</div>` +
      `<div class="kp-wd ${off(d) ? 'off' : ''} ${D.isSun(d) ? 'sun' : ''} ${d === today ? 'today' : ''}" style="grid-column:${i + 2};grid-row:2">${D.wd(d)}</div>`;
  });
  let row = 3;
  for (const g of KP_GROUPS) {
    // 場所の名前は帯にせず号機の名前に添える（帯で表が切れて見えるため・2026-12-24 専務）
    g.kilns.forEach((k, gi) => {
      const top = gi === 0 ? 'gtop' : '';   // 場所の変わり目は少し太い線
      const list = KP.plans.filter(p => p.kiln === k).sort((a, b) => a.date_from.localeCompare(b.date_from));
      // 重なるバーは段を分ける
      const tracks = [];
      for (const p of list) {
        let t = tracks.findIndex(end => end <= p.date_from);
        if (t < 0) { t = tracks.length; tracks.push(''); }
        tracks[t] = p.date_to; p._t = t;
      }
      const nt = Math.max(1, tracks.length), sec = k.includes('セカンド');
      const span = `grid-row:${row} / span ${nt}`;
      h += `<div class="kp-kiln ${sec ? 'sec' : ''} ${top}" style="grid-column:1;${span}">${esc(k)}${sec || g.name.startsWith(k) ? '' : `<small>${esc(g.name)}</small>`}</div>`;
      days.forEach((d, i) => { h += `<div class="kp-cell ${off(d) ? 'off' : ''} ${d === today ? 'today' : ''} ${sec ? 'sec' : ''} ${top}" data-kiln="${esc(k)}" data-day="${d}" style="grid-column:${i + 2};${span}"></div>`; });
      for (const p of list) {
        const a = Math.max(0, D.diff(KP.from, p.date_from)), z = Math.min(N, D.diff(KP.from, p.date_to));   // z＝出庫日（含まない）
        if (z <= a) continue;
        const cutL = p.date_from < KP.from, cutR = p.date_to > D.add(KP.from, N);
        const lines = (p.body || '').split('\n').filter((l, i) => i === 0 || l.trim());
        // 中身に「12/26出」と書いてあれば、右下の出庫日は重ねて出さない
        const dated = !sec && new RegExp('(^|[^0-9])' + D.md(p.date_to) + '[^0-9]{0,2}出').test(p.body || '');
        h += `<button class="kp-bar ${sec ? 'sec' : ''} ${cutL ? 'cl' : ''} ${cutR ? 'cr' : ''} ${kpEnded(p) ? 'ended' : ''}" data-plan="${esc(p.id)}" title="${esc(p.body)}" ` +
          `style="grid-column:${a + 2} / ${z + 2};grid-row:${row + p._t};background:${KP_COLORS[p.color] || '#fff'}">` +
          `<span class="kp-b1">${esc(lines[0] || '（中身なし）')}${p.done ? ' <i class="kp-done">済</i>' : ''}</span>` +
          (sec ? '' : lines.slice(1).map(l => `<span class="kp-bl">${esc(l)}</span>`).join('')) +
          ((p.meisai || []).length && !sec ? `<span class="kp-lots">${p.meisai.length}ロット${p.output_at ? '<i class="kp-outdone">出力済</i>' : ''}${kpNeedShougo(p) ? '<i class="kp-need">照合まだ</i>' : ''}</span>` : '') +
          (p.idou_sumi ? `<span class="kp-idou">出後の移動先済</span>` : '') +
          (dated ? (kpEnded(p) ? '<span class="kp-out">出庫済</span>' : '') : `<span class="kp-out">${D.md(p.date_to)}出${kpEnded(p) ? '・出庫済' : ''}</span>`) +
          `${cutR || kpEnded(p) ? '' : '<span class="kp-grip" title="右へ・左へ引いて日数を変える"></span>'}</button>`;
      }
      row += nt;
    });
  }
  h += '</div></div>';
  box.innerHTML = tools + h + (Store.remote ? '' : '<p class="kp-hint" style="color:var(--cream)">試作モード：見本の予定です（保存されません）</p>');
  const t = box.querySelector('.kp-dh.today');
  if (t) box.querySelector('.kp-scroll').scrollLeft = Math.max(0, t.offsetLeft - 160);
}

// 終わった便（出庫日が今日以前）は、日付と乾燥機を動かせない（2026-12-12 社長・ゴンスケの助言）。
// 終了日にKD材へ自動登録するので、あとで終了日を動かすとKD材の登録日とずれるため。中身・色・済などは直せる
const kpEnded = p => !!(p && p.id && p.date_to <= D.today());

// ---- 予定の窓（足す・直す） ----
function kpDialog() {
  let dlg = document.getElementById('kpdlg');
  if (dlg) return dlg;
  dlg = document.createElement('dialog');
  dlg.id = 'kpdlg';
  dlg.innerHTML = `<form method="dialog" class="dlg-one block kp-dlg">
    <h2 id="kp-title">乾燥機の予定</h2>
    <label>乾燥機</label><select id="kp-kiln">${KP_GROUPS.map(g => `<optgroup label="${esc(g.name)}">${g.kilns.map(k => `<option>${esc(k)}</option>`).join('')}</optgroup>`).join('')}</select>
    <div class="row2"><div><label>入庫日</label><input type="date" id="kp-from" required></div><div><label>出庫日</label><input type="date" id="kp-to" required></div></div>
    <p class="hint" id="kp-warn"></p>
    <p class="hint hide" id="kp-lock">乾燥が終わった便なので、乾燥機と日付は変えられません（KD材の登録日とずれるため）。中身・色・済などは直せます。</p>
    <label>中身</label><textarea id="kp-body" placeholder="例）桧　13〜19㎜系&#10;16山（12/7出）"></textarea>
    <label>色</label><div class="seg" id="kp-color">${Object.keys(KP_COLORS).map(c => `<button type="button" class="dbtn kp-c" data-v="${c}" style="--c:${KP_COLORS[c]}">${c}</button>`).join('')}</div>
    <div class="kp-checks"><label><input type="checkbox" id="kp-done"> 済</label><label><input type="checkbox" id="kp-idou"> 出後の移動先済</label></div>
    <div id="kp-nidbox">
      <label>中身（NID）　<span class="kp-sum" id="kp-sum"></span></label>
      <div class="kp-nidin"><textarea id="kp-nidtext" placeholder="NIDを貼る・打つ（改行・空白・カンマ区切り。A26-1029-303 でも A261029303 でも可）"></textarea>
        <button type="button" class="dbtn primary" id="kp-nidadd">足す</button></div>
      <div class="kp-photo" id="kp-photo"><b>📷 報告の写真からNIDを読む</b>　ここに写真を落とす・<label class="kp-pick">選ぶ<input type="file" id="kp-file" accept="image/*" multiple hidden></label>・Ctrl+V で貼る
        <span class="kp-pstat" id="kp-pstat"></span></div>
      <p class="kp-memo" id="kp-memo"></p>
      <div class="kp-allto">移動先をまとめて：<select id="kp-allto"><option value="">―</option>${KP_IDOUSAKI.map(x => `<option>${x}</option>`).join('')}</select></div>
      <div class="kp-mtab" id="kp-mtab"></div>
      <p class="hint" id="kp-kijun"></p>
      <div class="kp-shougo hide" id="kp-shougo">
        <b>照合（報告の写真と予定を突き合わせる）</b>
        <div class="kp-sg" data-kind="in"><span class="kp-sgname">入れた写真</span><span class="kp-sgst" id="kp-sg-in"></span><label class="kp-pick">写真をアップロード<input type="file" accept="image/*" multiple hidden data-sg="in"></label></div>
        <div class="kp-sg" data-kind="out"><span class="kp-sgname">出した写真</span><span class="kp-sgst" id="kp-sg-out"></span><label class="kp-pick">写真をアップロード<input type="file" accept="image/*" multiple hidden data-sg="out"></label></div>
        <div id="kp-sgres"></div>
      </div>
    </div>
    <div class="acts"><button type="button" class="dbtn primary" id="kp-save">保存</button><button type="button" class="dbtn" id="kp-out">保存して出力</button><span class="spacer"></span>
      <button type="button" class="dbtn danger" id="kp-del">削除</button><button type="button" class="dbtn" id="kp-close">閉じる</button></div>
    <p class="hint" id="kp-meta"></p></form>`;
  document.body.appendChild(dlg);
  const warn = () => {
    const w = [];
    for (const [id, name] of [['kp-from', '入庫日'], ['kp-to', '出庫日']]) {
      const v = document.getElementById(id).value;
      if (v && (D.isSun(v) || (Store.holidays || {})[v])) w.push(`${name}（${D.md(v)}）は休みの日です`);
    }
    const f = document.getElementById('kp-from').value, t = document.getElementById('kp-to').value;
    if (f && t) w.push(`乾燥 ${D.diff(f, t)} 日`);
    document.getElementById('kp-warn').textContent = w.join('／');
  };
  dlg.querySelector('#kp-from').onchange = () => {
    const f = dlg.querySelector('#kp-from'), t = dlg.querySelector('#kp-to');
    if (!t.value || t.value <= f.value) t.value = D.add(f.value, kpDefaultDays(dlg.querySelector('#kp-kiln').value));
    warn();
  };
  dlg.querySelector('#kp-to').onchange = warn;
  dlg.querySelector('#kp-color').onclick = ev => { const b = ev.target.closest('.kp-c'); if (b) kpSetColor(b.dataset.v); };
  dlg.querySelector('#kp-save').onclick = kpSave;
  dlg.querySelector('#kp-del').onclick = kpDelete;
  dlg.querySelector('#kp-out').onclick = kpOutStart;
  dlg.querySelectorAll('input[data-sg]').forEach(i => { i.onchange = ev => { kpShougoFiles(ev.target.dataset.sg, [...ev.target.files]); ev.target.value = ''; }; });
  dlg.querySelector('#kp-close').onclick = () => dlg.close();
  dlg.querySelector('#kp-nidadd').onclick = kpNidAdd;
  dlg.querySelector('#kp-allto').onchange = ev => { if (!ev.target.value) return; KP.meisai.forEach(m => { m.idousaki = ev.target.value; }); ev.target.value = ''; kpMeisaiDraw(); };
  dlg.querySelector('#kp-mtab').addEventListener('change', ev => { const t = ev.target.closest('select[data-i]'); if (t) KP.meisai[Number(t.dataset.i)].idousaki = t.value; });
  dlg.querySelector('#kp-mtab').addEventListener('click', ev => { const b = ev.target.closest('[data-del]'); if (b) { KP.meisai.splice(Number(b.dataset.del), 1); kpMeisaiDraw(); } });
  // 写真：落とす（窓のどこに落としても読む。ブラウザが写真を開いてしまうのを止める）・選ぶ・貼る
  const pz = dlg.querySelector('#kp-photo');
  dlg.addEventListener('dragover', ev => { if (!KP.hasMeisai) return; ev.preventDefault(); pz.classList.add('over'); });
  dlg.addEventListener('dragleave', ev => { if (!dlg.contains(ev.relatedTarget)) pz.classList.remove('over'); });
  dlg.addEventListener('drop', ev => {
    if (!KP.hasMeisai) return;
    ev.preventDefault(); pz.classList.remove('over');
    const files = [...(ev.dataTransfer.files || [])].filter(f => f.type.startsWith('image/'));
    if (files.length) return kpPhotoFiles(files);
    toast('写真を読めませんでした（LINE WORKS の画面から直接引いたときは、一度保存してから落としてください）');
  });
  dlg.querySelector('#kp-file').onchange = ev => { kpPhotoFiles([...ev.target.files]); ev.target.value = ''; };
  dlg.addEventListener('paste', ev => {
    if (!KP.hasMeisai) return;
    const files = [...((ev.clipboardData && ev.clipboardData.files) || [])].filter(f => f.type.startsWith('image/'));
    if (!files.length) return;   // 文字の貼りつけはふつうに通す
    ev.preventDefault(); kpPhotoFiles(files);
  });
  // 赤いNID（写真の読みに自信がない）を人が直す・「合ってる」を押す
  dlg.querySelector('#kp-mtab').addEventListener('change', ev => {
    const t = ev.target.closest('input[data-fix]');
    if (!t) return;
    const i = Number(t.dataset.fix), n = String(t.value || '').toUpperCase().replace(/[^A-Z0-9?]/g, '');
    if (!KP_NID_OK.test(n)) { toast('NIDは 英字1文字＋数字9けた です（例 A26-1029-303）'); return; }
    if (KP.meisai.some((m, j) => j !== i && m.nid === n)) { KP.meisai.splice(i, 1); toast('同じNIDが入っているので1つにしました'); return kpMeisaiDraw(); }
    Object.assign(KP.meisai[i], { nid: n, utagai: false });
    kpMeisaiDraw();
    kpLookup([n]);
  });
  dlg.querySelector('#kp-mtab').addEventListener('click', ev => {
    const b = ev.target.closest('[data-ok]');
    if (b) { KP.meisai[Number(b.dataset.ok)].utagai = false; kpMeisaiDraw(); }
  });
  dlg._warn = warn;
  return dlg;
}
function kpSetColor(v) { document.querySelectorAll('#kp-color .kp-c').forEach(b => b.classList.toggle('on', b.dataset.v === v)); }

function kpOpen(p) {
  const dlg = kpDialog();
  KP.edit = p.id ? p : null;
  dlg.querySelector('#kp-title').textContent = p.id ? '乾燥機の予定を直す' : '乾燥機の予定を足す';
  dlg.querySelector('#kp-kiln').value = p.kiln;
  dlg.querySelector('#kp-from').value = p.date_from;
  dlg.querySelector('#kp-to').value = p.date_to;
  const ended = kpEnded(p);
  for (const id of ['kp-kiln', 'kp-from', 'kp-to']) dlg.querySelector('#' + id).disabled = ended;
  dlg.querySelector('#kp-lock').classList.toggle('hide', !ended);
  dlg.querySelector('#kp-body').value = p.body || '';
  dlg.querySelector('#kp-done').checked = !!p.done;
  dlg.querySelector('#kp-idou').checked = !!p.idou_sumi;
  kpSetColor(p.color || '白');
  dlg.querySelector('#kp-del').classList.toggle('hide', !p.id);
  dlg.querySelector('#kp-out').classList.toggle('hide', !(KP.hasOutput && KP.hasMeisai && !kpEnded(p)));
  dlg.querySelector('#kp-out').textContent = p.output_at ? '保存して出力し直す' : '保存して出力';
  dlg.querySelector('#kp-meta').textContent = p.id && p.updated_at
    ? `最後に直した人：${p.updated_by || (p.source === 'sheet' ? 'スプシから移した' : '')}（${new Date(p.updated_at).toLocaleString('ja-JP')}）` +
      kpZaikoLine(p) + (p.output_at ? `／出力済：${new Date(p.output_at).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} ${(p.output_to || []).join('・')}（ザイコ2への登録：${p.zaiko_sync || '待ち'}）` : '') : '';
  KP.meisai = (p.meisai || []).map(m => ({ ...m }));
  dlg.querySelector('#kp-nidtext').value = '';
  KP.memo = []; dlg.querySelector('#kp-pstat').textContent = '';
  dlg.querySelector('#kp-nidbox').classList.toggle('hide', !KP.hasMeisai);
  kpMeisaiDraw();
  kpLookup(KP.meisai.map(m => m.nid));
  kpShougoDraw(p);
  dlg._warn();
  dlg.showModal();
  setTimeout(() => dlg.querySelector('#kp-body').focus(), 50);
}

async function kpSave(forOutput = false) {
  const v = id => document.getElementById(id).value;
  const rec = { kiln: v('kp-kiln'), date_from: v('kp-from'), date_to: v('kp-to'), body: v('kp-body').trim(),
    color: (document.querySelector('#kp-color .kp-c.on') || {}).dataset?.v || '白',
    done: document.getElementById('kp-done').checked, idou_sumi: document.getElementById('kp-idou').checked };
  if (KP.edit && kpEnded(KP.edit)) Object.assign(rec, { kiln: KP.edit.kiln, date_from: KP.edit.date_from, date_to: KP.edit.date_to });
  if (KP.hasMeisai && KP.meisai.some(m => !KP_NID_OK.test(m.nid))) return toast('赤いNIDに読めない桁（?）が残っています。直すか × で外してください');
  if (KP.hasMeisai) rec.meisai = KP.meisai.map(m => ({ nid: m.nid, idousaki: m.idousaki || '' }));
  if (!rec.date_from || !rec.date_to || rec.date_to <= rec.date_from) return toast('出庫日は入庫日より後にしてください');
  let saved;
  try {
    if (!Store.remote) {
      if (KP.edit) saved = Object.assign(KP.mem.find(p => p.id === KP.edit.id), rec);
      else { saved = { ...rec, id: 'm' + Date.now() }; KP.mem.push(saved); }
    } else if (KP.edit) {
      const { data, error } = await Store.sb.from('kiln_plans').update(rec).eq('id', KP.edit.id).select().single();
      if (error) throw error;
      saved = data;
    } else {
      const { data, error } = await Store.sb.from('kiln_plans').insert(rec).select().single();
      if (error) throw error;
      saved = data;
    }
  } catch (e) { toast('保存できませんでした：' + e.message); return null; }
  document.getElementById('kpdlg').close();
  if (!forOutput) toast('保存しました');
  kpLoad();
  if (saved && (saved.output_at || saved.kansou_id)) kpSync(saved.id);
  return saved;
}

async function kpDelete() {
  if (!KP.edit || !confirm('この予定を消しますか？（履歴には残ります）')) return;
  try {
    if (!Store.remote) KP.mem = KP.mem.filter(p => p.id !== KP.edit.id);
    else { const { error } = await Store.sb.from('kiln_plans').delete().eq('id', KP.edit.id); if (error) throw error; }
  } catch (e) { return toast('消せませんでした：' + e.message); }
  document.getElementById('kpdlg').close();
  toast('消しました');
  kpLoad();
}

document.addEventListener('click', ev => {
  if (!ev.target.closest('#kp-box')) return;
  const t = ev.target.closest('[data-kp]');
  if (t) {
    const a = t.dataset.kp;
    if (a === 'prev') KP.from = D.add(KP.from, -14);
    if (a === 'next') KP.from = D.add(KP.from, 14);
    if (a === 'today') KP.from = D.add(D.monday(D.today()), -7);
    if (a === 'w4' || a === 'w8') { KP.days = a === 'w4' ? 28 : KP_WIDE; try { localStorage.setItem('kp-days', KP.days); } catch (e) {} }
    return kpLoad();
  }
  const bar = ev.target.closest('[data-plan]');
  if (bar && KP.justDragged) { KP.justDragged = false; return; }   // 引いた直後のクリックは窓を開かない
  if (bar) { ev.stopPropagation(); const p = KP.plans.find(x => String(x.id) === bar.dataset.plan); if (p) kpOpen(p); return; }
  const cell = ev.target.closest('.kp-cell');
  if (cell) {
    const k = cell.dataset.kiln, d = cell.dataset.day;
    kpOpen({ kiln: k, date_from: d, date_to: D.add(d, kpDefaultDays(k)), color: k.includes('セカンド') ? '白' : '白' });
  }
});

// 試作モードの見本
function kpSample() {
  const t = D.monday(D.today()), d = n => D.add(t, n);
  const p = (kiln, a, z, body, color, done = false, idou_sumi = false) => ({ id: 'm' + kiln + a, kiln, date_from: d(a), date_to: d(z), body, color, done, idou_sumi });
  return [
    p('3号', -7, -1, '桧　13〜19㎜系\n16山', '段取り済', true, true), p('3号', 0, 6, '桧　13〜19㎜系\n14山', '桧'),
    p('飛鳥', -5, 1, '杉　13〜20㎜系\n16山', '段取り済', true), p('飛鳥', 7, 13, '杉　13〜20㎜系\n12山', '杉'),
    p('6号', -3, 4, '桧角\n桧角のプログラムにて', '段取り済'), p('7号', -6, 6, '杉　32㎜ 37㎜系\n14山', '段取り済', true, true),
    p('飛鳥セカンド0号', -40, 50, '10/19入庫　杉4・桧3\n6山　3ヶ月', '段取り済'),
  ];
}

// ---- バーを引いて動かす（2026-11-28 専務）----
// バーの真ん中を引く＝日程ごと動かす（上下に引けば別の乾燥機へ）。右端（つまみ）を引く＝出庫日を変える（日数が変わる）。
// 1日単位。5px より動かさなければ、ふつうのクリック（窓が開く）。
function kpDayIndexAt(x) {
  const hs = [...document.querySelectorAll('#kp-box .kp-dh')];
  for (let i = 0; i < hs.length; i++) { if (x < hs[i].getBoundingClientRect().right) return i; }
  return hs.length - 1;
}
document.addEventListener('pointerdown', ev => {
  const bar = ev.target.closest('#kp-box .kp-bar');
  if (!bar || ev.button !== 0) return;
  const p = KP.plans.find(x => String(x.id) === bar.dataset.plan);
  if (!p) return;
  if (kpEnded(p)) { KP.drag = { p, bar, locked: true, x0: ev.clientX, y0: ev.clientY, moved: false }; return; }
  const resize = !!ev.target.closest('.kp-grip');
  KP.drag = { p, bar, resize, x0: ev.clientX, y0: ev.clientY, i0: kpDayIndexAt(ev.clientX), moved: false,
    from: p.date_from, to: p.date_to, kiln: p.kiln, col0: bar.style.gridColumn };
  bar.setPointerCapture(ev.pointerId);
});
document.addEventListener('pointermove', ev => {
  const g = KP.drag;
  if (!g) return;
  if (!g.moved && Math.abs(ev.clientX - g.x0) < 5 && Math.abs(ev.clientY - g.y0) < 5) return;
  if (g.locked) {   // 終わった便：1回だけ知らせて、引くのをやめる
    if (!g.moved) { g.moved = true; toast('乾燥が終わった便は動かせません（KD材の登録日とずれるため）'); }
    return;
  }
  if (!g.moved) {
    g.moved = true; g.bar.classList.add('dragging');
    g.tip = document.createElement('div'); g.tip.className = 'kp-tip'; document.body.appendChild(g.tip);
  }
  const dd = kpDayIndexAt(ev.clientX) - g.i0;
  if (g.resize) {
    g.from = g.p.date_from;
    g.to = D.add(g.p.date_to, dd);
    if (g.to <= g.from) g.to = D.add(g.from, 1);
  } else {
    g.from = D.add(g.p.date_from, dd); g.to = D.add(g.p.date_to, dd);
    g.bar.style.pointerEvents = 'none';   // 下のマスを拾うため
    const cell = document.elementsFromPoint(ev.clientX, ev.clientY).find(el => el.classList && el.classList.contains('kp-cell'));
    g.bar.style.pointerEvents = '';
    if (cell) g.kiln = cell.dataset.kiln;
  }
  const a = Math.max(0, D.diff(KP.from, g.from)), z = Math.min(KP.days, D.diff(KP.from, g.to));
  if (z > a) g.bar.style.gridColumn = `${a + 2} / ${z + 2}`;
  const off = d => D.isSun(d) || (Store.holidays || {})[d];
  const w = [off(g.from) ? '入庫日が休み' : '', off(g.to) ? '出庫日が休み' : ''].filter(Boolean).join('・');
  g.tip.innerHTML = `${g.kiln !== g.p.kiln ? `<b>${esc(g.kiln)}</b>へ　` : ''}${D.md(g.from)}（${D.wd(g.from)}）入れ → ${D.md(g.to)}（${D.wd(g.to)}）出　${D.diff(g.from, g.to)}日` +
    (w ? `<br><span style="color:#C00000">${w}</span>` : '');
  g.tip.style.left = Math.min(ev.clientX + 14, innerWidth - 260) + 'px';
  g.tip.style.top = (ev.clientY - 52) + 'px';
});
document.addEventListener('pointerup', async ev => {
  const g = KP.drag;
  if (!g) return;
  KP.drag = null;
  if (!g.moved) return;
  KP.justDragged = true; setTimeout(() => { KP.justDragged = false; }, 300);
  if (g.locked) return;   // 終わった便は何も変えない
  g.tip && g.tip.remove();
  g.bar.classList.remove('dragging');
  const rec = { date_from: g.from, date_to: g.to, kiln: g.kiln };
  if (rec.date_from === g.p.date_from && rec.date_to === g.p.date_to && rec.kiln === g.p.kiln) { g.bar.style.gridColumn = g.col0; return; }
  try {
    if (!Store.remote) Object.assign(KP.mem.find(x => x.id === g.p.id), rec);
    else { const { error } = await Store.sb.from('kiln_plans').update(rec).eq('id', g.p.id); if (error) throw error; }
    toast(`${rec.kiln}　${D.md(rec.date_from)}入れ → ${D.md(rec.date_to)}出 にしました`);
    if (g.p.output_at || g.p.kansou_id) kpSync(g.p.id);
  } catch (e) { toast('変えられませんでした：' + e.message); }
  kpLoad();
});

// ---- 中身（NID）：貼る → 在庫から樹種・寸法・等級・枚数を引いて表示。移動先は1つずつ／まとめて ----
const KP_IDOUSAKI = ['本社', '第3土場', '小阪土場', '鮒田工場', '飛鳥工場', '配送センター', '第2倉庫'];
KP.info = {};      // NID → 在庫の中身（スプシ「在庫サマリー」から。毎日11時台の在庫）
KP.meisai = [];
const kpNorm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const kpNidText = n => String(n).replace(/^([A-Z?])([\d?]{2})([\d?]{4})([\d?]+)$/, '$1$2-$3-$4');
const KP_NID_OK = /^[A-Z]\d{9}$/;   // 英字1＋数字9。写真から読んで「?」が残ったものは在庫を引かない

async function kpLookup(nids) {
  const want = nids.filter(n => KP_NID_OK.test(n) && !KP.info[n]);
  if (!want.length) return kpMeisaiDraw();
  try {
    if (!Store.remote) {   // 試作モード：作り物
      want.forEach((n, i) => { KP.info[n] = { nid: n, juushu: i % 2 ? '桧' : '杉', nagasa: 4000, haba: 145, atsu: 20, tougyuu: 'ム・上', suuryou: 180, zaiseki_m3: 2.088, basho: '飛鳥工場', joutai: 'G材' }; });
      KP.kijun = '試作モード（作り物）';
    } else {
      const { data, error } = await Store.sb.functions.invoke('gzai_lookup', { body: { nids: want } });
      if (error) { let m = error.message; try { const b = await error.context.json(); if (b && b.error) m = b.error; } catch (e) {} throw new Error(m); }
      for (const it of data.items || []) KP.info[it.nid] = it;
      // スプシの日時は数（1899-12-30からの日数）で来ることがある → 「11/28 11:47」に直す
      let kj = data.kijun;
      if (kj && !isNaN(Number(kj))) { const d = new Date(Date.UTC(1899, 11, 30) + Number(kj) * 864e5); kj = `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; }
      KP.kijun = kj ? `在庫は ${kj} 時点（ザイコノジステム2から毎日11時台に写したもの）` : '';
    }
  } catch (e) { KP.kijun = 'NIDの中身を調べられませんでした：' + e.message; }
  kpMeisaiDraw();
}

function kpNidAdd() {
  const ta = document.getElementById('kp-nidtext');
  const list = (ta.value.match(/[A-Za-z]\s*-?\s*\d{2}\s*-?\s*\d{4}\s*-?\s*\d{3}/g) || []).map(kpNorm);
  if (!list.length) return toast('NIDが見つかりません（例 A26-1029-303）');
  const have = new Set(KP.meisai.map(m => m.nid));
  let dup = 0;
  for (const n of list) { if (have.has(n)) { dup++; continue; } have.add(n); KP.meisai.push({ nid: n, idousaki: '' }); }
  ta.value = '';
  if (dup) toast(`${dup}件は入っているので飛ばしました`);
  kpLookup(list);
}

function kpMeisaiDraw() {
  const tab = document.getElementById('kp-mtab');
  if (!tab) return;
  let m3 = 0, nai = 0;
  const rows = KP.meisai.map((m, i) => {
    const x = KP.info[m.nid], bad = !KP_NID_OK.test(m.nid);
    if (x && x.zaiseki_m3) m3 += Number(x.zaiseki_m3);
    const none = x && x.joutai === 'なし';
    if (none) nai++;
    const cells = bad ? '<td colspan="8" class="kp-none">読めない桁（?）があります。写真を見て NID を直してください</td>' :
      !x ? '<td colspan="8" class="kp-wait">調べています…</td>' : none ? '<td colspan="8" class="kp-none">在庫に見つかりません（NIDの打ち間違い・出荷済み・今日の入庫など）</td>' :
      `<td><span class="c-sp ${x.juushu === '桧' ? 'h' : x.juushu === '杉' ? 's' : ''}">${esc(x.juushu)}</span></td><td>${x.nagasa}</td><td>${x.haba}</td><td>${x.atsu}</td>` +
      `<td>${esc(x.tougyuu)}</td><td>${x.suuryou}</td><td>${Number(x.zaiseki_m3).toFixed(3)}</td><td class="kp-basho">${esc(x.joutai === '乾燥機内' ? '乾燥機 ' + x.basho : x.basho)}</td>`;
    const pic = m.yomi ? `写真の文字：${m.yomi}${m.suuryou != null ? `／枚数 ${m.suuryou}` : ''}${m.gansuiritsu != null ? `／含水率 ${m.gansuiritsu}%` : ''}` : '';
    const nidCell = m.utagai || bad
      ? `<td class="kp-nid kp-doubt" title="${esc(pic)}"><input data-fix="${i}" value="${esc(kpNidText(m.nid))}" size="13">${bad ? '' : `<button type="button" class="kp-ok" data-ok="${i}" title="写真と見比べて合っていれば押す">合ってる</button>`}</td>`
      : `<td class="kp-nid" title="${esc(pic)}">${kpNidText(m.nid)}${m.yomi ? ' <i class="kp-cam" title="写真から読んだ">📷</i>' : ''}</td>`;
    return `<tr class="${none || bad || m.utagai ? 'none' : ''}">${nidCell}${cells}` +
      `<td><select data-i="${i}"><option value="">―</option>${KP_IDOUSAKI.map(o => `<option ${o === m.idousaki ? 'selected' : ''}>${o}</option>`).join('')}</select></td>` +
      `<td><button type="button" class="kp-x" data-del="${i}" title="外す">×</button></td></tr>`;
  }).join('');
  tab.innerHTML = KP.meisai.length ? `<table><thead><tr><th>NID</th><th>樹種</th><th>長さ</th><th>幅</th><th>厚</th><th>等級</th><th>枚数</th><th>材積</th><th>今の場所</th><th>移動先</th><th></th></tr></thead><tbody>${rows}</tbody></table>`
    : '<p class="hint">まだ入っていません。上の欄にNIDを貼って「足す」を押してください。</p>';
  document.getElementById('kp-sum').textContent = KP.meisai.length ? `${KP.meisai.length}ロット・${m3.toFixed(3)}㎥${nai ? `（見つからない ${nai}件）` : ''}` : '';
  document.getElementById('kp-kijun').textContent = KP.kijun || '';
  const doubt = KP.meisai.filter(m => m.utagai || !KP_NID_OK.test(m.nid)).length;
  document.getElementById('kp-memo').innerHTML = (doubt ? `<b class="kp-red">赤い ${doubt} 件は写真の読みに自信がありません。写真と見比べて直すか「合ってる」を押してください。</b><br>` : '') +
    (KP.memo || []).map(t => `写真から：${esc(t)}`).join('<br>');
}

// ---- 写真からNIDを読む（2026-11-29）：報告の写真 → 縮める → nid_photo（Claude が読む）→ 中身（NID）に下書きとして足す ----
// 送る前に長い辺1600pxのJPEGに縮める（5MBまで）。読んだNIDは在庫を引いて確かめる。自信のない読みは赤く出して人が直す。
async function kpShrink(file) {
  let img;
  try { img = await createImageBitmap(file); } catch (e) { throw new Error('この写真の形式は開けません（JPEG・PNGで保存し直してください）'); }
  const r = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  if (img.close) img.close();
  for (const q of [0.85, 0.7, 0.55]) {
    const url = c.toDataURL('image/jpeg', q);
    if (url.length * 0.75 < 5 * 1024 * 1024) return url.slice(url.indexOf(',') + 1);
  }
  throw new Error('写真が大きすぎます');
}

async function kpPhotoFiles(files) {
  if (!files.length) return;
  if (KP.reading) return toast('いま写真を読んでいます。終わってからもう一度');
  KP.reading = true;
  const st = document.getElementById('kp-photo'), stat = document.getElementById('kp-pstat');
  st.classList.add('busy');
  let added = 0, dup = 0, doubt = 0;
  try {
    for (let i = 0; i < files.length; i++) {
      const head = files.length > 1 ? `${i + 1}枚目：` : '';
      stat.textContent = `読んでいます…（${files.length > 1 ? `${i + 1}/${files.length}枚目・` : ''}30秒ほど）`;
      let data;
      try {
        data = await kpPhotoAsk(await kpShrink(files[i]));
      } catch (e) { toast(head + e.message); continue; }
      if (data.memo) KP.memo.push(data.memo);
      if (!(data.items || []).length) { toast(head + '写真にNIDが見つかりませんでした'); kpMeisaiDraw(); continue; }
      const have = new Set(KP.meisai.map(m => m.nid)), news = [];
      for (const it of data.items) {
        const n = String(it.nid || '').toUpperCase().replace(/[^A-Z0-9?]/g, '');
        if (!n) continue;
        if (have.has(n)) { dup++; continue; }
        have.add(n);
        const u = !!it.utagai || !KP_NID_OK.test(n);
        if (u) doubt++;
        KP.meisai.push({ nid: n, idousaki: '', utagai: u, yomi: it.yomi || '', suuryou: it.suuryou ?? null, gansuiritsu: it.gansuiritsu ?? null });
        news.push(n); added++;
      }
      kpMeisaiDraw();
      kpLookup(news);
    }
  } finally {
    KP.reading = false; st.classList.remove('busy'); stat.textContent = '';
  }
  if (added || dup) toast(`写真から ${added} 件足しました${doubt ? `（赤い ${doubt} 件は確かめてください）` : ''}${dup ? `／${dup} 件は入っているので飛ばしました` : ''}`);
}

async function kpPhotoAsk(image) {
  if (!Store.remote) {   // 試作モード：作り物の読み取り
    await new Promise(r => setTimeout(r, 900));
    const t = D.today().replace(/-/g, '').slice(2);   // 例 261129
    const y = t.slice(0, 2), md = t.slice(2);
    return { items: [
      { nid: `A${t}301`, suuryou: 180, gansuiritsu: null, utagai: false, yomi: `A${y}-${md}-301 180枚` },
      { nid: `A${t}302`, suuryou: 176, gansuiritsu: null, utagai: true, yomi: `A${y}-${md}-3O2（にじみ）` },
      { nid: `A${y}${md.slice(0, 1)}?${md.slice(2)}303`, suuryou: null, gansuiritsu: null, utagai: true, yomi: `A${y}-${md.slice(0, 1)}□${md.slice(2)}-303` },
    ], memo: '試作モード（作り物）：3号 入れ ' + D.md(D.today()) };
  }
  const { data, error } = await Store.sb.functions.invoke('nid_photo', { body: { image, media_type: 'image/jpeg' } });
  if (error) { let m = error.message; try { const b = await error.context.json(); if (b && b.error) m = b.error; } catch (e) {} throw new Error(m); }
  if (data && data.notReady) throw new Error(data.error || '写真を読むAIの準備がまだです');
  if (data && data.error) throw new Error(data.error);
  return data || {};
}

// ---- 出力：乾燥機入れの連絡（文面＋NID一覧の画像）を LINE WORKS へ（2026-12-12） ----
// 文面・宛先のきまりは PC の kiln_notify.py と同じ。送る前に宛先と文面を直せる。
// ザイコ2への登録は、書き込みAPIが本番に入るまで「待ち」で溜める（入ったらまとめて流す）
const KP_SITE = { '3号': '本社', '飛鳥': '飛鳥工場', '6号': '第2倉庫', '7号': '第2倉庫' };
const kpSite = k => KP_SITE[k] || (k.startsWith('飛鳥セカンド') ? '飛鳥工場' : k.startsWith('鮒田セカンド') ? '鮒田工場' : k.startsWith('倉庫セカンド') ? '第2倉庫' : '本社');
const KP_PEOPLE = ['樋口健吾', '中野敦生', '東裕貴', '渥美勲', '木村明利'];
const KP_BY_PLACE = { '配送センター': '東裕貴', '飛鳥工場': '渥美勲', '本社': '木村明利' };
const kpMd = d => `${D.md(d)}(${D.wd(d)})`;
const kpSign = () => { const e = (Store.user && Store.user.email) || ''; return e.startsWith('higuchi') ? '樋口' : e.startsWith('nobutaka') ? '社長' : '専務'; };

function kpOutPlaces(p) {   // 材の置き場（G材のもの）→ 山数
  const c = {};
  for (const m of p.meisai || []) {
    const x = KP.info[m.nid];
    if (x && x.joutai === 'G材' && x.basho) c[x.basho] = (c[x.basho] || 0) + 1;
  }
  return c;
}
function kpOutTo(p) {   // 宛先のきまり（kiln_notify.py と同じ＋7号は木村さん・飛鳥セカンドは木村さんなし）
  const site = kpSite(p.kiln), names = ['樋口健吾', '中野敦生'];
  for (const pl of [...Object.keys(kpOutPlaces(p)), site]) { const w = KP_BY_PLACE[pl]; if (w && !names.includes(w)) names.push(w); }
  if (p.kiln === '7号' && !names.includes('木村明利')) names.push('木村明利');
  return p.kiln.startsWith('飛鳥セカンド') ? names.filter(n => n !== '木村明利') : names;
}
function kpOutText(p) {
  const site = kpSite(p.kiln), places = kpOutPlaces(p);
  const away = Object.entries(places).filter(([pl]) => pl !== site);
  const L = [`${kpMd(p.date_from)} ${p.kiln}乾燥機入れの材です。`, ''];
  if (away.length) {
    L.push(`${kpMd(D.add(p.date_from, -3))}～${kpMd(D.add(p.date_from, -1))}に${site}へ集めます。`, 'トラックの段取りに入れてあります。');
    for (const [pl, n] of away) L.push(`　${pl}→${site}　${n}山`);
  }
  if (away.length) L.push('');
  L.push(`出庫は ${kpMd(p.date_to)} の予定です。`, '', kpSign());
  return L.join('\n');
}
function kpOutSheet(p) {   // 添付する一覧（白地の表。html2canvas で画像にする）
  let m3 = 0;
  const rows = (p.meisai || []).map(m => {
    const x = KP.info[m.nid] || {};
    if (x.zaiseki_m3) m3 += Number(x.zaiseki_m3);
    return `<tr><td>${kpNidText(m.nid)}</td><td>${esc(x.juushu || '')}</td><td>${x.nagasa || ''}</td><td>${x.haba || ''}</td><td>${x.atsu || ''}</td>` +
      `<td>${esc(x.tougyuu || '')}</td><td>${x.suuryou ?? ''}</td><td>${esc(x.joutai === '乾燥機内' ? '乾燥機 ' + (x.basho || '') : (x.basho || (x.joutai === 'なし' ? '在庫になし' : '')))}</td><td>${esc(m.idousaki || '')}</td></tr>`;
  }).join('');
  return `<div class="kpo-sheet"><div class="kpo-h">${kpMd(p.date_from)} ${esc(p.kiln)} 乾燥機入れ　${(p.meisai || []).length}ロット・${m3.toFixed(3)}㎥　出庫 ${kpMd(p.date_to)}</div>` +
    `<table><thead><tr><th>NID</th><th>樹種</th><th>長さ</th><th>幅</th><th>厚</th><th>等級</th><th>枚数</th><th>置き場</th><th>移動先</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

async function kpOutStart() {
  if (!KP.meisai.length) return toast('中身（NID）を入れてから出力してください');
  if (KP.meisai.some(m => KP.info[m.nid] && KP.info[m.nid].joutai === 'なし') && !confirm('在庫に見つからないNIDがあります。このまま出力しますか？')) return;
  const p = await kpSave(true);
  if (!p) return;
  await kpLookup((p.meisai || []).map(m => m.nid));
  kpOutOpen(p);
}

function kpOutOpen(p) {
  let dlg = document.getElementById('kpodlg');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'kpodlg';
    dlg.innerHTML = `<form method="dialog" class="dlg-one block kp-dlg">
      <h2>出力（現場へ乾燥機入れの連絡）</h2>
      <label>宛先</label><div class="kpo-to" id="kpo-to"></div>
      <p class="hint">専務には毎回、控えが届きます。</p>
      <label class="kpo-test"><input type="checkbox" id="kpo-test"> （ためし）専務だけに送る　<small>ほかの人には届かず、「出力済」にもなりません</small></label>
      <label>文面（直せます）</label><textarea id="kpo-text" style="min-height:190px"></textarea>
      <label>添付する一覧（画像で送ります）</label><div class="kpo-wrap" id="kpo-sheet"></div>
      <p class="hint">ザイコ2への登録は、書き込みAPIが本番に入ったらまとめて自動で行います。それまでは、樋口さんが今までどおりザイコ2に入力してください。</p>
      <div class="acts"><button type="button" class="dbtn primary" id="kpo-send">LINE WORKSで送る</button><span class="spacer"></span><button type="button" class="dbtn" id="kpo-close">やめる</button></div>
    </form>`;
    document.body.appendChild(dlg);
    dlg.querySelector('#kpo-close').onclick = () => dlg.close();
    dlg.querySelector('#kpo-send').onclick = () => kpOutSend(dlg._p);
    dlg.querySelector('#kpo-test').onchange = ev => {   // ためしのときは宛先を選べなくする
      dlg.querySelectorAll('#kpo-to input').forEach(i => { i.disabled = ev.target.checked; });
      dlg.querySelector('#kpo-send').textContent = ev.target.checked ? '専務だけに送る（ためし）' : 'LINE WORKSで送る';
    };
  }
  dlg._p = p;
  const to = kpOutTo(p);
  dlg.querySelector('#kpo-to').innerHTML = KP_PEOPLE.map(n => `<label><input type="checkbox" value="${n}" ${to.includes(n) ? 'checked' : ''}> ${n}</label>`).join('');
  dlg.querySelector('#kpo-text').value = kpOutText(p);
  dlg.querySelector('#kpo-sheet').innerHTML = kpOutSheet(p);
  dlg.querySelector('#kpo-send').disabled = false;
  dlg.querySelector('#kpo-test').checked = false;
  dlg.querySelector('#kpo-send').textContent = 'LINE WORKSで送る';
  dlg.showModal();
}

async function kpOutSend(p) {
  const dlg = document.getElementById('kpodlg');
  const test = dlg.querySelector('#kpo-test').checked;
  const to = test ? [] : [...dlg.querySelectorAll('#kpo-to input:checked')].map(i => i.value);
  const text = dlg.querySelector('#kpo-text').value.trim();
  if (!to.length && !test) return toast('宛先を選んでください');
  if (!text) return toast('文面が空です');
  const btn = dlg.querySelector('#kpo-send');
  btn.disabled = true; btn.textContent = '送っています…';
  try {
    const canvas = await html2canvas(dlg.querySelector('.kpo-sheet'), { backgroundColor: '#ffffff', scale: 2, logging: false });
    const png = canvas.toDataURL('image/png').split(',')[1];
    let res;
    if (!Store.remote) {   // 試作モード：送らずに出力済にする（ためしなら何も残さない）
      if (!test) Object.assign(KP.mem.find(x => x.id === p.id), { output_at: new Date().toISOString(), output_by: '試作', output_to: to.concat('専務（控え）'), zaiko_sync: '待ち' });
      res = { ok: true, sent: test ? ['専務（ためし）'] : to.concat('専務（控え）'), failed: [] };
    } else {
      const { data, error } = await Store.sb.functions.invoke('kiln_output', { body: { plan_id: p.id, text, png, to, test } });
      if (error) { let m = error.message; try { const b = await error.context.json(); if (b && b.error) m = b.error; } catch (e) {} throw new Error(m); }
      res = data;
    }
    dlg.close();
    toast(res.failed && res.failed.length ? `送れなかった人がいます：${res.failed.join('・')}` : `送りました（${res.sent.join('・')}）`);
    kpLoad();
    if (!test) kpSync(p.id);
  } catch (e) { toast('送れませんでした：' + e.message); }
  btn.disabled = false; btn.textContent = test ? '専務だけに送る（ためし）' : 'LINE WORKSで送る';
}

// ---- ザイコ2にそろえる（2026-12-12 作り置き）：kansouki_sync の "plan" を呼ぶ ----
// 書き込みAPIが本番に入るまでは部品が「待ち」と返すだけで、何も起きない。そろえられなかったときだけ知らせる
async function kpSync(id) {
  if (!Store.remote || !id) return;
  try {
    const { data, error } = await Store.sb.functions.invoke('kansouki_sync', { body: { action: 'plan', plan_id: id } });
    if (error) {   // 部品が答えた理由があるときだけ知らせる（部品がまだ本番に無いときなどは黙る）
      let m = '';
      try { const r = await error.context.json(); if (r && r.error) m = r.error; } catch (e) {}
      if (m) { toast('ザイコ2にそろえられませんでした：' + m); kpLoad(); }
      return;
    }
    if (data && data.ok) { toast(`ザイコ2にもそろえました（乾燥ID ${data.kansou_id}）`); kpLoad(); }
  } catch (e) { /* 通信の失敗は黙る（次に保存したときにまたそろえる） */ }
}
function kpZaikoLine(p) {
  if (!p.output_at && !p.kansou_id) return '';
  if (p.sync_error) return `／ザイコ2：そろえられませんでした（${p.sync_error}）`;
  if (p.kansou_id) return `／ザイコ2：乾燥ID ${p.kansou_id}`;
  return '／ザイコ2：登録待ち（書き込みAPIの本番入り待ち）';
}

// ---- 照合：報告の写真（LINE WORKS の写真・用紙の写真）のNIDと、予定のNIDを突き合わせる ----
// 入れた写真：合えば【予定】を外す。入らなかったNIDは予定から外し、予定外に入ったNIDは足す（チェックで選ぶ）
// 出した写真：合えばKD材の【自動】を外す。違いは記録して、樋口さんがザイコ2で直す
const kpNeedShougo = p => !!(p && p.output_at && p.date_from <= D.today() && !p.shougo_in_at);
function kpShougoDraw(p) {
  const box = document.getElementById('kp-shougo');
  if (!box) return;
  const show = !!(KP.hasShougo && p.id && (p.meisai || []).length);
  box.classList.toggle('hide', !show);
  document.getElementById('kp-sgres').innerHTML = '';
  if (!show) return;
  const t = D.today();
  const st = (at, note, can, wait) => at
    ? `照合済 ${new Date(at).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric' })}（一致 ${(note && note.matched || []).length}本${note && note.missing && note.missing.length ? `・無かった ${note.missing.length}本` : ''}）`
    : can ? 'まだ' : wait;
  document.getElementById('kp-sg-in').textContent = st(p.shougo_in_at, p.shougo_in_note, p.date_from <= t, `${D.md(p.date_from)}の入れから`);
  document.getElementById('kp-sg-out').textContent = st(p.shougo_out_at, p.shougo_out_note, p.date_to <= t, `${D.md(p.date_to)}の出しから`);
  box.querySelector('[data-kind="in"] input').disabled = p.date_from > t;
  box.querySelector('[data-kind="out"] input').disabled = p.date_to > t;
}

async function kpShougoFiles(kind, files) {
  const p = KP.edit;
  if (!p || !files.length) return;
  if (KP.reading) return toast('いま写真を読んでいます。終わってからもう一度');
  KP.reading = true;
  const res = document.getElementById('kp-sgres');
  const got = new Map(), doubt = [], memo = [];
  try {
    for (let i = 0; i < files.length; i++) {
      res.innerHTML = `<p class="hint">読んでいます…（${files.length > 1 ? `${i + 1}/${files.length}枚目・` : ''}30秒ほど）</p>`;
      try {
        const data = await kpPhotoAsk(await kpShrink(files[i]));
        if (data.memo) memo.push(data.memo);
        for (const it of data.items || []) {
          const n = String(it.nid || '').toUpperCase().replace(/[^A-Z0-9?]/g, '');
          if (!n) continue;
          if (it.utagai || !KP_NID_OK.test(n)) doubt.push(it.yomi || kpNidText(n));
          else if (!got.has(n)) got.set(n, it);
        }
      } catch (e) { toast(e.message); }
    }
  } finally { KP.reading = false; }
  const plan = KP.meisai.map(m => m.nid);
  const matched = plan.filter(n => got.has(n)), missing = plan.filter(n => !got.has(n)), extra = [...got.keys()].filter(n => !plan.includes(n));
  KP.sg = { kind, matched, missing, extra, doubt, gansuiritsu: Object.fromEntries([...got].filter(([, it]) => it.gansuiritsu).map(([n, it]) => [n, it.gansuiritsu])) };
  const isIn = kind === 'in';
  const li = (arr, cls, act) => arr.map(n => `<li>${act ? `<label><input type="checkbox" data-${cls}="${n}" checked> ` : ''}${kpNidText(n)}${act ? `　<small>${act}</small></label>` : ''}</li>`).join('');
  res.innerHTML = `<div class="kp-sgbox">
    <div class="sum">${isIn ? '入れた' : '出した'}写真：予定 ${plan.length}本のうち ${matched.length}本が一致</div>
    ${missing.length ? `<p class="red">写真に無いNID ${missing.length}本</p><ul>${li(missing, 'miss', isIn ? '予定から外す（入らなかった）' : '')}</ul>` : ''}
    ${extra.length ? `<p class="red">予定に無いNID ${extra.length}本</p><ul>${li(extra, 'extra', isIn ? '予定に足す（予定外に入った）' : '')}</ul>` : ''}
    ${doubt.length ? `<p class="hint">読めなかったもの：${doubt.map(esc).join('、')}（写真と見比べて、必要なら上の欄で直してください）</p>` : ''}
    ${memo.length ? `<p class="hint">写真から：${memo.map(esc).join('／')}</p>` : ''}
    ${!isIn && (missing.length || extra.length) ? '<p class="hint">出しの違いは記録だけします。KD材の直しは樋口さんがザイコ2で行ってください。</p>' : ''}
    <button type="button" class="dbtn primary" id="kp-sgok">照合済にする</button></div>`;
  document.getElementById('kp-sgok').onclick = kpShougoDone;
}

async function kpShougoDone() {
  const p = KP.edit, g = KP.sg;
  if (!p || !g) return;
  const now = new Date().toISOString(), rec = {};
  if (g.kind === 'in') {
    const drop = [...document.querySelectorAll('#kp-sgres input[data-miss]:checked')].map(i => i.dataset.miss);
    const add = [...document.querySelectorAll('#kp-sgres input[data-extra]:checked')].map(i => i.dataset.extra);
    rec.meisai = KP.meisai.filter(m => !drop.includes(m.nid)).map(m => ({ nid: m.nid, idousaki: m.idousaki || '' }))
      .concat(add.map(n => ({ nid: n, idousaki: '' })));
    rec.shougo_in_at = now;
    rec.shougo_in_note = { matched: g.matched, missing: g.missing, extra: g.extra, dropped: drop, added: add };
  } else {
    rec.shougo_out_at = now;
    rec.shougo_out_note = { matched: g.matched, missing: g.missing, extra: g.extra, gansuiritsu: g.gansuiritsu };
  }
  try {
    if (!Store.remote) Object.assign(KP.mem.find(x => x.id === p.id), rec);
    else { const { error } = await Store.sb.from('kiln_plans').update(rec).eq('id', p.id); if (error) throw error; }
  } catch (e) { return toast('照合を残せませんでした：' + e.message); }
  document.getElementById('kpdlg').close();
  toast(g.kind === 'in' ? '入れた写真で照合しました' : '出した写真で照合しました');
  KP.sg = null;
  kpLoad();
  kpSync(p.id);
}
