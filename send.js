// 印刷・WORKSで送る（2026-11-18）
//   全体   … 2週分（全部の段）→ 竹中さん
//   飛鳥   … 2週分の飛鳥の製材スケジュール → 渥美課長
//   本社   … 2週分の本社の製材スケジュール → 本社製材予定（グループ）
// 送るときは画面を高い解像度の白黒の画像（PNG）にし、A4の PDF に包んで、Supabase の works_send から bot専務で送る（2026-11-18 専務・PDFは2026-12-18）

const SEND = { monday: null, test: false };
const DAYS = 14;   // 送る・印刷する分（2週）
const SHEETS = [
  { key: 'all', name: '全体 2週', note: '全部の段', to: '竹中さん' },
  { key: 'asuka', name: '飛鳥 2週', note: '飛鳥の製材スケジュール', to: '渥美課長', lane: '飛鳥' },
  { key: 'honsha', name: '本社 2週', note: '本社の製材スケジュール', to: '本社製材予定（グループ）', lane: '本社' },
  { key: 'queue', name: '生産順', note: '飛鳥・本社の挽く順（全部・白黒）', to: '竹中さん', target: 'takenaka', bw: true },
];

// 送る2週は「来週の月曜」から（今日が何曜でも来週。画面で来週より先を見ていれば、その週から）
// 前は画面の始まり（いつも今週の月曜）から取っていて、今週から送っていた（2026-12-18 専務）
const sendMonday = () => { const nx = D.add(D.monday(D.today()), 7), sc = D.monday(S.from); return sc > nx ? sc : nx; };
const wdText = d => `${D.md(d)}（${D.wd(d)}）`;

function openSendDlg() {
  SEND.monday = sendMonday();
  drawSendDlg();
  $('senddlg').showModal();
}
function drawSendDlg() {
  const to = D.add(SEND.monday, DAYS - 1);
  $('send-body').innerHTML =
    `<h2>印刷・WORKSで送る</h2>` +
    `<div class="sd-week">送る2週：<button type="button" class="dbtn" data-sw="-7">◀</button><b>${wdText(SEND.monday)}〜${wdText(to)}</b><button type="button" class="dbtn" data-sw="7">▶</button></div>` +
    SHEETS.map(s => `<div class="sd-row"><div class="sd-name"><b class="dg">${s.name}</b><small>${s.note}</small></div>` +
      `<button type="button" class="dbtn" data-print="${s.key}">印刷</button>` +
      `<button type="button" class="dbtn primary" data-send="${s.key}">${SEND.test ? '自分あてに試し送り' : esc(s.to) + 'へ送る'}</button></div>`).join('') +
    `<label class="sd-test"><input type="checkbox" id="sd-test"${SEND.test ? ' checked' : ''}> ためしに自分あてに送る（宛先を全部「自分」にする）</label>` +
    `<p class="hint" id="sd-msg"></p>` +
    `<div class="acts"><span class="spacer"></span><button type="button" class="dbtn" id="sd-close">閉じる</button></div>`;
}

