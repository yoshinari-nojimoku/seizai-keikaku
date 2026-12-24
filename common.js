// 専務用の画面（index.html）と閲覧ページ（view.html）で共通に使う部品
// ・日付の計算（すべて日本の暦日。時刻は使わない）
// ・週表（PC・印刷）と日ごとの一覧（スマホ）の組み立て

const WD = '日月火水木金土';

const D = {
  parse(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); },
  fmt(dt) { return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`; },
  add(s, n) { const dt = D.parse(s); dt.setDate(dt.getDate() + n); return D.fmt(dt); },
  diff(a, b) { return Math.round((D.parse(b) - D.parse(a)) / 86400000); },
  monday(s) { const dt = D.parse(s); dt.setDate(dt.getDate() - (dt.getDay() + 6) % 7); return D.fmt(dt); },
  today() { return D.fmt(new Date()); },
  md(s) { const dt = D.parse(s); return `${dt.getMonth() + 1}/${dt.getDate()}`; },
  wd(s) { return WD[D.parse(s).getDay()]; },
  isSun(s) { return D.parse(s).getDay() === 0; },
  isSat(s) { return D.parse(s).getDay() === 6; },
};

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// 樹種の色（nojimoku統一ルール：桧＝ピンク／杉＝水色）。両方・どちらもなし＝色なし
function speciesOf(body) {
  const h = /桧|檜|ヒノキ|ひのき/.test(body), s = /杉|スギ|すぎ/.test(body);
  return h && !s ? 'hinoki' : s && !h ? 'sugi' : '';
}

// イラスト（会社の画像生成「チャッピー」・画風いろ。2026-11-18 作成）
const ILLUST = {
  hero: 'https://nojimoku-image.nojimoku-image-worker.workers.dev/img/2026/11/20261118-213302-75c674ad2951f18be77b813b6ff1d998-1.jpg',
  taiko: 'https://nojimoku-image.nojimoku-image-worker.workers.dev/img/2026/11/20261118-213340-f761d4e24f2cec4dc630d371f2d47f0b-1.jpg',
  kozai: 'https://nojimoku-image.nojimoku-image-worker.workers.dev/img/2026/11/20261118-213406-1c3662ce39770c1a612545aae8e57371-1.jpg',
  saw: 'https://nojimoku-image.nojimoku-image-worker.workers.dev/img/2026/11/20261118-231555-b20bf7a31f32ab20fa2cbc59292ed821-1.jpg',
  truck: 'https://nojimoku-image.nojimoku-image-worker.workers.dev/img/2026/11/20261118-231652-76574da1b7ff43ca8bfa96a715c3cf44-2.jpg',
  kiln: 'https://nojimoku-image.nojimoku-image-worker.workers.dev/img/2026/11/20261122-151858-c0a260a1bda5a3d0b1b8a06e49e5723f-2.jpg',
  logs: 'https://nojimoku-image.nojimoku-image-worker.workers.dev/img/2026/11/20261118-213434-f1c3e098bab459567c4e5f345f30bdff-1.jpg',
};

// 半日（0＝午前・1＝午後）。古いデータに無ければまる1日とみなす
const HALF = ['午前', '午後'];
const fh = e => (e.from_half ?? 0), th = e => (e.to_half ?? 1);
const startKey = e => e.date_from + fh(e), endKey = e => e.date_to + th(e);   // 文字の大小で前後が比べられる

// 1つの段の中で、期間が重なるカードを別の行（トラック）に振り分ける（工場は半日単位・ほかの段は1日単位）
function packTracks(list, daily = false) {
  const sk = daily ? (e => e.date_from) : startKey, ek = daily ? (e => e.date_to) : endKey;
  const sorted = [...list].sort((a, b) => sk(a).localeCompare(sk(b)) || ek(b).localeCompare(ek(a)));
  const ends = [];
  for (const e of sorted) {
    let t = ends.findIndex(end => end < sk(e));
    if (t < 0) { t = ends.length; ends.push(ek(e)); } else ends[t] = ek(e);
    e._track = t;
  }
  return { cards: sorted, tracks: ends.length };
}

// 期間の書き方：まる1日なら何も出さない／半日なら「午前」「午後」／何日かなら「11/17午後〜11/18午前」
function spanText(e, daily = false) {
  if (daily) return e.date_to > e.date_from ? `${D.md(e.date_from)}〜${D.md(e.date_to)}` : '';
  if (e.date_to > e.date_from) return `${D.md(e.date_from)}${fh(e) ? '午後' : ''}〜${D.md(e.date_to)}${th(e) ? '' : '午前'}`;
  if (fh(e) === th(e)) return HALF[fh(e)];
  return '';
}

// 表示する段：使っている段は全部。使っていない段は、その期間にカードがあるときだけ
function visibleLanes(lanes, entries, showAll) {
  const used = new Set(entries.map(e => e.lane_id));
  return lanes.filter(l => l.active || used.has(l.id) || showAll).sort((a, b) => a.sort - b.sort);
}

function dayClass(day, holidays) {
  const c = [];
  if (D.isSun(day) || holidays[day]) c.push('off');
  else if (D.isSat(day)) c.push('sat');
  if (day === D.today()) c.push('today');
  return c.join(' ');
}

// カードの中身にメリハリ：1行目＝大きく（先頭の樹種はさらに大きく）、2行目から＝小さく
// 運送会社の名前（赤で目立たせる）。過去8年の計画に出てくる会社＋「〜運輸／〜運送」で終わる名前
const CARRIER_RE = /(ライズ|中野|[一-龥ァ-ヶ]{2}(?:運輸|運送|急便|物流|陸運))/g;
const carrier = h => h.replace(CARRIER_RE, '<span class="c-carrier">$1</span>');
function bodyHtml(body) {
  const lines = String(body ?? '').split(/\r?\n/);
  const first = carrier(esc(lines[0])).replace(/^(\s*)(桧|檜|杉|ヒノキ|スギ)/, '$1<span class="c-sp">$2</span>');
  const rest = lines.slice(1).map(l => carrier(esc(l))).join('<br>');
  return `<div class="c-title">${first}</div>${rest ? `<div class="c-rest">${rest}</div>` : ''}`;
}

function cardInner(e, rangeFrom, rangeTo, daily = false) {
  const cutL = e.date_from < rangeFrom, cutR = e.date_to > rangeTo;
  const sp = spanText(e, daily), span = sp ? `<span class="c-span">${sp}</span>` : '';
  const st = e.status !== '予定' ? `<span class="c-st">${esc(e.status)}</span>` : '';
  const auto = e.source === 'queue' ? '<span class="c-auto">自動</span>' : '';
  return `${cutL ? '<span class="c-cut">◀</span>' : ''}${auto}${st}${span}<div class="c-body">${bodyHtml(e.body)}</div>${cutR ? '<span class="c-cut r">▶</span>' : ''}`;
}

function cardClass(e) {
  const stop = e.source === 'queue' && !speciesOf(e.body) ? 'stop' : '';
  return ['card', speciesOf(e.body), stop, e.status === '済' ? 'done' : '', e.status === '中止' ? 'cancel' : '', e.color ? 'hl' : ''].join(' ');
}

// 隠した日を除いた、表に出す日の並び
const shownDays = (from, days, hidden) => Array.from({ length: days }, (_, i) => D.add(from, i)).filter(d => !hidden.has(d));
const hideBtn = d => `<button class="g-hide" data-hide-day="${d}" title="${D.md(d)}（${D.wd(d)}）を隠す" aria-label="${D.md(d)}を隠す">×</button>`;

// 週表（段×日）。1日を午前・午後の2マスに分ける。何週でも横に1枚でつなげる
// editable なら空いたマスを押してカードを足せる
function renderWeekGrid({ from, days = 7, lanes, entries, holidays = {}, stops = {}, editable = false, showAll = false, hidden = new Set() }) {
  const to = D.add(from, days - 1);
  // hidden＝「×」で隠した日（予定表の画面だけ。印刷・送る画像は渡さないので全部の日が出る）
  const dayList = shownDays(from, days, hidden);
  const inRange = entries.filter(e => dayList.some(d => e.date_from <= d && e.date_to >= d));
  const ls = visibleLanes(lanes, inRange, showAll);
  const cut = i => dayList[i] !== (i ? D.add(dayList[i - 1], 1) : from);   // 左どなりに隠した日がある
  const wk = i => (i > 0 && D.monday(dayList[i]) !== D.monday(dayList[i - 1]) ? ' wk' : '');   // 週の変わり目（月曜の左）に太い線
  let html = `<div class="grid" style="--cols:${dayList.length * 2}">`;
  html += `<div class="g-corner" style="grid-row:1 / span 2">${D.md(from)}〜${D.md(to)}</div>`;
  dayList.forEach((d, i) => {
    html += `<div class="g-day ${dayClass(d, holidays)}${wk(i)}${cut(i) ? ' cut' : ''}" style="grid-row:1;grid-column:${i * 2 + 2} / span 2">${D.md(d)}<small>${D.wd(d)}${holidays[d] ? '・' + esc(holidays[d]) : ''}</small>${editable ? hideBtn(d) : ''}</div>`;
    HALF.forEach((h, k) => {
      html += `<div class="g-half ${dayClass(d, holidays)}${k ? ' pm' : wk(i)}" style="grid-row:2;grid-column:${i * 2 + 2 + k}">${h}</div>`;
    });
  });
  let row = 3;
  for (const lane of ls) {
    const factory = lane.kind === '工場';
    const daily = !factory;   // 工場（飛鳥・本社）だけ午前・午後。ほかの段は1日単位
    const { cards, tracks } = packTracks(inRange.filter(e => e.lane_id === lane.id), daily);
    // どの段も1段。重なるカードがあるときだけ行が増える（空いたマスを押して足す）
    const n = Math.max(1, tracks);
    const empty = !cards.length && !factory ? ' empty' : '';   // 空の段（印刷では省く。工場は空でも残す）
    html += `<div class="g-lane k-${esc(lane.kind)}${empty}" style="grid-row:${row} / span ${n + (factory ? 1 : 0)}">${esc(lane.name)}</div>`;
    if (factory) {
      // 製材機を止める日の行（押すと止める／もう一度押すと戻す）
      dayList.forEach((d, i) => {
        for (let k = 0; k < 2; k++) {
          const lb = stops[`${lane.id}|${d}|${k}`];
          html += `<div class="g-stop${lb ? ' on' : ''}${k ? ' pm' : wk(i)}${isOffDay(d, holidays) ? ' off' : ''}" style="grid-row:${row};grid-column:${i * 2 + 2 + k}"` +
            (editable ? ` data-stop-lane="${lane.id}" data-date="${d}" data-half="${k}" title="${D.md(d)} ${HALF[k]}：${lb ? esc(lb) + '（押すと戻す）' : '押すと製材機を止める'}"` : (lb ? ` title="${esc(lb)}"` : '')) +
            `>${lb ? (k === 0 || !stops[`${lane.id}|${d}|0`] ? esc(lb.slice(0, 6)) : '') : ''}</div>`;
        }
      });
      row += 1;
    }
    for (let t = 0; t < n; t++) {
      if (daily) {   // 1日＝1マス
        dayList.forEach((d, i) => {
          html += `<div class="g-cell ${dayClass(d, holidays)}${wk(i)}${t === n - 1 ? ' last' : ''}${empty}" style="grid-row:${row + t};grid-column:${i * 2 + 2} / span 2"` +
            (editable ? ` data-lane="${lane.id}" data-date="${d}" data-half="0" title="${D.md(d)}"` : '') + '></div>';
        });
        continue;
      }
      dayList.forEach((d, i) => {
        for (let k = 0; k < 2; k++) {
          const stopped = factory && stops[`${lane.id}|${d}|${k}`] ? ' stopped' : '';
          html += `<div class="g-cell frow ${dayClass(d, holidays)}${k ? ' pm' : wk(i)}${t === n - 1 ? ' last' : ''}${empty}${stopped}" style="grid-row:${row + t};grid-column:${i * 2 + 2 + k}"` +
            (editable ? (factory ? ` data-stop-lane="${lane.id}" data-date="${d}" data-half="${k}" title="${D.md(d)} ${HALF[k]}：押すと製材機を止める／戻す"`
                                 : ` data-lane="${lane.id}" data-date="${d}" data-half="${k}" title="${D.md(d)} ${HALF[k]}"`) : '') + '></div>';
        }
      });
    }
    for (const e of cards) {
      // 見えている日の中での始まりと終わり（始まり・終わりの日を隠しているときは、となりの見えている日の端まで）
      const a = dayList.findIndex(d => d >= e.date_from), z = dayList.findLastIndex(d => d <= e.date_to);
      const c1 = a * 2 + (!daily && dayList[a] === e.date_from ? fh(e) : 0) + 2;
      const c2 = z * 2 + (!daily && dayList[z] === e.date_to ? th(e) : 1) + 3;
      // 半日分しか見えない細いカードは、印刷で文字が1字ずつ折り返して段が縦に伸びる（2026-12-18 専務）→ thin で頭だけ見せる
      const thin = factory && c2 - c1 <= 1 ? ' thin' : '';
      html += `<div class="${cardClass(e)}${factory ? ' fcard' : ''}${thin}" data-id="${e.id}" style="grid-row:${row + e._track};grid-column:${c1} / ${c2}">${cardInner(e, from, to, daily)}</div>`;
    }
    row += n;
  }
  html += '</div>';
  return html;
}

// スマホ用：日ごとの一覧
function renderDayList({ from, days, lanes, entries, holidays = {}, stops = {}, editable = false, hidden = new Set() }) {
  const byId = Object.fromEntries(lanes.map(l => [l.id, l]));
  let html = '<div class="daylist">';
  for (const d of shownDays(from, days, hidden)) {
    const todays = entries.filter(e => e.date_from <= d && e.date_to >= d)
      .sort((a, b) => (byId[a.lane_id]?.sort ?? 999) - (byId[b.lane_id]?.sort ?? 999) || startKey(a).localeCompare(startKey(b)));
    html += `<section class="dl-day ${dayClass(d, holidays)}"><h3>${D.md(d)}<small>（${D.wd(d)}）${holidays[d] ? esc(holidays[d]) : ''}</small>` +
      (editable ? `<button class="dl-add" data-date="${d}">＋</button>${hideBtn(d)}` : '') + '</h3>';
    const stopNames = lanes.filter(l => l.kind === '工場').map(l => {
      const a = stops[`${l.id}|${d}|0`], p = stops[`${l.id}|${d}|1`];
      return a || p ? `${esc(l.name)}：${esc(a || p)}（${a && p ? '1日' : a ? '午前' : '午後'}）` : '';
    }).filter(Boolean);
    if (stopNames.length) html += `<p class="dl-stop">■ 製材機を止める　${stopNames.join('　')}</p>`;
    if (!todays.length) html += '<p class="dl-none">予定なし</p>';
    let last = null;
    for (const e of todays) {
      const lane = byId[e.lane_id];
      if (lane && lane.id !== last) { html += `<div class="dl-lane k-${esc(lane.kind)}">${esc(lane.name)}</div>`; last = lane.id; }
      html += `<div class="${cardClass(e)}" data-id="${e.id}">${cardInner(e, d, d, !lane || lane.kind !== '工場').replace(/<span class="c-cut[^>]*>.<\/span>/g, '')}</div>`;
    }
    html += '</section>';
  }
  return html + '</div>';
}

