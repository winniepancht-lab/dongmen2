// 布達：貼公告、編輯、管理清單（下架、刪除、還原、操作紀錄）
var media = [], editId = '', items = [];
var bStatus = '', bSource = '';

function boardInit() {
  CFG.cats.forEach(function (c) { var o = document.createElement('option'); o.textContent = c; $('cat').append(o); });
  for (var g = 1; g <= 6; g++) $('grades').insertAdjacentHTML('beforeend', '<label class="chk"><input type="checkbox" value="' + g + '"> ' + '一二三四五六'[g - 1] + '年級</label>');
  $('files').onchange = function () { addFiles(this.files); this.value = ''; };
  $('saveBtn').onclick = save;
  $('cancelBtn').onclick = cancelEdit;
  $('lq').oninput = showList;
  onTab['b-list'] = loadList;
}

function drawThumbs() { $('thumbs').innerHTML = media.map(function (m, i) { return thumbHtml(m, i, true); }).join(''); }
function rmMedia(i) { media.splice(i, 1); drawThumbs(); }
function addFiles(fs) {
  uploadFiles(fs, 'apiUpload', [PIN], function (st, ph, m) {
    if (st === 'start') media.push(ph);
    else if (st === 'done') media[media.indexOf(ph)] = m;
    else media.splice(media.indexOf(ph), 1);
    drawThumbs();
  }, 48);
}
function formData() {
  var gs = [].slice.call(document.querySelectorAll('#grades input:checked')).map(function (x) { return x.value; }).join(',');
  return { id: editId, text: $('text').value, title: $('title').value, category: $('cat').value, grades: gs, deadline: $('dl').value, urgent: $('urgent').checked, status: $('status').value, media: media.filter(function (m) { return m.id; }) };
}
function isDirty() { return !!(editId || $('text').value.trim() || $('title').value.trim() || media.length); }
function save() {
  if (media.some(function (m) { return !m.id; })) { toast('檔案還在上傳，請稍等'); return; }
  $('saveBtn').disabled = true;
  var wasEdit = !!editId, st = $('status').value;
  run('apiSave', [PIN, formData(), WHO], function (r) {
    $('saveBtn').disabled = false;
    msg('saveMsg', { 發佈: '已發佈！家長重新整理網站就看得到。', 待審: '已存成「待審」，網站上還看不到；到「管理布達」按「發佈」才會公開。', 下架: '已儲存，目前是「下架」，網站上看不到。' }[st]);
    resetForm(true);
    if (wasEdit) { showTab('b-list'); toast(st === '發佈' ? '已儲存，家長重新整理網站就看得到' : '已儲存（目前是「' + st + '」，網站上看不到）'); }
  }, function (e) { $('saveBtn').disabled = false; msg('saveMsg', esc(e), false); });
}
function resetForm(keepMsg) {
  editId = ''; media = []; drawThumbs();
  ['text', 'title', 'dl'].forEach(function (i) { $(i).value = ''; });
  $('cat').value = ''; $('status').value = '發佈'; $('urgent').checked = false;
  [].forEach.call(document.querySelectorAll('#grades input'), function (x) { x.checked = false; });
  $('editing').classList.add('hide');
  $('cancelBtn').textContent = '清空';
  if (!keepMsg) msg('saveMsg', '');
}
// 「不修改，直接關閉」：編輯中按「取消編輯」回到清單；新增中按「清空」
function cancelEdit() {
  var wasEdit = !!editId;
  if (!wasEdit && isDirty() && !confirm('要清空剛剛輸入的內容嗎？')) return;
  resetForm();
  if (wasEdit) { showTab('b-list'); toast('已取消編輯，內容沒有變更'); }
}
function edit(id) {
  var x = items.filter(function (i) { return i.id == id; })[0];
  if (!x) return;
  if (isDirty() && editId !== id && !confirm('「貼公告」裡還有沒儲存的內容，改去編輯這一則會清掉它。\n確定嗎？')) return;
  showTab('b-new');
  editId = id; media = x.media.slice(); drawThumbs();
  $('text').value = x.text; $('title').value = x.title; $('cat').value = x.category; $('dl').value = x.deadline;
  $('urgent').checked = x.urgent; $('status').value = x.status === '已刪除' ? '下架' : x.status;
  var gs = String(x.grades).split(/[,，、\s]+/);
  [].forEach.call(document.querySelectorAll('#grades input'), function (i) { i.checked = gs.indexOf(i.value) >= 0; });
  $('editing').innerHTML = '正在編輯：' + esc(x.title || x.text.slice(0, 20)) + '　<button class="btn ghost small" onclick="cancelEdit()">不修改，關閉</button>';
  $('editing').classList.remove('hide');
  $('cancelBtn').textContent = '取消編輯';
  scrollTo(0, 0);
}

