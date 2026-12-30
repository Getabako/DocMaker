/* 資料メーカー — UI（依存なし） */
(function () {
  'use strict';
  var ASHURA_URL = 'https://service.if-juku.net/Ashura';
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ic(name) { return '<svg class="ic"><use href="#i-' + name + '"/></svg>'; }
  function api(url, opts) {
    return fetch(url, opts).then(function (r) { return r.json(); })
      .then(function (d) { if (d && d.locked) showLocked(d.error); return d; }); // 会員でないときに作る操作をして断られた
  }
  function postJSON(url, body, method) {
    return api(url, { method: method || 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  }
  function fmtDate(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    var z = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '/' + z(d.getMonth() + 1) + '/' + z(d.getDate()) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes());
  }
  // 画面の下に出す短いお知らせ（ブラウザの小窓は使わない）
  var toastTimer = null;
  function say(text, bad) {
    var t = $('toast');
    t.innerHTML = ic(bad ? 'alert' : 'check') + '<span>' + esc(text) + '</span>';
    t.className = 'toast' + (bad ? ' ng' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.add('hidden'); }, bad ? 7000 : 4000);
  }

  // ---------- ライセンス ----------
  var license = { mode: 'free', message: '', joinUrl: ASHURA_URL };
  function isFree() { return license.mode !== 'full'; }
  function renderLicense() {
    // 会員のときは何も出さない。会員でないときだけ「会員専用」の案内（メール認証・会員に戻る）を上に出す
    $('license-banner').className = 'license-banner hidden';
    $('activate-panel').classList.toggle('hidden', !isFree());
    $('activate-join').href = license.joinUrl || ASHURA_URL;
  }
  // 会員でないときに作る操作をしようとして断られたら、上の案内へ戻して断りの文を出す
  function showLocked(text) {
    var m = $('activate-msg');
    m.textContent = text || license.message || '会員専用です。続きを作るには会員に戻ってください。';
    m.className = 'activate-msg ng';
    $('activate-panel').classList.remove('hidden');
    $('activate-panel').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  api('/api/license').then(function (j) {
    license = { mode: j.mode || 'free', message: j.message || '', joinUrl: j.joinUrl || ASHURA_URL };
  }).catch(function () {
    license.message = '会員の確認ができませんでした。画面を開き直してください。';
  }).then(renderLicense);

  (function setupActivate() {
    var btn = $('activate-btn');
    function showMsg(text, ok) { var m = $('activate-msg'); m.textContent = text; m.className = 'activate-msg ' + (ok ? 'ok' : 'ng'); }
    function activate() {
      var email = ($('activate-email').value || '').trim();
      if (!email) { showMsg('メールアドレスを入力してください。', false); return; }
      btn.disabled = true;
      postJSON('/api/activate', { email: email }).then(function (d) {
        if (d && d.activated) {
          showMsg(d.message, true);
          return api('/api/license').then(function (j) { license = { mode: j.mode, message: j.message, joinUrl: j.joinUrl || ASHURA_URL }; renderLicense(); });
        }
        showMsg((d && d.message) || '認証に失敗しました。', false);
      }).catch(function () { showMsg('認証サーバに接続できませんでした。', false); })
        .then(function () { btn.disabled = false; });
    }
    btn.addEventListener('click', activate);
    $('activate-email').addEventListener('keydown', function (e) { if (e.key === 'Enter') activate(); });
  })();

  // ---------- タブ ----------
  var views = ['make', 'list', 'detail', 'settings'];
  function showView(name) {
    views.forEach(function (v) { $('view-' + v).classList.toggle('hidden', v !== name); });
    document.querySelectorAll('.tab').forEach(function (t) { t.classList.toggle('active', t.dataset.view === name || (name === 'detail' && t.dataset.view === 'list')); });
    if (name !== 'detail') currentDetailId = null;
    if (name === 'list') loadProjects();
    if (name === 'settings') loadConfig();
    window.scrollTo(0, 0);
  }
  document.querySelectorAll('.tab').forEach(function (t) { t.addEventListener('click', function () { showView(t.dataset.view); }); });
  $('btn-back').addEventListener('click', function () { showView('list'); });

  // ---------- 設定・環境 ----------
  var meta = { themes: {}, flyerSizes: {}, kinds: {} };
  var config = {};
  function fillSelect(sel, obj, labelKey, current) {
    sel.innerHTML = Object.keys(obj).map(function (k) { return '<option value="' + esc(k) + '">' + esc(labelKey ? (obj[k][labelKey] || obj[k].label || k) : obj[k]) + '</option>'; }).join('');
    if (current && obj[current]) sel.value = current;
  }
  function loadConfig() {
    return api('/api/config').then(function (d) {
      config = d.config || {};
      meta = { themes: d.themes || {}, flyerSizes: d.flyerSizes || {}, kinds: d.kinds || {} };
      fillSelect($('f-theme'), meta.themes, 'name', config.theme);
      fillSelect($('s-theme'), meta.themes, 'name', config.theme);
      fillSelect($('f-size'), meta.flyerSizes, 'name', 'a4');
      $('s-datadir').value = config.dataDir || '';
      $('s-chrome').value = config.chromePath || '';
      $('s-org').value = config.organization || '';
      $('s-contact').value = config.contact || '';
      $('s-model').value = config.codexModel || '';
      $('config-path').textContent = d.configPath || '';
      if (!$('f-from').value && config.organization) $('f-from').value = config.organization;
      renderEnv(d.env || {});
    });
  }
  function renderEnv(env) {
    var rows = [
      ['Codex（作るのに使います）', env.codex, '玉手箱から Codex を入れて、ChatGPT のアカウントでログインしてください'],
      ['PDF にするブラウザ', env.chrome, 'Google Chrome を入れると、PDF まで作れます'],
    ];
    $('env-check').innerHTML = rows.map(function (r) {
      return '<div class="env-row ' + (r[1] ? 'ok' : 'ng') + '">' + ic(r[1] ? 'check' : 'alert') + '<span>' + esc(r[0]) + (r[1] ? '' : '<br><span class="note">' + esc(r[2]) + '</span>') + '</span></div>';
    }).join('');
    var warn = $('env-warning');
    if (!env.codex) { warn.textContent = 'Codex が見つかりません。作るには Codex（ChatGPT のサブスク）が必要です。'; warn.classList.remove('hidden'); }
    else if (!env.chrome) { warn.textContent = 'Google Chrome か Edge が見つかりません。画像や Excel は作れますが、PDF は作れません。'; warn.classList.remove('hidden'); }
    else warn.classList.add('hidden');
  }
  $('btn-save-settings').addEventListener('click', function () {
    postJSON('/api/config', {
      dataDir: $('s-datadir').value, chromePath: $('s-chrome').value, organization: $('s-org').value,
      contact: $('s-contact').value, theme: $('s-theme').value, codexModel: $('s-model').value,
    }).then(function (d) {
      if (d.locked) return;
      $('settings-msg').textContent = d.ok ? '保存しました' : (d.error || '保存できませんでした');
      if (d.ok) { config = d.config; $('s-datadir').value = config.dataDir || ''; renderEnv(d.env || {}); }
    });
  });
  $('btn-open-data').addEventListener('click', function () { postJSON('/api/open-data-dir'); });
  loadConfig().then(applyKind);

  // ---------- 作る ----------
  var kind = 'proposal';
  var MEMO_LABELS = { proposal: '内容メモ', flyer: '内容メモ（伝えたいこと）', slides: '内容メモ（説明したいこと）', sheet: '内容メモ（表にしたいこと）' };
  var KIND_NAMES = { proposal: '企画書', flyer: 'チラシ', slides: '説明資料', sheet: '一覧表' };
  var WAIT_NOTES = { proposal: '1〜3 分でできます', flyer: '3〜5 分でできます', slides: '1 枚につき 1〜2 分かかります', sheet: '1〜3 分でできます' };
  function applyKind() {
    document.querySelectorAll('.kind').forEach(function (b) { b.classList.toggle('active', b.dataset.kind === kind); });
    document.querySelectorAll('[data-for]').forEach(function (el) {
      el.classList.toggle('hidden', el.dataset.for.split(' ').indexOf(kind) < 0);
    });
    $('memo-label').textContent = MEMO_LABELS[kind];
    $('submit-label').textContent = KIND_NAMES[kind] + 'を作る';
    $('submit-note').textContent = WAIT_NOTES[kind];
  }
  document.querySelectorAll('.kind').forEach(function (b) { b.addEventListener('click', function () { kind = b.dataset.kind; applyKind(); }); });
  applyKind();

  // 参考画像（ロゴ・キャラクター）: 場所を文字で打たずに「画像を選ぶ」で渡す
  var refs = [];
  function renderRefs() {
    $('ref-list').innerHTML = refs.map(function (r, i) {
      return '<span class="ref-item">' + ic('image') + '<span class="rn">' + esc(r.name) + '</span><button type="button" class="ref-del" data-i="' + i + '" aria-label="この画像を外す">' + ic('x') + '</button></span>';
    }).join('');
    $('ref-list').querySelectorAll('.ref-del').forEach(function (b) { b.addEventListener('click', function () { refs.splice(parseInt(b.dataset.i, 10), 1); renderRefs(); }); });
  }
  $('btn-ref').addEventListener('click', function () { $('f-ref-file').click(); });
  $('f-ref-file').addEventListener('change', function () {
    var files = Array.prototype.slice.call($('f-ref-file').files || []);
    var chain = Promise.resolve();
    files.forEach(function (f) {
      chain = chain.then(function () {
        return api('/api/ref-image?name=' + encodeURIComponent(f.name), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: f })
          .then(function (d) { if (d.ok) { refs.push({ path: d.path, name: d.name }); renderRefs(); } else if (!d.locked) say(d.error || '画像を受け取れませんでした', true); });
      });
    });
    chain.catch(function () { say('画像を受け取れませんでした', true); }).then(function () { $('f-ref-file').value = ''; });
  });

  function collectBrief() {
    var v = function (id) { return ($(id).value || '').trim(); };
    var brief = {
      title: v('f-title'), to: v('f-to'), from: v('f-from'), audience: v('f-audience'), purpose: v('f-purpose'),
      avoid: v('f-avoid'), tone: v('f-tone'), mustInclude: v('f-must'), extra: v('f-extra'), memo: v('f-memo'),
    };
    if (kind === 'proposal') { brief.docType = v('f-doctype'); brief.length = v('f-length'); brief.theme = v('f-theme'); }
    if (kind === 'sheet') { brief.theme = v('f-theme'); }
    if (kind === 'flyer' || kind === 'slides') { brief.style = v('f-style'); brief.colors = v('f-colors'); brief.refImages = refs.map(function (r) { return r.path; }); }
    if (kind === 'flyer') {
      brief.size = v('f-size');
      brief.eventDate = v('f-edate'); brief.eventPlace = v('f-eplace'); brief.eventTarget = v('f-etarget'); brief.eventCapacity = v('f-ecap');
      brief.eventFee = v('f-efee'); brief.eventApply = v('f-eapply'); brief.eventHost = v('f-ehost'); brief.eventNote = v('f-enote');
    }
    if (kind === 'slides') { brief.count = parseInt(v('f-count'), 10) || 8; brief.durationMin = parseInt(v('f-duration'), 10) || 10; }
    return brief;
  }
  $('btn-submit').addEventListener('click', function () {
    var brief = collectBrief();
    if (!brief.memo && !brief.purpose) { say('内容メモを書いてください', true); $('f-memo').focus(); return; }
    var btn = $('btn-submit');
    btn.disabled = true;
    postJSON('/api/create', { kind: kind, brief: brief }).then(function (d) {
      if (d.locked) return; // 上の「会員専用」の案内に断りの文を出してある
      if (d.error) { say(d.error, true); return; }
      pollJobs();
      $('jobs-card').scrollIntoView({ behavior: 'smooth' });
    }).catch(function () { say('送れませんでした。もう一度押してください', true); }).then(function () { btn.disabled = false; });
  });

  // ---------- 進み具合 ----------
  var jobTimer = null;
  var lastJobs = [];
  function jobHtml(j, withOpen) {
    var active = j.stage !== 'done' && j.stage !== 'error';
    return '<div class="job ' + esc(j.stage) + '">' +
      '<div class="jl"><span class="jt">' + esc(j.label) + '</span><span class="js">' + (j.progress || 0) + '%</span></div>' +
      '<div class="bar' + (active ? ' run' : '') + '"><i style="width:' + (j.progress || 0) + '%"></i></div>' +
      '<div class="jd">' + (j.stage === 'done' ? ic('check') : j.stage === 'error' ? ic('alert') : '') + esc(j.stage === 'error' ? 'うまくいきませんでした' : j.stageLabel) + (j.detail ? ' ' + esc(j.detail) : '') + '</div>' +
      (j.error ? '<div class="je">' + esc(j.error) + '</div>' : '') +
      (withOpen && j.stage === 'done' ? '<button type="button" class="secondary" data-open="' + esc(j.projectId) + '">ひらく' + ic('open') + '</button>' : '') +
      '</div>';
  }
  function renderJobs(jobs) {
    var box = $('jobs');
    if (!jobs.length) { box.innerHTML = '<p class="note">作りはじめると、ここに進み具合が出ます。</p>'; return; }
    box.innerHTML = jobs.slice(0, 12).map(function (j) { return jobHtml(j, true); }).join('');
    box.querySelectorAll('[data-open]').forEach(function (b) { b.addEventListener('click', function () { openDetail(b.dataset.open); }); });
  }
  // ひらいている資料を直している間は、その画面にも進み具合を出す
  function renderDetailJob(jobs) {
    var box = $('d-job');
    if (!box) return;
    var j = jobs.find(function (x) { return x.projectId === currentDetailId && x.stage !== 'done'; });
    var first = jobs.find(function (x) { return x.projectId === currentDetailId; });
    if (j && j !== first) j = null; // 新しい処理が終わっていれば、古い失敗は出さない
    box.innerHTML = j ? jobHtml(j, false) : '';
    var busy = !!j && j.stage !== 'error';
    document.querySelectorAll('#detail [data-busy]').forEach(function (b) { b.disabled = busy; });
  }
  function pollJobs() {
    api('/api/jobs').then(function (d) {
      var jobs = d.jobs || [];
      renderJobs(jobs);
      var active = jobs.some(function (j) { return j.stage !== 'done' && j.stage !== 'error'; });
      // できあがった資料をひらいていたら、新しい中身に差し替える
      var reopen = false;
      jobs.forEach(function (j) {
        var prev = lastJobs.find(function (p) { return p.id === j.id; });
        if (prev && prev.stage !== j.stage && j.stage === 'done' && currentDetailId === j.projectId) reopen = true;
      });
      lastJobs = jobs;
      if (reopen) { openDetail(currentDetailId, true); say('できあがりました'); }
      else renderDetailJob(jobs);
      clearTimeout(jobTimer);
      jobTimer = setTimeout(pollJobs, active ? 2500 : 8000);
    }).catch(function () { clearTimeout(jobTimer); jobTimer = setTimeout(pollJobs, 8000); });
  }
  pollJobs();

  // ---------- 一覧 ----------
  var projects = [];
  var KIND_ICONS = { proposal: 'doc', flyer: 'flyer', slides: 'slides', sheet: 'sheet' };
  function loadProjects() {
    return api('/api/projects').then(function (d) { projects = d.projects || []; renderProjects(); });
  }
  function thumbOf(p) {
    var png = p.outputs && p.outputs.png;
    if (png && png.length) return '/files/' + encodeURIComponent(p.id) + '/' + png[0];
    return '';
  }
  function statusHtml(p) { return '<span class="status ' + esc(p.status) + '">' + esc(p.statusLabel) + '</span>'; }
  function renderProjects() {
    var q = ($('list-search').value || '').trim();
    var k = $('list-kind').value;
    var list = projects.filter(function (p) {
      if (k && p.kind !== k) return false;
      if (q && (p.title + ' ' + (p.to || '')).indexOf(q) < 0) return false;
      return true;
    });
    var box = $('project-list');
    if (!list.length) { box.innerHTML = '<p class="note">まだありません。「作る」から始めましょう。</p>'; return; }
    box.innerHTML = list.map(function (p) {
      var th = thumbOf(p);
      return '<button type="button" class="pcard" data-id="' + esc(p.id) + '">' +
        (th ? '<img class="thumb" src="' + esc(th) + '" alt="">' : '<span class="thumb none"><svg class="ic big"><use href="#i-' + (KIND_ICONS[p.kind] || 'doc') + '"/></svg></span>') +
        '<span class="pk">' + esc(KIND_NAMES[p.kind] || p.kindLabel) + statusHtml(p) + '</span>' +
        '<span class="pt">' + esc(p.title) + '</span>' +
        '<span class="pm">' + fmtDate(p.createdAt) + '</span>' +
        '<span class="go">ひらく' + ic('open') + '</span></button>';
    }).join('');
    box.querySelectorAll('.pcard').forEach(function (c) { c.addEventListener('click', function () { openDetail(c.dataset.id); }); });
  }
  $('list-search').addEventListener('input', renderProjects);
  $('list-kind').addEventListener('change', renderProjects);

  // ---------- 詳細 ----------
  var currentDetailId = null;
  function fileUrl(p, rel) { return '/files/' + encodeURIComponent(p.id) + '/' + rel.split('/').map(encodeURIComponent).join('/') + '?t=' + Date.now(); }
  function openDetail(id, keepScroll) {
    api('/api/projects/' + encodeURIComponent(id)).then(function (p) {
      if (p.error) { say(p.error, true); return; }
      var y = window.scrollY;
      renderDetail(p);
      showView('detail');
      currentDetailId = id;
      if (keepScroll) window.scrollTo(0, y);
      renderDetailJob(lastJobs);
    });
  }
  function outputsHtml(p) {
    var o = p.outputs || {};
    var items = [];
    if (o.pdf) items.push(['PDF', o.pdf, true]);
    if (p.kind === 'flyer') (o.png || []).forEach(function (c) { items.push(['画像', c]); });
    if (o.xlsx) items.push(['Excel', o.xlsx]);
    (o.csv || []).forEach(function (c, i) { items.push(['CSV' + (o.csv.length > 1 ? ' ' + (i + 1) : ''), c]); });
    if (o.html) items.push(['HTML', o.html]);
    if (o.css) items.push(['CSS', o.css]);
    if (o.md) items.push([p.kind === 'slides' ? '話す内容のメモ' : 'Markdown', o.md]);
    if (!items.length) return '';
    return '<div class="outputs">' + items.map(function (it) {
      var name = it[1].split('/').pop();
      return '<a class="dl' + (it[2] ? ' main' : '') + '" href="' + esc(fileUrl(p, it[1])) + '" download="' + esc(name) + '">' + ic('down') + esc(it[0]) + '</a>';
    }).join('') + '</div>';
  }
  function renderDetail(p) {
    var o = p.outputs || {};
    var h = '<section class="card"><div class="detail-head"><div class="pk"><svg class="ic"><use href="#i-' + (KIND_ICONS[p.kind] || 'doc') + '"/></svg>' + esc(KIND_NAMES[p.kind] || p.kindLabel) + statusHtml(p) + '</div><h2>' + esc(p.title) + '</h2></div>';
    if (p.error) h += '<div class="warning-box">' + esc(p.error) + '</div>';

    // できあがり（まず大きく見せる）
    if (p.kind === 'proposal' || p.kind === 'sheet') {
      if (o.html) h += '<div class="preview"><iframe src="' + esc(fileUrl(p, o.html)) + '"></iframe></div>';
    } else if (p.kind === 'flyer') {
      if (o.png && o.png.length) h += '<div class="preview"><img src="' + esc(fileUrl(p, o.png[0])) + '" alt="チラシ"></div>';
    } else if (p.kind === 'slides' && p.content) {
      var pngs = o.png || [];
      h += '<div class="slide-grid">' + (p.content.slides || []).map(function (s) {
        var rel = 'slides/slide_' + String(s.no).padStart(2, '0') + '.png';
        var has = pngs.indexOf(rel) >= 0;
        return '<div class="slide">' + (has ? '<a href="' + esc(fileUrl(p, rel)) + '" target="_blank"><img src="' + esc(fileUrl(p, rel)) + '" alt=""></a>' : '<div class="missing">まだできていません</div>') +
          '<div class="sb"><span class="st">' + s.no + '. ' + esc(s.title) + '</span><button type="button" class="secondary small" data-busy data-regen="' + s.no + '">' + ic('refresh') + '作り直す</button></div></div>';
      }).join('') + '</div>';
    }

    // 保存する
    var outs = outputsHtml(p);
    if (outs) h += '<h3>' + ic('down') + '保存する</h3>' + outs;

    // 言葉で直す
    h += '<div class="revise"><h3>' + ic('pen') + '言葉で直す</h3><textarea id="d-instruction" placeholder="例）日時をもっと大きく / やわらかい言い方に"></textarea>' +
      '<div class="actions"><button type="button" class="primary inline" id="d-revise" data-busy>' + ic('refresh') + 'この内容で直す</button></div>' +
      (p.kind === 'slides' ? '<p class="note">全部の枚を作り直します。1 枚だけなら、その枚の「作り直す」を押してください。</p>' : '') +
      '<div id="d-job"></div></div>';
    var hist = (p.history || []).filter(function (x) { return x.instruction; });
    if (hist.length) h += '<p class="history">これまでに直したこと: ' + hist.map(function (x) { return esc(x.instruction); }).join(' / ') + '</p>';

    if (p.kind === 'flyer' && p.content) {
      var c = p.content;
      h += '<details class="more"><summary>' + ic('plus') + 'チラシに載せた言葉<svg class="ic chev"><use href="#i-chev"/></svg></summary><dl class="copy-box"><dt>大見出し</dt><dd>' + esc(c.headline) + '</dd><dt>小見出し</dt><dd>' + esc(c.subhead) + '</dd>' +
        '<dt>魅力</dt><dd>' + esc((c.bullets || []).join('\n')) + '</dd><dt>開催情報</dt><dd>' + esc((c.info || []).map(function (i) { return i.label + ': ' + i.value; }).join('\n')) + '</dd>' +
        '<dt>呼びかけ</dt><dd>' + esc(c.cta) + '</dd><dt>下の行</dt><dd>' + esc(c.footer) + '</dd></dl></details>';
    }

    h += '<div class="actions sub">' +
      '<button type="button" class="secondary" id="d-open">' + ic('folder') + 'フォルダを開く</button>' +
      '<button type="button" class="secondary" id="d-pdf" data-busy>' + ic('pdf') + 'PDF を作り直す</button>' +
      '<button type="button" class="secondary danger" id="d-delete">' + ic('trash') + '削除</button></div>';
    h += '</section>';
    $('detail').innerHTML = h;

    $('d-open').addEventListener('click', function () { postJSON('/api/projects/' + encodeURIComponent(p.id) + '/open'); });
    $('d-pdf').addEventListener('click', function () {
      postJSON('/api/projects/' + encodeURIComponent(p.id) + '/pdf').then(function (d) {
        if (d.locked) return;
        if (d.error) say(d.error, true); else { say('PDF を作り直しています'); pollJobs(); }
      });
    });
    $('d-delete').addEventListener('click', function () {
      if (!confirm('この資料を、フォルダごと消します。よろしいですか？')) return;
      api('/api/projects/' + encodeURIComponent(p.id), { method: 'DELETE' }).then(function () { showView('list'); });
    });
    $('d-revise').addEventListener('click', function () {
      var ins = ($('d-instruction').value || '').trim();
      if (!ins) { say('直したいことを書いてください', true); $('d-instruction').focus(); return; }
      postJSON('/api/projects/' + encodeURIComponent(p.id) + '/revise', { instruction: ins }).then(function (d) {
        if (d.locked) return;
        if (d.error) { say(d.error, true); return; }
        pollJobs();
      });
    });
    document.querySelectorAll('[data-regen]').forEach(function (b) {
      b.addEventListener('click', function () {
        var ins = prompt('この枚をどう直しますか（空のままでも作り直せます）', '');
        if (ins === null) return;
        postJSON('/api/projects/' + encodeURIComponent(p.id) + '/slide', { no: parseInt(b.dataset.regen, 10), instruction: ins }).then(function (d) {
          if (d.locked) return;
          if (d.error) { say(d.error, true); return; }
          pollJobs();
        });
      });
    });
  }
})();