// 週表を出す（2週でも横に1枚でつなげる。印刷も1枚）
function renderWeeks(opts) {
  return `<div class="week block">${renderWeekGrid(opts)}</div>`;
}

// ===== 飛鳥・本社の段の高さを一定にして、表が画面いっぱいに収まるようにする =====
// 文字があふれたカードは下を切り、「…」の印を出す（押すとポップアップで全部見られる）
function fitFactoryRows(root) {
  // 飛鳥・本社の2段がちょうど1画面に入る高さにする（その下の段はスクロールで見る）
  const grid = root.querySelector('.weeks .grid');
  if (!grid || !grid.offsetParent || window.matchMedia('print').matches) return;
  const cells = [...grid.querySelectorAll('.g-cell.frow')];
  const n = new Set(cells.map(c => c.style.gridRow)).size;
  if (!n) return;
  const base = 100;
  grid.style.setProperty('--frow', base + 'px');
  const bottom = Math.max(...cells.map(c => c.getBoundingClientRect().bottom)) + window.scrollY;   // 本社の段の下
  const frow = Math.max(110, Math.floor(base + (window.innerHeight - 24 - bottom) / n));
  grid.style.setProperty('--frow', frow + 'px');
  grid.querySelectorAll('.card.fcard').forEach(c => c.classList.toggle('clip', c.scrollHeight > c.clientHeight + 2));
}