// ---------- 管理清單 ----------
function chips(boxId, values, cur, set, keyOf, all, rerender) {
  var counts = {}; all.forEach(function (x) { var k = keyOf(x); counts[k] = (counts[k] || 0) + 1; });
  $(boxId).innerHTML = [''].concat(values).map(function (v) {
    var n = v ? (counts[v] || 0) : all.length;
    if (v && !n) return '';
    return '<button class="chipb' + (cur === v ? ' on' : '') + '" data-v="' + esc(v) + '">' + esc(v || '全部') + ' <small>' + n + '</small></button>';
  }).join('');
  [].forEach.call($(boxId).querySelectorAll('button'), function (b) { b.onclick = function () { set(b.getAttribute('data-v')); rerender(); }; });
}
function loadList() {
  $('list').innerHTML = '<p class="meta">讀取中…</p>';
  run('apiList', [PIN], function (r) { items = r; showList(); });
}
function showList() {
  chips('lStatus', ['發佈', '待審', '下架', '已刪除'], bStatus, function (v) { bStatus = v; }, function (x) { return x.status; }, items, showList);
  chips('lSource', ['人工', 'LINE匯入', 'LINE小幫手'], bSource, function (v) { bSource = v; }, function (x) { return x.source || '人工'; }, items, showList);
  var q = ($('lq').value || '').trim().toLowerCase();
  var l = items.filter(function (x) {
    if (bStatus ? x.status !== bStatus : x.status === '已刪除') return false;
    if (bSource && (x.source || '人工') !== bSource) return false;
    return !q || (x.title + ' ' + x.text + ' ' + (x.author || '') + ' ' + (x.modifiedBy || '')).toLowerCase().indexOf(q) >= 0;
  });
  $('lCount').textContent = '共 ' + l.length + ' 則' + (bStatus ? '' : '（不含已刪除）');
  $('list').innerHTML = l.length ? l.slice(0, 200).map(function (x) {
    var title = x.title || String(x.text).replace(/@All/g, '').trim().split('\n')[0].slice(0, 40);
    var id = esc(x.id), b = function (cls, fn, label) { return '<button class="btn ' + cls + '" onclick="' + fn + '(\'' + id + '\')">' + label + '</button>'; };
    var acts = x.status === '已刪除' ? b('ghost', 'restoreItem', '還原')
      : b('ghost', 'edit', '編輯') + (x.status !== '發佈' ? b('primary', 'publishItem', x.status === '下架' ? '重新發佈' : '發佈') : '') + (x.status !== '下架' ? b('ghost', 'unpublishItem', '下架') : '') + b('danger', 'delItem', '刪除');
    return '<div class="card"><div class="it">' + (x.media[0] && x.media[0].type === 'image' ? thumbHtml(x.media[0], 0, false) : '') + '<div style="min-width:0;flex:1"><div class="meta"><span class="pill p' + esc(x.status) + '">' + esc(x.status) + '</span>' + esc(fmt(x.created)) + '・' + esc(x.source || '人工') + (x.author ? '・' + esc(x.author) : '') + '</div><h3>' + esc(title) + '</h3><div class="excerpt">' + esc(x.text) + '</div>' +
      (x.media.length ? '<div class="meta" style="margin-top:4px">附件 ' + x.media.length + ' 個</div>' : '') +
      (x.modified ? '<div class="meta" style="margin-top:4px">' + (x.status === '已刪除' ? '刪除' : '最後修改') + '：' + esc(fmt(x.modified)) + (x.modifiedBy ? '・' + esc(x.modifiedBy) : '') + '</div>' : '') +
      '</div></div><div class="acts">' + acts + '</div></div>';
  }).join('') : '<p class="meta">沒有符合的布達</p>';
}
function doneList(m) { return function () { loadList(); if (m) toast(m); }; }
function publishItem(id) { run('apiSetStatus', [PIN, id, '發佈', WHO], doneList('已發佈，家長重新整理網站就看得到')); }
function unpublishItem(id) { run('apiSetStatus', [PIN, id, '下架', WHO], doneList('已下架，紀錄保留在「下架」')); }
function delItem(id) { if (!confirm('確定要刪除嗎？\n會從網站拿掉，並移到「已刪除」保存，之後還可以還原。')) return; run('apiDelete', [PIN, id, WHO], doneList('已刪除，可在「已刪除」還原')); }
function restoreItem(id) { bStatus = ''; run('apiRestore', [PIN, id, WHO], doneList('已還原為「下架」，需要時再按發佈')); }
function showLog(target) {
  var box = target === 'list' ? $('list') : $(target);
  box.innerHTML = '<p class="meta">讀取中…</p>';
  run('apiLog', [PIN], function (r) {
    if (target === 'list') $('lCount').textContent = '最近 ' + r.length + ' 筆操作紀錄';
    box.innerHTML = '<div class="card">' + (r.length ? r.map(function (x) { return '<div class="logrow"><span class="meta">' + esc(fmt(x.at)) + '</span> <b>' + esc(x.who || '（未填稱呼）') + '</b> ' + esc(x.action) + (x.title ? '：' + esc(x.title) : '') + '</div>'; }).join('') : '<p class="meta">還沒有紀錄</p>') + '</div>';
  });
}
window.addEventListener('beforeunload', function (e) { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } });
