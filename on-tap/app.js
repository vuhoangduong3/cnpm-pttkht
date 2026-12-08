import {keyOf, dayKey, grade, progress, filterQuestions, shuffle, sessionScore, activity} from './core.js';

const $ = (s, root = document) => root.querySelector(s);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = n => Number(n).toLocaleString('vi-VN');
const date = value => new Date(value).toLocaleString('vi-VN', {day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit'});
const modeNames = {practice:'Luyện tập', exam:'Thi thử', wrong:'Ôn câu sai', unseen:'Câu chưa học', bookmarked:'Câu đã lưu'};
const names = {CNPM:'Công nghệ phần mềm', SystemDesign:'Phân tích & thiết kế hệ thống'};
const icons = {
  home:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  book:'<path d="M12 5C8 2 4 3 2 4v15c4-2 7-1 10 1 3-2 6-3 10-1V4c-3-1-7-2-10 1v15"/>',
  history:'<path d="M3 11a9 9 0 1 1 3 8M3 4v7h7M12 7v5l3 2"/>',
  bookmark:'<path d="M6 3h12v18l-6-4-6 4z"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5"/>',
  play:'<path d="m9 5 11 7-11 7z"/>',
  spark:'<path d="m12 3 3 6 6 3-6 3-3 6-3-6-6-3 6-3z"/>',
  target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
};
const icon = name => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.book}</svg>`;
let catalog, state, revision, pending = 0, saveChain = Promise.resolve(), saveFailed = false;
let ui = {page:'home', subject:'CNPM', chapter:'', mode:'practice', count:'20', minutes:'30', search:'', status:'', kind:'questions', session:null};
let noteTimer, toastTimer;
function clearNoteTimer(){clearTimeout(noteTimer);noteTimer=null;}

function toast(message) { $('#toast').textContent = message; $('#toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 3500); }
async function request(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || `Lỗi ${response.status}`);
  return data;
}
function saveStatus() {
  const element = $('#save-status');
  if (element) element.innerHTML = `${icon(saveFailed ? 'close' : pending ? 'clock' : 'check')}<span>${saveFailed ? 'Chưa lưu được' : pending ? 'Đang lưu…' : 'Đã lưu trên máy'}</span>`;
}
function save() {
  const snapshot = JSON.parse(JSON.stringify(state));
  pending++; saveStatus();
  const task = saveChain.catch(() => {}).then(async () => {
    const response = await request('/api/state', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({revision, state:snapshot})});
    revision = response.revision; saveFailed = false; $('#save-error').hidden = true;
    const draft=JSON.parse(localStorage.getItem('goc-on-tap-note-draft')||'null');
    if(draft&&snapshot.notes[draft.key]===draft.value)localStorage.removeItem('goc-on-tap-note-draft');
  }).catch(error => {
    saveFailed = true;
    const banner = $('#save-error'); banner.hidden = false;
    banner.innerHTML = `${escape(error.message)} <button data-action="retry-save">Thử lưu lại</button> <button data-action="export">Xuất bản sao hiện tại</button>`;
    throw error;
  }).finally(() => {pending--; saveStatus();});
  saveChain = task; task.catch(() => {}); return task;
}
const subject = () => catalog.subjects.find(s => s.id === ui.subject);
const session = () => state.sessions.find(s => s.id === ui.session);
const subjectById = id => catalog.subjects.find(s => s.id === id);
const questionById = (s, id) => s.questions.find(q => q.id === id);
const currentQuestion = () => questionById(subjectById(session().subject), session().ids[session().cursor]);
const percent = (a,b) => b ? Math.round(a/b*100) : 0;
const bar = (a,b) => `<div class="progress-track"><span style="width:${percent(a,b)}%"></span></div>`;
const empty = (title, text) => `<div class="empty">${icon('book')}<h3>${title}</h3><p>${text}</p></div>`;
const button = (action, text, variant = '', attrs = '') => `<button class="btn ${variant}" data-action="${action}" ${attrs}>${text}</button>`;

async function confirmAction(title, text) {
  const dialog = $('#confirm-dialog'); $('#confirm-title').textContent = title; $('#confirm-text').textContent = text;
  dialog.returnValue = ''; dialog.showModal();
  return new Promise(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), {once:true}));
}

function render() {
  const pageNames = {home:'Tổng quan', library:'Ngân hàng câu hỏi', history:'Lịch sử học tập', bookmarks:'Câu đã đánh dấu', study:'Phiên ôn tập'};
  $('#app').innerHTML = `<aside class="sidebar">
    <a href="#" class="brand" data-action="nav" data-page="home"><span class="brand-mark">g.</span><span>Góc ôn tập<small>KHÔNG GIAN HỌC CỦA BẠN</small></span></a>
    <div class="nav-caption">GÓC HỌC TẬP</div>
    <nav aria-label="Điều hướng chính">${[['home','home','Tổng quan','Tổng quan'],['library','book','Ngân hàng câu hỏi','Câu hỏi'],['history','history','Lịch sử học tập','Lịch sử'],['bookmarks','bookmark','Câu đã đánh dấu','Đã lưu']].map(([p,i,t,short]) => `<button data-action="nav" data-page="${p}" aria-label="${t}" class="nav-item ${ui.page === p ? 'active' : ''}" ${ui.page === p ? 'aria-current="page"' : ''}>${icon(i)}<span class="nav-full">${t}</span><span class="nav-short" aria-hidden="true">${short}</span>${p === 'bookmarks' && state.bookmarks.length ? `<b>${state.bookmarks.length}</b>` : ''}</button>`).join('')}</nav>
    <div class="sidebar-bottom"><div class="local-card">${icon('check')}<div><b>Riêng trên máy bạn</b><p>Lưu tiến độ · Không cần mạng</p></div></div><div class="backup-actions"><button data-action="export">${icon('download')}Sao lưu</button><button data-action="import">${icon('upload')}Khôi phục</button></div><p class="sidebar-foot">Mỗi chút tập trung, một bước tiến xa.</p></div>
  </aside><main><header class="topbar"><span>${pageNames[ui.page]}</span><div class="topbar-actions"><div id="save-status" class="save-status"></div><div class="mobile-backup"><button data-action="export" aria-label="Sao lưu tiến độ" title="Sao lưu tiến độ">${icon('download')}</button><button data-action="import" aria-label="Khôi phục tiến độ" title="Khôi phục tiến độ">${icon('upload')}</button></div></div></header><div class="content ${ui.page === 'study' ? 'study-content' : ''}">${ui.page === 'home' ? dashboard() : ui.page === 'study' ? studyView() : ui.page === 'history' ? historyView() : libraryView()}</div><footer>Dữ liệu từ bộ tài liệu SOICT đã tải về <span>Góc ôn tập / Local workspace</span></footer></main>`;
  saveStatus();
}

function dashboard() {
  const p = progress(state), all = catalog.subjects.flatMap(s => s.questions), answers = Object.values(p);
  const days = activity(state), today = days[dayKey()] || 0;
  const attempts = Object.values(days).reduce((a,b) => a+b,0);
  const right = state.sessions.filter(s => s.mode !== 'exam' || s.finishedAt).flatMap(s => Object.values(s.results)).filter(a => a.correct === true).length;
  const graded = state.sessions.filter(s => s.mode !== 'exam' || s.finishedAt).flatMap(s => Object.values(s.results)).filter(a => a.correct !== null).length;
  const active = state.sessions.filter(s => !s.finishedAt).slice().reverse();
  const s = subject();
  const selectedProgress = s.questions.filter(q => p[keyOf(s.id,q.id)]).length;
  const pool = filterQuestions(s,state,{mode:ui.mode,chapter:ui.chapter});
  let streak = 0, d = new Date();
  if (!days[dayKey(d)]) d.setDate(d.getDate()-1);
  while (days[dayKey(d)]) {streak++; d.setDate(d.getDate()-1);}
  return `<div class="page-heading"><div><div class="eyebrow">HỌC ĐỀU HƠN, NHỚ LÂU HƠN</div><h1>Hôm nay, mình học gì?</h1><p>Tiếp nối tiến độ của bạn, từng câu hỏi một.</p></div><span class="date-tag">${new Date().toLocaleDateString('vi-VN',{weekday:'long',day:'numeric',month:'long'})}</span></div>
    <section class="hero"><div class="hero-copy"><span class="pill">${icon('spark')}Một phiên học nhỏ mỗi ngày</span><h2>Kiến thức vững hơn.<br>Kỳ thi nhẹ nhàng hơn.</h2><p>Hai môn học, một nơi ôn tập. Luyện theo chương,<br class="desktop-only"> nhìn lại câu sai và theo dõi những gì đã học.</p><a class="btn light" href="#practice-config">${icon('play')}Bắt đầu ôn tập</a></div><div class="hero-art" aria-hidden="true"><div class="orbit o1"></div><div class="orbit o2"></div><div class="paper back"></div><div class="paper front"><div class="art-label">MỖI NGÀY MỘT CHÚT</div><div class="art-line wide"></div><div class="art-line"></div><div class="art-tick">✓ <span></span></div><div class="art-tick">✓ <span></span></div><div class="art-tick pale">✓ <span></span></div><div class="art-stamp">YOU GOT THIS</div></div><div class="float-star">✦</div></div></section>
    <section class="stats" aria-label="Tiến độ tổng"><article class="stat"><span class="stat-icon green">${icon('book')}</span><div><span>Câu đã ôn</span><strong>${number(answers.length)} <small>/ ${number(all.length)}</small></strong></div></article><article class="stat"><span class="stat-icon blue">${icon('target')}</span><div><span>Tỷ lệ trả lời đúng</span><strong>${graded ? percent(right,graded)+'%' : '—'} <small>${number(attempts)} lượt làm</small></strong></div></article><article class="stat"><span class="stat-icon orange">${icon('spark')}</span><div><span>Chuỗi ngày học</span><strong>${streak} <small>ngày liên tiếp</small></strong></div></article></section>
    ${active.length ? `<section class="resume-strip"><div>${icon('clock')}<span><b>Bạn còn ${active.length} phiên đang dở</b><small>${escape(names[active[0].subject])} · ${Object.keys(active[0].results).length}/${active[0].ids.length} câu đã xác nhận</small></span></div>${button('resume','Tiếp tục học','',`data-id="${active[0].id}"`)}</section>` : ''}
    <div class="section-title"><h2>Môn học của bạn</h2><span>${catalog.subjects.length} môn · ${number(all.length)} câu trắc nghiệm · ${number(catalog.subjects.reduce((total, subject) => total + subject.essays.length, 0))} tự luận</span></div>
    <section class="subject-grid">${catalog.subjects.map(s => {
      const done = s.questions.filter(q => p[keyOf(s.id,q.id)]).length, correct = s.questions.filter(q => p[keyOf(s.id,q.id)]?.correct === true).length;
      return `<button class="subject-card ${ui.subject === s.id ? 'selected' : ''}" data-action="subject" data-subject="${s.id}" aria-pressed="${ui.subject === s.id}"><div class="subject-card-top"><span class="subject-symbol c${s.id === 'CNPM' ? 0 : 2}">${s.id === 'CNPM' ? '&lt;/&gt;' : '◇'}</span><span class="subject-code">${s.id === 'SystemDesign' ? 'SYSTEM DESIGN' : s.id.toUpperCase()}</span>${ui.subject === s.id ? `<span class="selected-check">${icon('check')}</span>` : ''}</div><h3>${names[s.id]}</h3><p>${s.chapters.length} chương / bộ đề · ${number(s.questions.length)} câu</p>${bar(done,s.questions.length)}<div class="subject-bottom"><span>${done} câu đã ôn</span><b>${percent(done,s.questions.length)}%</b></div><small>${correct} câu trả lời đúng gần nhất</small></button>`;
    }).join('')}</section>
    <div class="dashboard-lower"><section class="panel practice-panel" id="practice-config"><div class="panel-heading"><div><h2>Thiết lập phiên ôn tập</h2><p>${escape(names[s.id])}</p></div><span class="mini-icon">${icon('book')}</span></div><div class="mode-grid">${[['practice','Luyện tập','Xem đáp án sau mỗi câu'],['exam','Thi thử','Chấm điểm khi nộp bài'],['wrong','Ôn câu sai','Củng cố phần còn yếu'],['unseen','Câu chưa học','Khám phá kiến thức mới'],['bookmarked','Câu đã lưu','Ôn những câu cần nhớ']].map(([m,t,d]) => `<button data-action="mode" data-mode="${m}" class="mode-card ${ui.mode === m ? 'active' : ''}" aria-pressed="${ui.mode === m}"><b>${t}</b><small>${d}</small></button>`).join('')}</div>
      <div class="form-grid"><label>Chương / Bộ đề<select data-field="chapter"><option value="">Tất cả chương / bộ đề</option>${s.chapters.map(c => `<option value="${escape(c.id)}" ${ui.chapter === c.id ? 'selected' : ''}>${escape(c.title)}</option>`).join('')}</select></label><label>Số câu hỏi<select data-field="count">${[['10','10 câu'],['20','20 câu'],['40','40 câu'],['60','60 câu'],['all','Tất cả câu phù hợp']].map(([v,t]) => `<option value="${v}" ${ui.count === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>${ui.mode === 'exam' ? `<label>Thời gian làm bài<select data-field="minutes">${[['15','15 phút'],['30','30 phút'],['60','60 phút'],['0','Không giới hạn']].map(([v,t])=>`<option value="${v}" ${ui.minutes===v?'selected':''}>${t}</option>`).join('')}</select></label>` : ''}</div><div class="config-bottom"><span>${number(pool.length)} câu phù hợp${ui.mode === 'exam' ? ' · Chỉ câu có đáp án' : ''}</span>${button('start',`${icon('play')}Bắt đầu học`,'',pool.length ? '' : 'disabled')}</div><p class="subtle">Câu hỏi được xáo trộn mỗi phiên. Đáp án tham khảo giữ nguyên từ nguồn.</p></section>
      <section class="panel activity-panel"><div class="panel-heading"><div><h2>Nhịp học của bạn</h2><p>Những bước nhỏ tạo nên thói quen.</p></div>${icon('spark')}</div><div class="goal-line"><strong>${today}<small> / ${state.goal} câu hôm nay</small></strong><button class="text-button" data-action="goal">Đổi mục tiêu</button></div>${bar(Math.min(today,state.goal),state.goal)}<div class="chart">${Array.from({length:7},(_,i) => {const dt = new Date();dt.setDate(dt.getDate()-6+i);const count=days[dayKey(dt)]||0; const max=Math.max(state.goal,...Object.values(days));return `<div class="chart-column"><span>${count || ''}</span><div class="chart-track"><div class="chart-bar ${i===6?'today':''}" style="height:${count ? Math.max(4,count/max*100) : 3}%" title="${dayKey(dt)}: ${count} lượt"></div></div><small>${i===6?'H.nay':dt.toLocaleDateString('vi-VN',{weekday:'short'})}</small></div>`;}).join('')}</div><div class="activity-foot">${today >= state.goal ? 'Bạn đã hoàn thành mục tiêu hôm nay!' : 'Một phiên 20 câu là một khởi đầu tốt.'}</div><div class="overall-progress"><span>Tiến độ ${escape(s.id)}</span><b>${selectedProgress}/${s.questions.length} câu</b></div>${bar(selectedProgress,s.questions.length)}</section></div>`;
}

function mediaView(items) {
  return (items || []).filter(m => m.src).map(m => `<figure><a href="${escape(m.src)}" target="_blank" rel="noopener"><img src="${escape(m.src)}" alt="${escape(m.alt || (m.page ? 'Hình trong tài liệu, trang '+m.page : 'Hình trong tài liệu'))}" loading="lazy"></a>${m.alt ? `<figcaption>${escape(m.alt)}</figcaption>` : ''}</figure>`).join('');
}
function tablesView(tables) {
  return (tables||[]).map(t=>`<div class="table-wrap"><table><thead><tr>${t.columns.map(c=>`<th>${escape(c)}</th>`).join('')}</tr></thead><tbody>${t.rows.map(r=>`<tr>${r.map(c=>`<td>${escape(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`).join('');
}
function sourceView(q) {
  const src = q.source || {};
  return `<div class="source">Nguồn: ${escape([src.file,src.section, src.pages?.length ? 'trang '+src.pages.join(', ') : '', src.number || (src.questionNumber ? 'Câu '+src.questionNumber : '')].filter(Boolean).join(' · ') || 'Bộ dữ liệu đã tải về')} · <span>${escape(q.id)}</span></div>`;
}
function promptView(q) {
  return `${q.title ? `<h3>${escape(q.title)}</h3>` : ''}<div class="question-prompt">${escape(q.prompt)}</div>${tablesView(q.tables)}${mediaView(q.media)}${q.note ? `<div class="notice">${escape(q.note)}</div>` : ''}`;
}
function answerView(q) {
  return `<div class="answer-reference"><b>Đáp án tham khảo: ${q.correctAnswers?.length ? escape(q.correctAnswers.join(', ')) : 'Chưa có đáp án xác nhận'}</b>${q.gradingNote ? `<p>${escape(q.gradingNote)}</p>` : ''}${mediaView(q.referenceMedia)}</div>`;
}
function noteView(sid,qid) {
  const key=keyOf(sid,qid);
  return `<label class="note-label">Ghi chú của bạn <span>Tự động lưu</span><textarea data-note="${escape(key)}" placeholder="Ghi lại điều cần nhớ, cách giải hoặc phần dễ nhầm…" rows="3">${escape(state.notes[key] || '')}</textarea></label>`;
}

function studyView() {
  const s = session();
  if (!s) return empty('Không tìm thấy phiên học','Hãy bắt đầu một phiên mới từ Tổng quan.');
  const sub = subjectById(s.subject), q = questionById(sub,s.ids[s.cursor]);
  const result=s.results[q.id], selected=s.drafts[q.id] || result?.selected || [];
  const exam = s.mode === 'exam', finished = !!s.finishedAt, revealed = finished || (!exam && !!result);
  const bookmark=state.bookmarks.includes(keyOf(s.subject,q.id));
  const score = sessionScore(s);
  const answered=exam && !finished ? Object.values(s.drafts).filter(v=>v.length).length : score.answered;
  const correct = revealed ? q.correctAnswers : [];
  const chapter = sub.chapters.find(c=>c.id===q.chapterId);
  return `<div class="study-heading"><div><div class="eyebrow">${escape(names[s.subject])} / ${modeNames[s.mode]}</div><h1>${finished ? 'Nhìn lại phiên học' : 'Tập trung vào từng câu.'}</h1><p>${escape(s.title)}</p></div><div class="actions">${exam && !finished && s.deadline ? `<span id="exam-timer" class="timer">${icon('clock')}<b>--:--</b></span>` : ''}${button('pause',finished ? 'Về tổng quan' : 'Lưu & tạm dừng','secondary')}</div></div>
    ${finished ? `<section class="result-banner"><span class="result-symbol">${icon('check')}</span><div><h2>${score.percent === null ? 'Đã hoàn thành phiên ôn tập' : score.percent+'% câu trả lời đúng'}</h2><p>${score.correct}/${score.graded} câu được chấm đúng · ${score.answered-score.graded} câu không chấm tự động · ${exam?s.ids.filter(id=>!s.results[id]?.selected.length).length+' câu bỏ trống':s.ids.length-score.answered+' câu chưa làm'}</p></div>${button('retry-wrong','Luyện lại câu sai','secondary',score.graded>score.correct?'':'disabled')}</section>` : ''}
    <div class="study-layout"><section class="question-card"><div class="question-topline"><span class="question-counter">Câu ${s.cursor+1} <small>/ ${s.ids.length}</small></span><button class="bookmark-button ${bookmark?'marked':''}" data-action="bookmark" data-subject="${s.subject}" data-id="${q.id}" aria-pressed="${bookmark}">${icon('bookmark')}${bookmark?'Đã lưu':'Lưu câu'}</button></div><div class="question-meta">${escape(chapter?.title || 'Ôn tập')}<span>${q.type==='multiple_choice'?'Chọn nhiều đáp án':'Chọn một đáp án'}</span></div>
    ${promptView(q)}<div class="options" role="group" aria-label="Phương án trả lời">${q.options.map(o=>{
      const chosen=selected.includes(o.id), right=revealed && q.gradable && correct?.includes(o.id), wrong=revealed && q.gradable && chosen && !right;
      return `<button class="option ${chosen?'chosen':''} ${right?'right':''} ${wrong?'wrong':''}" data-action="choose" data-option="${escape(o.id)}" aria-pressed="${chosen}" ${(revealed || finished)?'disabled':''}><span class="option-letter">${escape(o.id)}</span><span class="option-text">${escape(o.text)}${mediaView(o.media)}</span>${right?icon('check'):wrong?icon('close'):''}</button>`;
    }).join('')}</div>
    ${!q.gradable ? `<div class="notice">Câu này chưa có đáp án xác nhận, chỉ dùng để tự ôn và không tính điểm.${q.gradingNote ? ' '+escape(q.gradingNote) : ''}</div>` : ''}
    ${revealed ? `<div class="feedback ${result?.correct===true?'success':result?.correct===false?'incorrect':'neutral'}"><b>${!result?'Bạn chưa làm câu này trong phiên học.':result.correct===true?'Chính xác!':result.correct===false ? (result.selected.length ? 'Cần xem lại câu này.' : 'Bạn chưa chọn đáp án.') : 'Câu tự ôn · Không tính điểm'}</b>${answerView(q)}</div>` : ''}
    ${sourceView(q)}<div class="question-controls">${button('previous','Câu trước','secondary',s.cursor===0?'disabled':'')}<span>${exam&&!finished ? 'Đáp án sẽ hiện khi nộp bài' : 'Đáp án tham khảo từ tài liệu'}</span>${!exam && !revealed ? button('check',q.gradable?'Kiểm tra đáp án':'Đã xem · Lưu tiến độ','',!selected.length&&q.gradable?'disabled':'') : button('next',s.cursor===s.ids.length-1?(finished?'Về tổng quan':'Hoàn thành phiên'):'Câu tiếp theo')}</div>${noteView(s.subject,q.id)}</section>
    <aside class="study-aside"><section class="panel"><h3>Tiến độ phiên học</h3><div class="session-progress"><strong>${answered}<small> / ${s.ids.length} câu</small></strong><span>${percent(answered,s.ids.length)}%</span></div>${bar(answered,s.ids.length)}<div class="question-grid">${s.ids.map((id,i)=>{
      const r=s.results[id]; const status=exam&&!finished ? (s.drafts[id]?.length?'answered':'') : r ? r.correct===true?'right':r.correct===false?'wrong':'answered':'';
      return `<button data-action="jump" data-index="${i}" class="${status} ${i===s.cursor?'current':''}" aria-label="Câu ${i+1}" ${i===s.cursor?'aria-current="step"':''}>${i+1}</button>`;
    }).join('')}</div><div class="grid-legend"><span><i class="legend-dot answered"></i>Đã làm</span>${!exam||finished?'<span><i class="legend-dot wrong"></i>Câu sai</span>':''}<span><i class="legend-dot"></i>Chưa làm</span></div>${!finished?button('finish',exam?'Nộp bài thi':'Kết thúc phiên','wide secondary'):''}</section><div class="study-tip">${icon('spark')}<p>${exam ? 'Bài thi được lưu sau mỗi lựa chọn. Thời gian vẫn chạy khi đóng trang hoặc tạm dừng.' : 'Không cần vội. Đọc kỹ câu hỏi và ghi lại những điều khiến bạn dễ nhầm.'}</p></div></aside></div>`;
}

function filters() {
  const s=subject();
  return `<div class="filter-bar"><label class="search-label"><span class="sr-only">Tìm câu hỏi</span><input id="question-search" data-field="search" type="search" value="${escape(ui.search)}" placeholder="Tìm nội dung, đáp án hoặc mã câu hỏi…"></label><label><span class="sr-only">Môn học</span><select data-field="subject">${catalog.subjects.map(s=>`<option value="${s.id}" ${ui.subject===s.id?'selected':''}>${names[s.id]}</option>`).join('')}</select></label><label><span class="sr-only">Chương / Bộ đề</span><select data-field="chapter"><option value="">Tất cả chương / bộ đề</option>${s.chapters.map(c=>`<option value="${escape(c.id)}" ${ui.chapter===c.id?'selected':''}>${escape(c.title)}</option>`).join('')}</select></label>${ui.kind==='questions'?`<label><span class="sr-only">Trạng thái học</span><select data-field="status">${[['','Mọi trạng thái'],['unseen','Chưa ôn'],['wrong','Trả lời sai gần nhất'],['correct','Trả lời đúng gần nhất']].map(([v,t])=>`<option value="${v}" ${ui.status===v?'selected':''}>${t}</option>`).join('')}</select></label>`:''}</div>`;
}
function libraryView() {
  const saved = ui.page==='bookmarks', sub=subject(), p=progress(state);
  let items = ui.kind==='essays' ? sub.essays.filter(q=>(!ui.chapter||q.chapterId===ui.chapter)&&(!ui.search||[q.title,q.prompt].join(' ').toLowerCase().includes(ui.search.toLowerCase()))) : filterQuestions(sub,state,{chapter:ui.chapter,search:ui.search,status:ui.status,mode:saved?'bookmarked':undefined});
  if(saved && ui.kind==='essays') items=items.filter(q=>state.bookmarks.includes(keyOf(sub.id,q.id)));
  return `<div class="page-heading"><div><div class="eyebrow">THƯ VIỆN KIẾN THỨC</div><h1>${saved?'Những câu cần nhớ.':'Một nơi, tất cả câu hỏi.'}</h1><p>${saved?'Các câu bạn đã lưu để quay lại ôn tập.':'Tìm câu hỏi, xem tài liệu và viết ghi chú theo cách của bạn.'}</p></div></div><div class="tab-row"><button data-action="kind" data-kind="questions" class="${ui.kind==='questions'?'active':''}">Trắc nghiệm</button><button data-action="kind" data-kind="essays" class="${ui.kind==='essays'?'active':''}">Tự luận</button><button data-action="kind" data-kind="materials" class="${ui.kind==='materials'?'active':''}">Tài liệu bổ sung</button></div>${filters()}
    ${ui.kind==='materials' ? `<section class="panel">${sub.supportingMaterial.length ? sub.supportingMaterial.map(q=>`${promptView(q)}${sourceView(q)}`).join('') : empty('Chưa có tài liệu bổ sung','Môn này có câu hỏi trong hai mục Trắc nghiệm và Tự luận.')}</section>` : `<div class="list-heading"><span>${number(items.length)} câu phù hợp</span>${ui.kind==='questions'?button('practice-list','Luyện các câu này','secondary',items.length?'':'disabled'):''}</div><div class="question-list">${items.length ? items.slice(0,ui.listLimit||50).map(q=>{
      const k=keyOf(sub.id,q.id), r=p[k], essay=ui.kind==='essays';
      const status=essay?(state.essayDone.includes(k)?'Đã tự ôn':'Chưa tự ôn'):r?(r.correct===true?'Đúng gần nhất':r.correct===false?'Sai gần nhất':'Đã xem'):'Chưa ôn';
      return `<article class="library-card"><button class="library-question" data-action="detail" data-id="${q.id}" data-essay="${essay}"><div class="library-meta"><span>${escape(sub.chapters.find(c=>c.id===q.chapterId)?.title||'Tự luận')}</span><span class="status-tag ${r?.correct===true?'green':r?.correct===false?'red':''}">${status}</span></div><h3>${escape(q.title || q.prompt)}</h3><p>${essay?escape(q.prompt.slice(0,180))+'…':escape(q.id)+' · '+(q.type==='multiple_choice'?'Nhiều đáp án':'Một đáp án')+(!q.gradable?' · Chưa có đáp án xác nhận':'')}</p></button><button class="bookmark-button ${state.bookmarks.includes(k)?'marked':''}" data-action="bookmark" data-subject="${sub.id}" data-id="${q.id}" aria-label="${state.bookmarks.includes(k)?'Bỏ lưu':'Lưu câu hỏi'}" aria-pressed="${state.bookmarks.includes(k)}">${icon('bookmark')}</button></article>`;
    }).join(''):empty(saved?'Chưa có câu đã lưu phù hợp':'Không có câu hỏi phù hợp',saved?'Bấm biểu tượng đánh dấu ở mỗi câu để lưu lại.':'Thử chọn chương khác hoặc thay đổi từ khóa tìm kiếm.')}</div>${items.length>(ui.listLimit||50)?`<div class="load-more">${button('more','Xem thêm 50 câu','secondary')}</div>`:''}`}`;
}

function historyView() {
  const sessions=state.sessions.slice().reverse();
  return `<div class="page-heading"><div><div class="eyebrow">NHÌN LẠI ĐỂ TIẾN XA HƠN</div><h1>Mỗi phiên học đều được ghi nhớ.</h1><p>Tiếp tục bài đang dở hoặc xem lại từng câu đã trả lời.</p></div>${button('export',`${icon('download')}Xuất bản sao`,'secondary')}</div><section class="panel history-panel">${sessions.length ? `<div class="history-table table-wrap"><table><thead><tr><th>Phiên học</th><th>Thời gian bắt đầu</th><th>Tiến độ</th><th>Kết quả</th><th></th></tr></thead><tbody>${sessions.map(s=>{
    const score=sessionScore(s), openExam=s.mode==='exam'&&!s.finishedAt;
    return `<tr><td><strong>${escape(names[s.subject])}</strong><span>${modeNames[s.mode]} · ${escape(s.title)}</span></td><td>${date(s.startedAt)}<span>${s.finishedAt?'Hoàn tất '+date(s.finishedAt):'Đang thực hiện'}</span></td><td>${openExam?Object.values(s.drafts).filter(v=>v.length).length:score.answered}/${s.ids.length} câu</td><td><b class="score ${!s.finishedAt?'muted':''}">${openExam?'Chưa nộp':score.percent===null?'Tự ôn':score.percent+'%'}</b>${!openExam?`<span>${score.correct}/${score.graded} câu được chấm đúng</span>`:''}</td><td>${button('resume',s.finishedAt?'Xem lại':'Tiếp tục','secondary',`data-id="${s.id}"`)}</td></tr>`;
  }).join('')}</tbody></table></div>`:empty('Lịch sử bắt đầu từ phiên học đầu tiên','Chọn một môn ở Tổng quan và bắt đầu ôn tập. Kết quả sẽ xuất hiện tại đây.')}</section>`;
}

function showDetail(id, essay=false) {
  const sub=subject(), q=(essay?sub.essays:sub.questions).find(q=>q.id===id); if(!q)return;
  const key=keyOf(sub.id,q.id), marked=state.bookmarks.includes(key);
  $('#detail-content').innerHTML=`<div class="modal-heading"><span>${essay?'Tự luận':'Câu hỏi'} · ${escape(q.id)}</span><button class="icon-btn" data-action="close-detail" aria-label="Đóng">${icon('close')}</button></div>${promptView(q)}${!essay?`<ol class="reference-options">${q.options.map(o=>`<li><b>${escape(o.id)}.</b> ${escape(o.text)}${mediaView(o.media)}</li>`).join('')}</ol><details><summary>Xem đáp án tham khảo</summary>${answerView(q)}</details>`:`${(q.parts||[]).map(part=>`<div class="essay-part">${typeof part==='string'?escape(part):`<b>${escape(part.label||part.title||part.id||'')}</b><p>${escape(part.prompt||part.text||'')}</p>${mediaView(part.media)}`}</div>`).join('')}<details><summary>Xem hình / tài liệu tham khảo</summary>${mediaView(q.referenceMedia) || '<p>Tài liệu nguồn chưa có lời giải riêng cho câu này.</p>'}</details>`}${sourceView(q)}${noteView(sub.id,q.id)}<div class="modal-actions">${button('bookmark',`${icon('bookmark')}${marked?'Bỏ lưu câu':'Lưu câu'}`,'secondary',`data-subject="${sub.id}" data-id="${q.id}"`)}${essay?button('essay-done',state.essayDone.includes(key)?'Đã tự ôn · Bỏ đánh dấu':'Đánh dấu đã tự ôn','',`data-key="${key}" data-id="${id}"`):button('single-practice','Luyện câu này','',`data-id="${id}"`)}</div>`;
  const dialog=$('#detail-dialog'); if(!dialog.open)dialog.showModal();
  ui.detail={id,essay};
}

async function startSession(idsOverride, modeOverride) {
  const sub=subject(), mode=modeOverride||ui.mode;
  let pool=idsOverride || filterQuestions(sub,state,{mode,chapter:ui.chapter});
  if(!pool.length) return toast('Không có câu hỏi phù hợp. Hãy thay đổi bộ lọc.');
  const ids=shuffle(pool.map(q=>q.id)).slice(0,idsOverride?pool.length:ui.count==='all'?pool.length:Number(ui.count));
  const started=new Date();
  const s={id:crypto.randomUUID(),subject:sub.id,mode,ids,cursor:0,drafts:{},results:{},startedAt:started.toISOString(),finishedAt:null,deadline:mode==='exam'&&Number(ui.minutes)?new Date(started.getTime()+Number(ui.minutes)*60000).toISOString():null,title:idsOverride?'Bộ câu hỏi đã chọn':sub.chapters.find(c=>c.id===ui.chapter)?.title||'Tất cả chương / bộ đề'};
  state.sessions.push(s);ui.session=s.id;ui.page='study';$('#detail-dialog').close();render();window.scrollTo(0,0);await save();tick();
}
async function finishSession(automatic=false) {
  const s=session();if(!s||s.finishedAt)return;
  const exam=s.mode==='exam';
  if(!automatic && !await confirmAction(exam?'Nộp bài thi?':'Kết thúc phiên học?',exam?'Bài thi sẽ được chấm điểm. Câu chưa chọn đáp án được tính là sai.':'Các câu chưa làm vẫn được giữ trong lịch sử. Bạn có thể bắt đầu phiên mới để luyện tiếp.'))return;
  if(s.finishedAt)return;
  if(automatic&&$('#confirm-dialog').open)$('#confirm-dialog').close('cancel');
  if(exam){const sub=subjectById(s.subject);for(const id of s.ids){const selected=s.drafts[id]||[];s.results[id]={selected,correct:grade(questionById(sub,id),selected),at:new Date().toISOString()};}}
  s.finishedAt=new Date().toISOString();render();await save();if(automatic)toast('Đã hết giờ. Bài thi đã được nộp và chấm điểm.');
}
function exportState() {
  const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'}), url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=`goc-on-tap-${dayKey()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
async function navigate(page) {
  clearNoteTimer(); await save();ui.page=page;ui.search='';ui.status='';ui.listLimit=50;render();window.scrollTo(0,0);
}
let finishing=false;
function tick() {
  const s=session();
  if(ui.page!=='study'||!s||s.mode!=='exam'||s.finishedAt||!s.deadline)return;
  const left=Math.max(0,Math.ceil((new Date(s.deadline)-Date.now())/1000)), timer=$('#exam-timer');
  if(timer){timer.innerHTML=`${icon('clock')}<b>${String(Math.floor(left/60)).padStart(2,'0')}:${String(left%60).padStart(2,'0')}</b>`;timer.classList.toggle('urgent',left<60);}
  if(!left&&!finishing){finishing=true;finishSession(true).catch(e=>toast(e.message)).finally(()=>finishing=false);}
}

document.addEventListener('click', async event => {
  const el=event.target.closest('[data-action]');if(!el||el.disabled||!state)return;event.preventDefault();
  const action=el.dataset.action;
  try {
    if(action==='nav')return await navigate(el.dataset.page);
    if(action==='subject'){ui.subject=el.dataset.subject;ui.chapter='';localStorage.setItem('goc-on-tap-subject',ui.subject);render();return;}
    if(action==='mode'){ui.mode=el.dataset.mode;render();return;}
    if(action==='start')return await startSession();
    if(action==='resume'){ui.session=el.dataset.id;ui.page='study';render();window.scrollTo(0,0);tick();return;}
    if(action==='pause')return await navigate('home');
    if(action==='choose'){
      const s=session(),q=currentQuestion();if(s.finishedAt||s.results[q.id])return;
      let draft=s.drafts[q.id]||[];
      s.drafts[q.id]=q.type==='multiple_choice'?(draft.includes(el.dataset.option)?draft.filter(x=>x!==el.dataset.option):[...draft,el.dataset.option]):[el.dataset.option];
      render();return await save();
    }
    if(action==='check'){
      const s=session(),q=currentQuestion(), selected=s.drafts[q.id]||[];
      if(s.mode==='exam'||s.finishedAt||s.results[q.id]||(!selected.length&&q.gradable))return;
      s.results[q.id]={selected:[...selected],correct:grade(q,selected),at:new Date().toISOString()};render();return await save();
    }
    if(['previous','next','jump'].includes(action)){
      const s=session();
      if(action==='next'&&s.cursor===s.ids.length-1){if(s.finishedAt)return await navigate('home');return await finishSession();}
      s.cursor=action==='jump'?Number(el.dataset.index):Math.max(0,Math.min(s.ids.length-1,s.cursor+(action==='next'?1:-1)));
      clearNoteTimer();render();window.scrollTo(0,0);return await save();
    }
    if(action==='finish')return await finishSession();
    if(action==='bookmark'){
      const k=keyOf(el.dataset.subject,el.dataset.id);state.bookmarks=state.bookmarks.includes(k)?state.bookmarks.filter(x=>x!==k):[...state.bookmarks,k];
      render();if($('#detail-dialog').open&&ui.detail)showDetail(ui.detail.id,ui.detail.essay);return await save();
    }
    if(action==='retry-wrong'){
      const s=session(),sub=subjectById(s.subject);ui.subject=s.subject;
      return await startSession(s.ids.filter(id=>s.results[id]?.correct===false).map(id=>questionById(sub,id)),'wrong');
    }
    if(action==='kind'){ui.kind=el.dataset.kind;ui.listLimit=50;render();return;}
    if(action==='more'){ui.listLimit=(ui.listLimit||50)+50;render();return;}
    if(action==='detail')return showDetail(el.dataset.id,el.dataset.essay==='true');
    if(action==='close-detail'){clearNoteTimer();$('#detail-dialog').close();return await save();}
    if(action==='essay-done'){
      const k=el.dataset.key;state.essayDone=state.essayDone.includes(k)?state.essayDone.filter(x=>x!==k):[...state.essayDone,k];render();showDetail(el.dataset.id,true);return await save();
    }
    if(action==='single-practice')return await startSession([questionById(subject(),el.dataset.id)],'practice');
    if(action==='practice-list')return await startSession(filterQuestions(subject(),state,{chapter:ui.chapter,search:ui.search,status:ui.status,mode:ui.page==='bookmarks'?'bookmarked':undefined}),'practice');
    if(action==='export'){exportState();return;}
    if(action==='import'){$('#import-file').click();return;}
    if(action==='retry-save')return await save();
    if(action==='goal'){
      $('#detail-content').innerHTML=`<div class="modal-heading"><h2>Mục tiêu mỗi ngày</h2><button class="icon-btn" data-action="close-detail" aria-label="Đóng">${icon('close')}</button></div><p>Một mục tiêu vừa sức giúp bạn duy trì thói quen.</p><label>Số lượt trả lời mỗi ngày<input id="daily-goal" type="number" min="1" max="500" value="${state.goal}"></label><div class="modal-actions">${button('save-goal','Lưu mục tiêu')}</div>`;ui.detail=null;$('#detail-dialog').showModal();return;
    }
    if(action==='save-goal'){
      const value=Number($('#daily-goal').value);if(!Number.isInteger(value)||value<1||value>500)return toast('Nhập số nguyên từ 1 đến 500.');state.goal=value;$('#detail-dialog').close();render();return await save();
    }
  } catch(error){toast(error.message);}
});
document.addEventListener('change',event=>{
  const field=event.target.dataset.field;if(!field||!state)return;
  ui[field]=event.target.value;ui.listLimit=50;
  if(field==='subject'){ui.chapter='';localStorage.setItem('goc-on-tap-subject',ui.subject);}
  render();
});
document.addEventListener('input',event=>{
  if(!state)return;
  if(event.target.dataset.note){
    state.notes[event.target.dataset.note]=event.target.value;clearTimeout(noteTimer);noteTimer=setTimeout(()=>{noteTimer=null;save().catch(()=>{});},350);
    // Protect the last few typed characters when the browser is closed immediately.
    localStorage.setItem('goc-on-tap-note-draft',JSON.stringify({key:event.target.dataset.note,value:event.target.value}));
  }
  if(event.target.dataset.field==='search'){
    ui.search=event.target.value;ui.listLimit=50;const position=event.target.selectionStart;
    render();const search=$('#question-search');search.focus();search.setSelectionRange(position,position);
  }
});
$('#detail-dialog').addEventListener('close',()=>{if(state){clearNoteTimer();save().catch(()=>{});}});
$('#import-file').addEventListener('change',async event=>{
  const file=event.target.files[0];event.target.value='';if(!file)return;
  try{
    if(file.size>30000000)throw new Error('Tệp sao lưu vượt quá 30 MB.');
    const imported=JSON.parse(await file.text());
    if(imported.version!==1||!Array.isArray(imported.sessions))throw new Error('Tệp không phải bản sao lưu Góc ôn tập.');
    if(!await confirmAction('Khôi phục tiến độ?','Tiến độ hiện tại sẽ được thay bằng bản sao lưu. Hãy xuất bản sao hiện tại nếu bạn muốn giữ lại.'))return;
    await saveChain;const response=await request('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,state:imported})});
    state=response.state||imported;revision=response.revision;saveFailed=false;$('#save-error').hidden=true;localStorage.removeItem('goc-on-tap-note-draft');ui.page='home';ui.session=null;render();toast('Đã khôi phục tiến độ thành công.');
  }catch(e){toast('Không thể khôi phục: '+e.message);}
});
window.addEventListener('beforeunload',event=>{if(pending||saveFailed||noteTimer){if(noteTimer){clearTimeout(noteTimer);noteTimer=null;save().catch(()=>{});} if(pending||saveFailed){event.preventDefault();event.returnValue='';}}});
setInterval(tick,1000);

try {
  const data=await Promise.all([request('/api/catalog'),request('/api/state')]);
  catalog=data[0];state=data[1].state;revision=data[1].revision;
  ui.subject=localStorage.getItem('goc-on-tap-subject')||'CNPM';if(!subject()){ui.subject='CNPM';localStorage.setItem('goc-on-tap-subject',ui.subject);}
  const draft=JSON.parse(localStorage.getItem('goc-on-tap-note-draft')||'null');
  const draftSubject=typeof draft?.key==='string'?catalog.subjects.find(s=>draft.key.startsWith(s.id+':')):null;
  if(draftSubject&&typeof draft.value==='string'&&[...draftSubject.questions,...draftSubject.essays].some(q=>keyOf(draftSubject.id,q.id)===draft.key)&&state.notes[draft.key]!==draft.value){
    // A recovery prompt avoids silently overwriting notes restored from a backup.
    if(await confirmAction('Khôi phục ghi chú đang viết?','Có một ghi chú lưu tạm trong trình duyệt. Bạn có muốn khôi phục nội dung này không?')){state.notes[draft.key]=draft.value;await save();}
  }
  localStorage.removeItem('goc-on-tap-note-draft');render();
} catch(error) {
  $('#app').innerHTML=`<div class="boot"><span class="brand-mark">g.</span><h1>Chưa mở được không gian học</h1><p>${escape(error.message)}</p><p>Hãy chạy START.bat hoặc python on-tap/server.py, sau đó tải lại trang.</p><button class="btn" data-action="reload">Tải lại trang</button></div>`;
  $('[data-action="reload"]').addEventListener('click',()=>location.reload());
}