// ===== カードを押したときのポップアップ（全文を見る） =====
function closeCardPop() { document.querySelectorAll('.cardpop').forEach(p => p.remove()); }
function showCardPop(e, anchor, lanes, onEdit) {
  closeCardPop();
  const lane = (lanes || []).find(l => l.id === e.lane_id);
  const daily = !lane || lane.kind !== '工場';
  const sp = spanText(e, daily) || (D.md(e.date_from) + (daily ? '' : (fh(e) === th(e) ? HALF[fh(e)] : '')));
  const pop = document.createElement('div');
  pop.className = 'cardpop block';
  pop.innerHTML = `<div class="cp-head"><b>${esc(lane ? lane.name : '')}</b><span>${esc(sp)}</span>` +
    `<button type="button" class="cp-x" title="閉じる">×</button></div>` +
    `<div class="${cardClass(e)} cp-card">${cardInner(e, e.date_from, e.date_to, daily)}</div>` +
    (onEdit ? `<div class="cp-acts"><button type="button" class="cp-edit">${e.source === 'queue' ? '生産順で直す' : '直す'}</button></div>` : '');
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  const w = pop.offsetWidth, h = pop.offsetHeight;
  let x = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
  let y = r.bottom + 6;
  if (y + h > window.innerHeight - 8) y = Math.max(8, r.top - h - 6);
  pop.style.left = x + 'px'; pop.style.top = y + 'px';
  pop.querySelector('.cp-x').onclick = closeCardPop;
  if (onEdit) pop.querySelector('.cp-edit').onclick = () => { closeCardPop(); onEdit(); };
}
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') closeCardPop(); });
document.addEventListener('click', ev => {
  if (!ev.target.closest('.cardpop') && !ev.target.closest('.weeks .card')) closeCardPop();
}, true);

// 印刷：A4横1枚に収まるよう、週表を縮める（はみ出すときだけ）
(function () {
  const PAGE_H = (210 - 14) / 25.4 * 96;   // A4横の高さ−余白（px）
  function fit() {
    document.querySelectorAll('.week').forEach(w => {
      w.style.zoom = '';
      const head = w.querySelector('.print-head');
      const avail = PAGE_H - (head ? head.offsetHeight + 8 : 0) - 4;
      const fits = z => { w.style.zoom = String(z); return w.getBoundingClientRect().height <= avail; };
      if (fits(1)) { w.style.zoom = ''; return; }
      let lo = 0.45, hi = 1;   // 収まるいちばん大きい倍率を探す（縮めると横に広がって行が減るので、割り算では決まらない）
      for (let i = 0; i < 8; i++) { const m = (lo + hi) / 2; if (fits(m)) lo = m; else hi = m; }
      w.style.zoom = String(lo);
    });
  }
  function unfit() { document.querySelectorAll('.week').forEach(w => { w.style.zoom = ''; }); }
  const mq = window.matchMedia('print');
  mq.addEventListener('change', e => (e.matches ? fit() : unfit()));
  window.addEventListener('beforeprint', fit);
  window.addEventListener('afterprint', unfit);
})();

// ===== 生産順 → 予定表のバー =====
// 半日の枠 {day, half}。日曜・社休日は飛ばす
const isOffDay = (day, holidays) => D.isSun(day) || !!holidays[day];
const slotNext = s => (s.half ? { day: D.add(s.day, 1), half: 0 } : { day: s.day, half: 1 });
// stops＝その工場の止める半日（Set of '日|半日'）
function slotWork(s, holidays, stops) {
  let x = { ...s };
  for (let i = 0; i < 400; i++) {
    if (isOffDay(x.day, holidays)) x = { day: D.add(x.day, 1), half: 0 };
    else if (stops && stops.has(`${x.day}|${x.half}`)) x = slotNext(x);
    else break;
  }
  return x;
}
const slotKey = s => s.day + s.half;
const slotText = s => `${D.md(s.day)}${HALF[s.half]}`;