// 送る・印刷する1枚を作る（白い紙の見た目）
// 生産順の1枚（飛鳥・本社を左右に。メモも切らずに全部）
function queueSheetHtml(now) {
  const col = f => {
    const d = Q.data[f.id];
    if (!d) return '';
    const rs = qSched(f.id);
    const rows = rs.map((r, i) => {
      const it = r.item;
      const what = it.kind === '止め' ? '止め' : `${esc(it.species || '')}${it.length_m ? +it.length_m + 'M' : ''}`;
      const size = it.kind === '止め' ? esc(queueTitle(it)) : esc([diaText(it), qtyText(it)].filter(Boolean).join('　'));
      const memo = [kidoriText(it), it.memo].filter(Boolean).map(esc).join('<br>').replace(/\n/g, '<br>');
      return `<tr><td class="no">${i + 1}</td><td class="sp${it.species === '桧' ? ' hi' : ''}">${what}</td><td class="sz">${size}</td><td class="mm">${memo}</td>` +
        `<td class="wh">${slotText(r.from)}〜<br>${slotText(r.to)}</td><td class="dy">${halvesText(r.halves)}</td></tr>`;
    }).join('');
    const end = rs.length ? slotText(rs[rs.length - 1].to) : '―';
    return `<div class="qs-col"><div class="qs-h"><b>${esc(f.name)}</b><span>始まり ${slotText(slotWork(d.start || nowSlot(), Store.holidays, Store.stopSet(f.id)))}／終わり ${end}</span></div>` +
      `<table class="qs-t"><thead><tr><th>順</th><th>樹種</th><th>径・量</th><th>木取り・メモ</th><th>いつから</th><th>日数</th></tr></thead>` +
      `<tbody>${rows || '<tr><td colspan="6">（なし）</td></tr>'}</tbody></table></div>`;
  };
  return `<div class="sheet qsheet"><div class="sheet-head"><b>生産順</b><span>飛鳥・本社の挽く順</span><small>作成 ${now}</small></div>` +
    `<div class="qs-cols">${factories().map(col).join('')}</div>${keepPrintHtml(factories().map(f => f.id), true)}</div>`;
}

async function buildSheet(key) {
  const now = new Date().toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  if (key === 'queue') { await qLoadAll(); return { title: `生産順（飛鳥・本社） 作成 ${now}`, html: queueSheetHtml(now) }; }
  const from = SEND.monday, to = D.add(from, DAYS - 1);
  const sheet = SHEETS.find(x => x.key === key);
  const [all] = await Promise.all([Store.range(from, to), kLoad()]);
  const range = `${wdText(from)}〜${wdText(to)}`;
  if (key === 'all') {
    // 予定が1つもない段（尾鷲・新宮など）は1枚に載せない。そのぶん縦が空き、文字を大きく刷れる（2026-12-18 専務）
    const used = new Set(all.map(e => e.lane_id));
    const lanes = Store.lanes.filter(l => l.kind === '工場' || used.has(l.id));
    const opts = { from, days: DAYS, lanes, entries: all, holidays: Store.holidays, stops: Store.stopMap(), editable: false, showAll: false };
    return { title: `製材計画 ${range}`,
      html: `<div class="sheet"><div class="sheet-head"><b>製材計画</b><span>${range}</span><small>作成 ${now}</small></div>${renderWeekGrid(opts)}${keepPrintHtml(factories().map(f => f.id), true)}</div>` };
  }
  const lane = Store.lanes.find(l => l.name === sheet.lane);
  const opts = { from, days: DAYS, lanes: [lane], entries: all.filter(e => e.lane_id === lane.id), holidays: Store.holidays, stops: Store.stopMap(), editable: false, showAll: true };
  // 取れる時に取っておく：済にするまで、その工場の1枚の下に常に載せる（2026-12-09 専務）
  return { title: `${sheet.lane} 製材スケジュール ${range}`,
    html: `<div class="sheet one"><div class="sheet-head"><b>${sheet.lane} 製材スケジュール</b><span>${range}</span><small>作成 ${now}</small></div>${renderWeekGrid(opts)}${keepPrintHtml([lane.id], false)}</div>` };
}

async function printSheet(key) {
  const { html } = await buildSheet(key);
  const bw = (SHEETS.find(x => x.key === key) || {}).bw;
  $('printarea').innerHTML = `<div class="week${bw ? ' bw' : ''}">${html}</div>`;
  document.body.classList.add('print-sheet');
  $('senddlg').close();
  setTimeout(() => { window.print(); }, 50);
}
window.addEventListener('afterprint', () => { document.body.classList.remove('print-sheet'); $('printarea').innerHTML = ''; });

// 画面を画像（PNG）にする
async function sheetPng(html) {
  const box = document.createElement('div');
  box.className = 'shot';
  box.innerHTML = html;
  document.body.appendChild(box);
  try {
    await document.fonts.ready;
    // A4横（縦横比 1.41）より横長なら、幅を狭めて文字を大きくする（A4に合わせて縮める量が減る）
    let w = 1600;
    while (w > 1100 && box.offsetWidth / box.offsetHeight > 1.45) { w -= 100; box.style.width = w + 'px'; }
    if (w < 1600 && box.offsetWidth / box.offsetHeight < 1.3) box.style.width = (w + 100) + 'px';   // 詰めすぎて縦長になったら1段戻す
    // 印刷しても文字がぼけない解像度（横およそ4800px）
    // ただし縦に長い1枚で画素が増えすぎないよう、約1200万画素までに抑える（A4に刷るには十分）
    const scale = Math.min(3, Math.sqrt(1.2e7 / (box.offsetWidth * box.offsetHeight)));
    const canvas = await html2canvas(box, { backgroundColor: '#ffffff', scale, useCORS: true, logging: false });
    // 白黒にする（明るさだけ残す。薄い色は白に寄せて、文字をくっきり）
    const ctx = canvas.getContext('2d');
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const px = img.data;
    for (let i = 0; i < px.length; i += 4) {
      let y = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      y = y > 200 ? 255 - (255 - y) * 0.6 : y * 0.92;   // 地は明るく、文字・線は濃く
      px[i] = px[i + 1] = px[i + 2] = y;
    }
    ctx.putImageData(img, 0, 0);
    return canvas.toDataURL('image/png').split(',')[1];
  } finally { box.remove(); }
}

// PNG を A4 1枚の PDF にする（横長なら横向き・縦長なら縦向き。余白 8mm で全体が入る大きさ）
// LINE WORKS の画像ビューアで印刷できなくなったので、送るのは PDF だけにした（2026-12-18 専務）
async function pngToPdf(png) {
  const im = new Image();
  im.src = 'data:image/png;base64,' + png;
  await im.decode();
  const land = im.width >= im.height;
  const doc = new jspdf.jsPDF({ orientation: land ? 'landscape' : 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pw = land ? 297 : 210, ph = land ? 210 : 297, m = 8;
  const k = Math.min((pw - m * 2) / im.width, (ph - m * 2) / im.height);
  const w = im.width * k, h = im.height * k;
  doc.addImage(im, 'PNG', (pw - w) / 2, m, w, h, undefined, 'FAST');
  return doc.output('datauristring').split(',')[1];
}

async function sendSheet(key, btn) {
  const sheet = SHEETS.find(s => s.key === key);
  const target = SEND.test ? 'test' : (sheet.target || key);
  const who = SEND.test ? '自分あて（ためし）' : sheet.to;
  if (!confirm(`「${sheet.name}」を PDF にして、${who} へ WORKS で送ります。よろしいですか？`)) return;
  const msg = $('sd-msg');
  btn.disabled = true; msg.textContent = 'PDFを作っています…';
  try {
    const { title, html } = await buildSheet(key);
    const pdf = await pngToPdf(await sheetPng(html));
    msg.textContent = '送っています…';
    if (!Store.remote) { msg.textContent = '試作モードなので送りません（PDFは作れました）'; window._lastPdf = pdf; return; }
    const { data, error } = await Store.sb.functions.invoke('works_send', { body: { target, title, pdf } });
    if (error) {
      let m = error.message;
      try { const b = await error.context.json(); if (b && b.error) m = b.error; } catch (e) {}
      throw new Error(m);
    }
    msg.textContent = `${data.to} へ送りました`;
    toast(`${data.to} へ送りました`);
  } catch (e) { msg.textContent = '送れませんでした：' + e.message; }
  finally { btn.disabled = false; }
}

document.addEventListener('click', ev => {
  if (!ev.target.closest('#senddlg')) return;
  const sw = ev.target.closest('[data-sw]');
  if (sw) { SEND.monday = D.add(SEND.monday, Number(sw.dataset.sw)); drawSendDlg(); return; }
  const p = ev.target.closest('[data-print]');
  if (p) { printSheet(p.dataset.print); return; }
  const s = ev.target.closest('[data-send]');
  if (s) { sendSheet(s.dataset.send, s); return; }
  if (ev.target.closest('#sd-close')) $('senddlg').close();
});
document.addEventListener('change', ev => {
  if (ev.target.id === 'sd-test') { SEND.test = ev.target.checked; drawSendDlg(); }
});