// 径の書き方：24〜26 → 「24-26㎝」、下だけ → 「30㎝↑」、上だけ → 「22㎝↓」
function diaText(it) {
  if (!it.dia_from && !it.dia_to) return '';
  if (it.dia_from && !it.dia_to) return `${it.dia_from}㎝↑`;
  if (!it.dia_from) return `${it.dia_to}㎝↓`;
  if (it.dia_from === it.dia_to) return `${it.dia_from}㎝`;
  return `${it.dia_from}-${it.dia_to}㎝`;
}
const qtyText = it => (it.unit === '未定' ? '量未定' : it.qty ? `${+it.qty}${it.unit === '㎥' ? '㎥' : '本'}` : '');
// 生産順カードの見出し（予定表のバーの1行目にもなる）
function queueTitle(it) {
  if (it.kind === '止め') return it.memo.split(/\r?\n/)[0] || '止め';
  return [`${it.species || ''}${it.length_m ? +it.length_m + 'M' : ''}`, diaText(it), qtyText(it)].filter(Boolean).join(' ');
}
// タイコ後木取り → 1行の文字（予定表のバーの2行目・生産順のカードに出す）
const GRADES = ['節', 'ム・上', '赤節', '赤ム・上', '特一等'];
// 等級の欄：赤ム・上は杉のときだけ
const gradesFor = species => GRADES.filter(g => g !== '赤ム・上' || species === '杉');
function kidoriText(it) {
  const k = it.kidori;
  if (!k || !k.mode) return '';
  if (k.mode === '構造材') return (k.sizes || []).length ? '構造材 ' + k.sizes.join('・') : '構造材';
  const g = gradesFor(it.species).filter(x => k.grades && k.grades[x]).map(x => `${x}${k.grades[x]}㎜`);
  return [k.taiko ? `タイコ${k.taiko}` : 'タイコ', g.join('・')].filter(Boolean).join('：');
}
function queueBody(it) {
  if (it.kind === '止め') return it.memo || '止め';
  return [queueTitle(it), kidoriText(it), it.memo].filter(Boolean).join('\n');
}

// 挽く速さ（本/日・㎥/日）を探す：工場×樹種×長さ×径級 → 工場×樹種×長さ → 工場×樹種 → 工場
function findSpeed(speed, factory, it) {
  const rows = speed.filter(r => r.factory === factory);
  const sp = it.species || '*', len = Number(it.length_m || 0);
  const dia = it.dia_from && it.dia_to ? (it.dia_from + it.dia_to) / 2 : (it.dia_from ? it.dia_from + 2 : it.dia_to ? it.dia_to - 2 : 0);
  const exact = rows.filter(r => r.species === sp && Number(r.length_m) === len && r.dia_cm > 0);
  if (dia && exact.length) {
    const best = exact.reduce((a, b) => (Math.abs(b.dia_cm - dia) < Math.abs(a.dia_cm - dia) ? b : a));
    return { ...best, level: `${factory}の${sp}${len}M ${best.dia_cm}㎝` };
  }
  const byLen = rows.find(r => r.species === sp && Number(r.length_m) === len && r.dia_cm === 0);
  if (byLen) return { ...byLen, level: `${factory}の${sp}${len}M（径はまとめ）` };
  const bySp = rows.find(r => r.species === sp && Number(r.length_m) === 0 && r.dia_cm === 0);
  if (bySp) return { ...bySp, level: `${factory}の${sp}（まとめ）` };
  const any = rows.filter(r => r.dia_cm === 0 && Number(r.length_m) === 0);
  if (any.length) return { ...any[0], level: `${factory}（まとめ）` };
  return null;
}

// 1枚のカードにかかる半日の数（手で決めていればそれ）
function estimateHalves(it, factory, speed) {
  if (it.halves_manual) return { halves: it.halves_manual, manual: true };
  if (it.kind === '止め') return { halves: 2, manual: false };
  if (it.unit === '未定') return { halves: 1, manual: false, undecided: true };   // 量が未定 → 1マス（半日）
  const s = findSpeed(speed, factory, it);
  if (!s || !it.qty) return { halves: 2, manual: false, speed: s };
  const perDay = it.unit === '㎥' ? Number(s.m3_day) : Number(s.per_day);
  if (!perDay) return { halves: 2, manual: false, speed: s };
  return { halves: Math.max(1, Math.round(Number(it.qty) / perDay * 2)), manual: false, speed: s, perDay };
}
const halvesText = h => (h % 2 ? (h === 1 ? '半日' : `${(h / 2).toFixed(1)}日`) : `${h / 2}日`);

// 生産順を上から並べる。start＝最初のカードが始まる枠
function scheduleQueue(items, start, factory, holidays, speed, stops) {
  let s = slotWork(start, holidays, stops);
  return items.map(it => {
    const est = estimateHalves(it, factory, speed);
    const from = s;
    let to = s;
    for (let k = 1; k < est.halves; k++) to = slotWork(slotNext(to), holidays, stops);
    s = slotWork(slotNext(to), holidays, stops);
    return { item: it, from, to, ...est };
  });
}
