
'use strict';
// 1. Configuration and storage. Each record belongs to a person and a local date.

const SPORTS = { 'Football': '⚽', 'Gym': '🏋️', 'Wall climbing': '🧗', 'Tennis': '🎾', 'Swimming': '🏊', 'Jogging': '🏃', 'Walking': '🚶', 'Pilates': '🧘', 'Yoga': '🧘' };
const BODY = ['Energetic', 'Comfortable', 'Relaxed', 'Tired', 'Exhausted', 'Sore', 'Unwell'];
const MIND = ['Motivated', 'Focused', 'Productive', 'Unmotivated', 'Distracted', 'Overwhelmed', 'Mentally drained'];
const MOODS = { '😊': 'Happy', '😌': 'Calm', '🥰': 'Loved', '😐': 'Neutral', '😟': 'Anxious', '😢': 'Sad', '😠': 'Angry', '😣': 'Stressed' };
const SLOTS = ['AM', 'PM', 'Night'];
const STUDY_TYPES = ['Study', 'Work'];
// Friendly names for common zones; the browser supplies the worldwide list.
const ZONE_NAMES = {
    auto: 'Automatic (device time zone)', UTC: 'UTC',
    'Asia/Jerusalem': 'Israel (Jerusalem)', 'Asia/Shanghai': 'China (Beijing / Shanghai)',
    'Asia/Hong_Kong': 'Hong Kong', 'Asia/Taipei': 'Taiwan (Taipei)',
    'Asia/Tokyo': 'Japan (Tokyo)', 'Asia/Seoul': 'South Korea (Seoul)',
    'Asia/Singapore': 'Singapore', 'Asia/Kolkata': 'India (Kolkata)',
    'Asia/Calcutta': 'India (Kolkata)', 'Europe/London': 'United Kingdom (London)',
    'Europe/Paris': 'France (Paris)', 'Europe/Berlin': 'Germany (Berlin)',
    'America/New_York': 'US (New York)', 'America/Chicago': 'US (Chicago)',
    'America/Denver': 'US (Denver)', 'America/Los_Angeles': 'US (Los Angeles)',
    'Australia/Sydney': 'Australia (Sydney)', 'Pacific/Auckland': 'New Zealand (Auckland)'
};
const zoneLabel = z => ZONE_NAMES[z] || z.replaceAll('_', ' ').replaceAll('/', ' / ');
function zoneOptions(selected, query = '') {
    const common = Object.keys(ZONE_NAMES), zones = [...new Set([
        ...common, ...(Intl.supportedValuesOf?.('timeZone') || []), selected
    ])].filter(z => z && (z === 'auto' || validZone(z)));
    const q = query.trim().toLowerCase().replaceAll('_', ' ');
    return zones.filter(z => z === selected || `${zoneLabel(z)} ${z.replaceAll('_', ' ')}`.toLowerCase().includes(q))
        .map(z => `<option value="${esc(z)}" ${z === selected ? 'selected' : ''}>${esc(zoneLabel(z))}</option>`).join('');
}
function validZone(z) { if (typeof z !== 'string' || !z) return false; try { clock(z); return true; } catch { return false; } }
const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
function effectiveZone(id) { const p = db.profiles[id]; return p.zone !== 'auto' ? p.zone : id === 'a' ? deviceZone() : (p.resolvedZone && p.resolvedZone !== 'auto' && validZone(p.resolvedZone) ? p.resolvedZone : 'UTC'); }
function zoneCaption(id) { const p = db.profiles[id], z = effectiveZone(id); if (id === 'b' && p.zone === 'auto' && (!p.resolvedZone || p.resolvedZone === 'auto' || !validZone(p.resolvedZone))) return 'Time zone not yet shared · UTC'; const offset = new Intl.DateTimeFormat('en',{timeZone:z,timeZoneName:'shortOffset'}).formatToParts(new Date()).find(x=>x.type==='timeZoneName')?.value || ''; return zoneLabel(z) + ' · ' + offset; }
function syncDeviceZone() { const p = db.profiles.a; if (p.zone === 'auto' && p.resolvedZone !== deviceZone()) { p.resolvedZone = deviceZone(); p.zoneUpdatedAt = new Date().toISOString(); save(); } }
function studyType(value, id) {
    const v = String(value || '').trim().toLowerCase();
    return v === 'work' ? 'Work' : v === 'study' ? 'Study' : id === 'b' ? 'Work' : 'Study';
}
function normalizeProfiles(data) {
    for (const [id, p] of Object.entries(data.profiles)) {
        p.study = studyType(p.study, id);
        if (!p.zone || !validZone(p.zone)) p.zone = 'auto';
    }
    // Older backups have no planner; migrate without changing daily records.
    data.plans ??= { a: [], b: [] };
    for (const id of ['a', 'b']) data.plans[id] ??= [];
    return data;
}
const $ = id => document.getElementById(id);
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dateObj = d => new Date(d + 'T12:00:00Z');
const dateKey = d => d.toISOString().slice(0, 10);
function localDate(zone) { const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone === 'auto' ? undefined : zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(x => [x.type, x.value])); return `${parts.year}-${parts.month}-${parts.day}`; }
function clock(zone) { return new Intl.DateTimeFormat('en-GB', { timeZone: zone === 'auto' ? undefined : zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()); }
function shift(d, n) { const x = dateObj(d); x.setUTCDate(x.getUTCDate() + n); return dateKey(x); }
function monthStart(d) { return d.slice(0, 7) + '-01'; }
function nextMonth(d, n) { const x = dateObj(monthStart(d)); x.setUTCMonth(x.getUTCMonth() + n); return dateKey(x); }
function weekStart(d) { return shift(d, -((dateObj(d).getUTCDay() + 6) % 7)); }
function fmt(d, opts = { month: 'short', day: 'numeric' }) { return new Intl.DateTimeFormat('en-US', { ...opts, timeZone: 'UTC' }).format(dateObj(d)); }
function duration(h) { return `${Math.floor(h)}h${h % 1 ? ' 30m' : ''}`; }
function blank() { return { sports: [], hours: null, notes: {}, body: [], mind: [], moods: ['', '', ''], custom: [] }; }
function initial() { return { mode: 'solo', active: 'a', sample: false, profiles: { a: { name: 'Me', avatar: '🌷', zone: 'auto', study: 'Study', max: 8, sports: {}, categories: [] }, b: { name: 'Partner', avatar: '🐻', zone: 'Asia/Shanghai', study: 'Work', max: 14, sports: {}, categories: [] } }, entries: { a: {}, b: {} }, plans: { a: [], b: [] } }; }
let db = initial();
function setPerson(slot, user) {
    const fresh = initial();
    const journal = user?.journal;
    db.profiles[slot] = journal?.profile || { ...fresh.profiles[slot], name: user?.name || (slot === 'a' ? 'Me' : 'Partner'), ...(slot === 'b' ? {zone:'auto'} : {}) };
    db.entries[slot] = journal?.entries || {};
    db.plans[slot] = journal?.plans || [];
}
function ownJournal() {
    return { profile: db.profiles.a, entries: db.entries.a, plans: db.plans.a };
}
setPerson('a', accountState.own);
setPerson('b', accountState.partner);
db.mode = accountState.partner ? 'pair' : 'solo';
normalizeProfiles(db);
let choosingPeriod = false;
let page = 'today', openNotes = new Set(), moodSlot = -1, addingSport = false, extended = false, expandedMetric = '', period = 'Month', anchor = '', journeyPerson = db.active, journalDate = '', editDate = '';
const profile = () => db.profiles[db.active];
const today = () => localDate(effectiveZone(db.active));
const ids = () => db.mode === 'solo' ? [db.active] : [db.active, db.active === 'a' ? 'b' : 'a'];
// Manual data and task-generated data stay separate, so undo never erases manual work.
const rawRecord = (id, d) => db.entries[id][d] || blank();
function mergedRecord(r) {
    const result = { ...r, sports: [...r.sports], notes: { ...r.notes } };
    for (const item of r.linked || []) {
        if (item.sport && !result.sports.includes(item.sport)) result.sports.push(item.sport);
        const key = item.sport ? 'movement' : ({ study:'study', daily:'bits', food:'body', health:'body' })[item.kind];
        if (!key || !item.text || (item.sport && item.text === item.sport)) continue;
        const existing = pointList(result.notes[key]);
        result.notes[key] = [...new Set([...existing, ...pointList(item.text)])].join('\n');
    }
    return result;
}
const record = (id, d) => mergedRecord(rawRecord(id,d));
function editRecord() { return db.entries[db.active][editDate] ??= (blank()); }
const sportsFor = p => ({ ...SPORTS, ...p.sports });
const hasStudy = r => (r.hours !== null && r.hours > 0) || !!r.notes.study?.trim();
const hasNew = r => !!r.notes.new?.trim();
const hasContent = r => (r.linked || []).length || r.sports.length || r.hours !== null || r.body.length || r.mind.length || r.moods.some(Boolean) || r.custom.length || Object.values(r.notes).some(t => t.trim());
function action(name, label, attrs = '', cls = '') { return `<button type="button" class="${cls}" data-action="${name}" ${attrs}>${label}</button>`; }
function data(k, v) { return `data-${k}="${esc(v)}"`; }
function title(name, sub) { return `<header><div><h1>${name}</h1><small>${sub}</small></div>${action('settings', '⚙', 'aria-label="Settings"', 'soft')}</header>`; }
function section(label, cls, content) { return `<div class="section"><div class="label ${cls}">${label}</div>${content}</div>`; }
function pointList(text) { return (text || '').split(/\r?\n/).map(x => x.trim().replace(/^(?:•\s*|[*–—-]\s+|\d+[.)]\s+)/, '').trim()).filter(Boolean); }
function lines(text, icon = '•') { return pointList(text).map(x => `<p class="bullet">${icon} ${esc(x)}</p>`).join(''); }
function col(items) { return `<div class="columns" style="--cols:${items.length}">${items.map(x => `<div>${x}</div>`).join('')}</div>`; }
function noteText(t) { return t?.trim() ? `<p class="note">${esc(t)}</p>` : ''; }
function footer() { $('nav').hidden = false; $('nav').innerHTML = [['today', '⌂', 'Today'], ['journal', '▦', 'Journal'], ['journey', '♧', 'Journey']].map(([k, i, n]) => action('page', `<span>${i}</span>${n}`, data('value', k) + (page === k ? ' aria-current="page"' : ''), page === k ? 'active' : '')).join(''); $('nav').classList.toggle('hidden', ['edit', 'settings'].includes(page)); }
// 2. Shared day renderer: reused for Today and Journal, with one or two columns.
function dayPanel(dates, live = false) {
    const people = ids(), rows = people.map((id, i) => ({ id, p: db.profiles[id], r: record(id, dates[i]), d: dates[i] }));
    let html = col(rows.map(({ id, p, d }) => `<div class="person center"><div class="avatar">${esc(p.avatar)}</div><h3>${esc(p.name)}</h3>${live ? `<div class="clock" data-clock="${id}">${clock(effectiveZone(id))}</div><small>${fmt(d, { month: 'short', day: 'numeric', weekday: 'short' })}</small><small class="zone-caption" data-zone-caption="${id}">${esc(zoneCaption(id))}</small>` : ''}</div>`));
    const add = (label, cls, fn) => { const contents = rows.map(fn); if (contents.some(Boolean))
        html += section(label, cls, col(contents)); };
    add('Movement', 'movement', ({ p, r }) => r.sports.map(s => `<p>${esc(sportsFor(p)[s] || '🌿')} ${esc(s)}</p>`).join('') + noteText(r.notes.movement));
    const mixedStudy = new Set(rows.map(x => x.p.study)).size > 1;
    add(mixedStudy ? 'Study / Work' : esc(rows[0].p.study), 'study', ({ p, r }) => {
        const content = (r.hours !== null ? `<p><strong>${duration(r.hours)}</strong></p>` : '') + lines(r.notes.study);
        return content && mixedStudy ? `<small>${esc(p.study)}</small>${content}` : content;
    });
    add('Daily bits', 'bits', ({ r }) => lines(r.notes.bits) + lines(r.notes.new, '✨') + lines(r.notes.wins, '☆'));
    add('Other activities', 'gold', ({ p, r }) => p.categories.filter(c => r.custom.includes(c.id) || r.notes['c:' + c.id]?.trim()).map(c => `<p>${esc(c.icon)} ${esc(c.name)}</p>` + noteText(r.notes['c:' + c.id])).join(''));
    add(live ? 'How we are' : 'How we were', 'well', ({ r }) => (r.body.length ? `<p><small>Body · </small>${esc(r.body.join(', '))}</p>` : '') + noteText(r.notes.body) + (r.mind.length ? `<p><small>Mind · </small>${esc(r.mind.join(', '))}</p>` : '') + noteText(r.notes.mind) + (r.moods.some(Boolean) ? `<p><small>Emotion · </small>${r.moods.map((m, i) => `<span title="${SLOTS[i]}">${esc(m || '–')}</span>`).join(' ')}</p>` : '') + noteText(r.notes.emotion));
    if (!rows.some(x => hasContent(x.r)))
        html += '<p class="empty center">A little space for your day.</p>';
    return `<div class="panel">${html}</div>`;
}
function todayView() { return title('little by little', db.mode === 'solo' ? 'My days, my journey.' : 'Our days, our journey.') + `<div class="row spread"><h2>${db.mode === 'pair' ? 'Our Day' : 'My Day'}</h2>${db.mode === 'solo' ? `<small>${fmt(today(), { weekday: 'long', month: 'short', day: 'numeric' })}</small>` : ''}</div>` + dayPanel(ids().map(id => localDate(effectiveZone(id))), true) + quickActions() + action('edit', '＋ Update my day', data('date', today()), 'primary') + plansHome() + ``; }
function quickActions() {
    return `<div class="quick-actions" aria-label="Quick recording">${[['movement','↗','Move'],['study','▤',profile().study],['bits','✎','Daily bits'],['well','☺','Check-in']].map(([key,icon,label])=>action('quick',`<span aria-hidden="true">${icon}</span>${esc(label)}`,data('key',key),'quick '+key)).join('')}</div>`;
}
// 3. Plans: a second entry path into the same journal, not a separate statistics system.
const PLAN_TYPES = { health: 'Health & movement', study: 'Study / Work', daily: 'Everyday', food: 'Meals' };
const PLAN_COLORS = { health:'movement', study:'study', daily:'bits', food:'gold' };
let planDraft = null, planPerson = db.active, quickSection = '';
const planExpanded = new Set();
const plansFor = id => db.plans[id];
const tomorrow = id => shift(localDate(effectiveZone(id)), 1);
const planType = (id, kind) => kind === 'study' ? db.profiles[id].study : PLAN_TYPES[kind] || 'Everyday';
function planGroup(id, plan) {
    if (!plan.due) return 'undated';
    const now = localDate(effectiveZone(id));
    if (plan.due < now) return 'earlier';
    if (plan.due === now) return 'current';
    return plan.due === tomorrow(id) ? 'tomorrow' : 'future';
}
function planDate(id, plan) {
    if (!plan.due) return 'Someday';
    const group = planGroup(id, plan);
    return `<span class="plan-date ${group}">${fmt(plan.due, {month:'short',day:'numeric',year:'numeric'})}</span>`;
}
function planLine(id, plan, editable = false, showDate = true) {
    const attrs = data('value', plan.id);
    return `<div class="plan-item ${plan.done ? 'completed' : ''}">${editable ? action('planToggle', plan.done ? '✓' : '○', attrs + ` aria-label="${plan.done ? 'Undo completion' : 'Complete today'}: ${esc(plan.text)}" aria-pressed="${!!plan.done}" title="${plan.done ? 'Undo completion' : 'Complete today'}"`, 'plan-check') : ''}<div class="grow"><p>${esc(plan.text)}</p>${showDate ? `<small>${planDate(id,plan)}${plan.done ? (plan.completedOn ? ' · Done ' + fmt(plan.completedOn) : ' · Done (older version)') : ''}</small>` : ''}</div>${editable && !plan.done ? action('planEdit', '✎', attrs + ' aria-label="Edit plan"', 'plan-check') : !editable && plan.done ? '<small>✓</small>' : ''}</div>`;
}
function newPlan(due = today(), kind = 'study') {
    planDraft = { id: '', kind, text: '', due, sport:'', sports:[], done: false };
}
function planForm() {
    const draft = planDraft;
    if (!draft) return '';
    const id = db.active, p = profile();
    const selected = draft.id ? (draft.sport ? [draft.sport] : []) : draft.sports || [];
    const health = draft.kind === 'health';
    const sportOptions = [...new Set([...Object.keys(sportsFor(p)), ...selected])];
    const sportHint = draft.id ? 'Select one sport (optional)' : 'Select sports (optional)';
    const sports = health ? `<div class="note-label">${sportHint}</div><div class="tags">${sportOptions.map(sp=>action('planSport',esc(sp),data('value',sp)+` aria-pressed="${selected.includes(sp)}"`,'chip'+(selected.includes(sp)?' on':''))).join('')}</div>` : '';
    const multiSport = health && selected.length > 1;
    const hint = draft.id ? 'Edit this task only.' : multiSport ? 'Each selected sport becomes a separate plan.' : selected.length ? 'Optional description for this sport.' : 'One point per line. Return starts another point; paste a list to add several at once.';
    return `<form id="plan-form" class="plan-form"><div class="row spread"><h3>${draft.id ? 'Edit plan' : 'Add plans'}</h3>${action('planCancel','×','aria-label="Cancel plan"','edit')}</div><label class="note-label" for="plan-kind">Category</label><select id="plan-kind">${Object.keys(PLAN_TYPES).map(k => `<option value="${k}" ${k === draft.kind ? 'selected' : ''}>${esc(planType(id,k))}</option>`).join('')}</select>${sports}<label class="note-label" for="plan-text">${selected.length ? 'Description (optional)' : 'Plans'}</label><textarea id="plan-text" rows="${draft.id?2:4}" aria-describedby="plan-hint" ${multiSport?'disabled':''}>${esc(draft.text)}</textarea><small id="plan-hint">${hint}</small><div class="tags plan-presets">${[[today(),'Today'],[tomorrow(id),'Tomorrow'],['','Someday']].map(([d,label])=>action('planDate',label,data('value',d),'chip'+((draft.due||'')===d?' on':''))).join('')}</div><label class="note-label" for="plan-due">Date (optional)</label><input type="date" id="plan-due" value="${esc(draft.due || '')}"><p id="plan-error" class="plan-error" role="alert" hidden></p><div class="row spread">${draft.id ? action('planDelete','Delete',data('value',draft.id),'danger') : action('planCancel','Cancel','','edit')}${action('planSave',draft.id?'Save changes':'Add plans','','soft')}</div></form>`;
}
function groupedPlans(id, list, editable, showDate=true) {
    return Object.keys(PLAN_TYPES).map(kind => {
        const items = list.filter(p => p.kind === kind);
        return items.length ? `<div class="plan-category ${PLAN_COLORS[kind]}">${esc(planType(id,kind))}</div>` + items.map(p=>planLine(id,p,editable,showDate)).join('') : '';
    }).join('');
}
function planFold(key, label, content, count) {
    if (!count) return '';
    return `<div class="section">${action('planFold', `<span>${label}</span><small>${count}</small><span>${planExpanded.has(key)?'⌃':'⌄'}</span>`,data('key',key)+` aria-expanded="${planExpanded.has(key)}"`,'plan-fold')}${planExpanded.has(key)?content:''}</div>`;
}
const taskFeedbackRegion = '<div id="task-feedback" role="status" class="task-feedback"></div>';
function plansHome() {
    if (!ids().includes(planPerson)) planPerson = db.active;
    const id = planPerson, own = id === db.active, list = plansFor(id), now = localDate(effectiveZone(id));
    const group = g => list.filter(p=>!p.done && planGroup(id,p)===g).sort((a,b)=>(a.due||'').localeCompare(b.due||''));
    const current = group('current'), upcoming = [...group('tomorrow'),...group('future'),...group('undated')], earlier = group('earlier');
    const completed = list.filter(p=>p.done && p.completedOn===now);
    let html = `<div class="panel planner"><div class="row spread"><h2>To-do</h2>${own?action('planNew','＋ Add', '', 'edit'):''}</div>`;
    if (db.mode === 'pair') html += `<div class="segmentbar">${ids().map(x=>action('planPerson',esc(db.profiles[x].name),data('value',x),'segment'+(x===id?' on':''))).join('')}</div>`;
    html += `<div class="row spread"><small>Today · ${fmt(now)}</small>${own?'':'<small>Read only</small>'}</div>`;
    html += taskFeedbackRegion;
    if (own && planDraft) html += planForm();
    html += current.length ? groupedPlans(id,current,own,false) : '<p class="empty">Nothing planned for today.</p>';
    html += planFold('completed','Completed & recorded',groupedPlans(id,completed,own,false),completed.length);
    const futureContent = [['tomorrow','Tomorrow'],['future','Later'],['undated','Someday']].map(([g,label])=>{const rows=group(g);return rows.length?`<div class="plan-heading ${g}">${label}</div>`+groupedPlans(id,rows,own):'';}).join('');
    html += planFold('upcoming','Upcoming',futureContent,upcoming.length);
    html += planFold('earlier','Still open',groupedPlans(id,earlier,own),earlier.length);
    const past = list.filter(p=>p.done && p.completedOn!==now);
    html += planFold('past','Earlier completed',groupedPlans(id,past,own),past.length);
    return html + '</div>';
}
function completePlan(id, plan) {
    if (plan.done) {
        // Remove only the contribution from this task; retain independent records.
        const r = db.entries[id][plan.completedOn];
        if (r) {
            r.linked = (r.linked || []).filter(x=>x.id!==plan.id);
            if (!hasContent(r)) delete db.entries[id][plan.completedOn];
        }
        plan.done = false; delete plan.completedOn;
    } else {
        const d = localDate(effectiveZone(id)), r = db.entries[id][d] ??= blank();
        r.linked ??= [];
        r.linked.push({id:plan.id,kind:plan.kind,text:plan.text,sport:plan.kind==='health'?(plan.sport||''):''});
        plan.done = true; plan.completedOn = d;
    }
}
function calendarPlanMarks(people, d) {
    const groups = new Set(people.flatMap(id => plansFor(id).filter(p=>!p.done && p.due===d).map(p=>planGroup(id,p))));
    const slots = [['tomorrow',groups.has('tomorrow')],['future',groups.has('future')],['current',groups.has('current')||groups.has('earlier')]];
    return slots.filter(([,on])=>on).map(([g])=>`<i class="plan-dot ${g}" aria-label="${g==='current'?'Open or due':g} plan"></i>`).join('');
}
function datePlans(people,d) {
    const lists=people.map(id=>plansFor(id).filter(p=>p.due===d));
    return `<div class="panel"><div class="row spread"><h2>Plans for ${fmt(d)}</h2>${action('openPlans','＋ Plan',data('date',d),'edit')}</div>${taskFeedbackRegion}${planForm()}${people.map((id,i)=>lists[i].length?`<div class="section"><h3>${esc(db.profiles[id].name)}</h3>${groupedPlans(id,lists[i],id===db.active)}</div>`:'').join('') || '<p class="empty">No plans for this date.</p>'}</div>`;
}
// Task-generated descriptions are editable separately from manual text.
function linkedEditor(k) {
    const r=rawRecord(db.active,editDate), linked=(r.linked||[]).filter(x=> (x.sport?'movement':({study:'study',daily:'bits',food:'body',health:'body'})[x.kind])===k);
    return linked.length?`<div class="linked-records"><small>From to-do</small>${linked.map(x=>`<div class="row spread"><span class="grow">${x.sport?esc(x.sport)+(x.text!==x.sport?' · '+esc(x.text):''):esc(x.text)}</span>${action('editLinked','✎',data('value',x.id),'edit')}</div>${openNotes.has('link:'+x.id)?`<textarea rows="2" data-link="${esc(x.id)}" aria-label="Edit completed activity">${esc(x.text)}</textarea>${action('planToggle','Undo completion',data('value',x.id),'edit')}`:''}`).join('')}</div>`:'';
}
function planInSection(kind, key) {
    return linkedEditor(key)+action('sectionPlan','＋ Plan',data('key',kind),'edit plan-link')+(planDraft?.location===(key==='movement'?'movement':kind) ? planForm():'');
}

// 3. Daily recording: compact choices, descriptions expand in place.
function chips(key, values, selected) { return `<div class="tags">${values.map(v => action('toggle', esc(v), data('key', key) + ' ' + data('value', v) + ` aria-pressed="${selected.includes(v)}"`, 'chip' + (selected.includes(v) ? ' on' : ''))).join('')}</div>`; }
function noteField(key, label, value) {
    const id = 'note-' + key;
    return `<label class="note-label" for="${esc(id)}">${esc(label)}</label><textarea id="${esc(id)}" rows="2" data-note="${esc(key)}" aria-label="${esc(label)}">${esc(value || '')}</textarea><small>One point per line · Return to add another</small>`;
}
function description(key, label) {
    const value = rawRecord(db.active,editDate).notes[key] || '', isOpen = openNotes.has(key);
    return action('note', `✎ ${isOpen ? 'Hide' : value ? 'Edit' : 'Add'} ${label}`, data('key', key) + ` aria-expanded="${isOpen}"`, 'edit') + (isOpen ? `<textarea rows="2" data-note="${esc(key)}" aria-label="${esc(label)}">${esc(value)}</textarea>${key==='study'?'<small>One point per line · Return to add another</small>':''}` : key==='study'?lines(value):noteText(value));
}
function editView() {
    const p = profile(), r = rawRecord(db.active,editDate), max = extended ? 24 : Math.max(p.max, r.hours || 0), hours = r.hours ?? 0;
    let html = `<header><div><h1>My day</h1><small>${fmt(editDate, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · ${esc(p.name)}</small></div>${action('done', 'Done', '', 'soft')}</header><div id="edit-date-notice" class="notice" ${editDate===today()?'hidden':''}>Editing ${fmt(editDate)}. Your current date is ${fmt(today())}.</div>${taskFeedbackRegion}<div class="panel">`;
    html += section('Movement', 'movement', chips('sports', Object.keys(sportsFor(p)), mergedRecord(r).sports) + action('addSport', '＋ Other', '', 'edit') + (addingSport ? `<div class="inline-input"><input id="sport-name" aria-label="Exercise name" maxlength="36">${action('saveSport', 'Add', '', 'soft')}</div>` : '') + description('movement', 'description') + planInSection('health','movement'));
    html += section(esc(p.study), 'study', `<div class="row spread"><strong id="hour-value">${r.hours === null ? 'Not recorded' : duration(hours)}</strong><div>${action('clearHours', 'Clear', '', 'edit')}</div></div><input type="range" id="hours" aria-label="${esc(p.study)} duration" min="0" max="${max}" step="0.5" value="${hours}"><div class="row spread"><small>0h</small><small>${max}h</small></div><div class="row spread"><small>30-minute intervals</small>${action('extend', extended ? 'Usual range' : 'Extend range', '', 'edit')}</div>${description('study', 'description')}${planInSection('study','study')}`);
    const bitsOpen = openNotes.has('daily');
    html += section('Daily bits', 'bits',
        action('note', `✎ ${bitsOpen ? 'Hide details' : 'Edit daily bits'}`, data('key', 'daily') + ` aria-expanded="${bitsOpen}"`, 'edit') +
        (bitsOpen ? [['bits', 'Everyday things'], ['new', 'New experiences'], ['wins', 'Little accomplishments']]
            .map(([key, label]) => noteField(key, label, r.notes[key])).join('')
        : lines(r.notes.bits) + lines(r.notes.new, '✨') + lines(r.notes.wins, '☆')) + planInSection('daily','bits'));
    if (p.categories.length)
        html += section('Other activities', 'gold', p.categories.map(c => `<div class="row spread">${action('toggle', esc(c.name), data('key', 'custom') + ' ' + data('value', c.id) + ` aria-pressed="${r.custom.includes(c.id)}"`, 'chip' + (r.custom.includes(c.id) ? ' on' : ''))}</div>` + description('c:' + c.id, 'description')).join(''));
    html += section('How I am', 'well', `<h3>Body</h3>${chips('body', BODY, r.body)}${description('body', 'description')}${linkedEditor('body')}${action('sectionPlan','＋ Health plan',data('key','health')+' '+data('value','body'),'edit plan-link')}${action('sectionPlan','＋ Meal plan',data('key','food'),'edit plan-link')}${planDraft && (['body','food'].includes(planDraft.location))?planForm():''}<h3>Mind</h3>${chips('mind', MIND, r.mind)}${description('mind', 'description')}<h3>Emotion</h3><div class="mood-row">${SLOTS.map((s, i) => action('moodSlot', `${s} ${esc(r.moods[i] || '＋')}`, data('index', i) + ` aria-expanded="${moodSlot === i}"`, moodSlot === i ? 'chip on' : '')).join('')}</div>${moodSlot >= 0 ? `<div class="emoji-picker">${Object.entries(MOODS).map(([e, t]) => action('mood', e, data('value', e) + ` aria-label="${t}" title="${t}"`, r.moods[moodSlot] === e ? 'chip on' : '')).join('')}${action('mood', '−', data('value', '') + ' aria-label="Clear emotion"')}</div>` : ''}${description('emotion', 'description')}`);
    return html + `</div>`;
}
// 4. Journal calendar: shared date, individual local-date records.
function journalView() {
    const d = journalDate || today(), start = monthStart(d), end = nextMonth(start, 1), first = weekStart(start), days = [];
    for (let x = first; x < end || days.length % 7 !== 0; x = shift(x, 1))
        days.push(x);
    const people = ids();
    return title('Journal', 'Our days, remembered.') + `<div class="panel"><div class="row spread">${action('journalMonth', '‹', data('value', -1) + ' aria-label="Previous month"')}<h2>${fmt(start, { month: 'long', year: 'numeric' })}</h2>${action('journalMonth', '›', data('value', 1) + ' aria-label="Next month"')}</div><div class="calendar">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<small>${x}</small>`).join('')}${days.map(x => { if (x < start || x >= end)
        return '<div></div>'; const rr = people.map(id => record(id, x)), icons = [rr.some(r => r.sports.length) ? '🏋️' : '', rr.some(hasStudy) ? '📖' : '', rr.some(hasNew) ? '✨' : '', rr.some(r => r.notes.wins?.trim()) ? '☆' : '']; const custom = people.flatMap(id => db.profiles[id].categories.filter(c => record(id, x).custom.includes(c.id) || record(id, x).notes['c:' + c.id]?.trim()).map(c => c.icon)); let marks = [...icons.filter(Boolean), ...new Set(custom)]; return action('journalDay', `<span class="cell-date"><span>${Number(x.slice(-2))}</span>${calendarPlanMarks(people,x)}</span><span class="marks">${esc(marks.slice(0, 3).join(''))}${marks.length > 3 ? '+' : ''}</span>`, data('date', x) + ` aria-label="${fmt(x, { month: 'long', day: 'numeric' })}"`, 'cell' + (x === d ? ' selected' : '') + (x === today() ? ' today' : '') + (db.mode === 'pair' && x === localDate(effectiveZone('b')) ? ' peer-today' : '')); }).join('')}</div><div class="legend"><span>My today (purple outline)</span>${db.mode==='pair'?'<span>Partner today (peach underline)</span>':''}<span>🏋️ Exercise</span><span>📖 Study/work</span><span>✨ New</span><span>☆ Win</span><span><i class="plan-dot tomorrow"></i> Tomorrow plan</span><span><i class="plan-dot future"></i> Later plan</span><span><i class="plan-dot current"></i> Open / due plan</span></div><div class="center">${action('journalToday', 'Today', '', 'edit')}</div></div><div class="row spread"><h2>${fmt(d, { weekday: 'short', month: 'long', day: 'numeric' })}</h2>${d <= today() ? action('edit', '✎ Edit my entry', data('date', d), 'edit') : ''}</div>` + dayPanel(people.map(() => d)) + datePlans(people,d);
}
// 5. Journey: one person, any calendar week/month/year, no comparisons.
function bounds(p, a) { if (p === 'Week') {
    const s = weekStart(a);
    return [s, shift(s, 7)];
} if (p === 'Month') {
    const s = monthStart(a);
    return [s, nextMonth(s, 1)];
} const s = a.slice(0, 4) + '-01-01'; return [s, `${Number(a.slice(0, 4)) + 1}-01-01`]; }
function periodMove(n) { const a = anchor || localDate(effectiveZone(journeyPerson)); anchor = period === 'Week' ? shift(weekStart(a), 7 * n) : period === 'Month' ? nextMonth(a, n) : `${Number(a.slice(0, 4)) + n}-01-01`; }
function metricRow(k, icon, label, n, sub, cls) { return action('metric', `<span class="symbol ${cls}">${icon}</span><span class="grow"><b>${esc(label)}</b>${sub ? `<br><small>${esc(sub)}</small>` : ''}</span><strong class="${cls}">${n} <small>${n===1?'day':'days'}</small></strong><small>${expandedMetric === k ? '⌄' : '›'}</small>`, data('key', k) + ` aria-expanded="${expandedMetric === k}"`, 'metric'); }
function pixels(s, e, pred, id, cls) { const days = []; for (let d = s; d < e; d = shift(d, 1))
    days.push(d); if (period !== 'Year')
    return `<div class="tags" style="margin-top:8px">${days.map(d => `<span class="pixel ${d > localDate(effectiveZone(id)) ? 'future' : pred(record(id, d)) ? 'active' : ''}" title="${fmt(d)}" style="width:12px;--pixel:var(--${cls})"></span>`).join('')}</div>`; return `<div class="pixels" style="--pixel:var(--${cls})">${'JFMAMJJASOND'.split('').map(m => `<small>${m}</small>`).join('')}${Array.from({ length: 31 }, (_, i) => Array.from({ length: 12 }, (_, m) => { const d = `${s.slice(0, 4)}-${String(m + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`, valid = dateKey(dateObj(d)) === d; return valid ? `<span class="pixel ${d > localDate(effectiveZone(id)) ? 'future' : pred(record(id, d)) ? 'active' : ''}" title="${fmt(d)}"></span>` : '<span class="pixel none"></span>'; })).flat().join('')}</div>`; }
// One compact row: arrows, selected period, and optional return to current.
function periodNavigation(a, s, label, zone) {
    const type = period === 'Year' ? 'number' : period === 'Month' ? 'month' : 'date';
    const value = period === 'Year' ? s.slice(0, 4) : period === 'Month' ? s.slice(0, 7) : a;
    const input = `<input id="period-picker" aria-label="Choose ${period.toLowerCase()}" type="${type}" value="${value}" ${type === 'number' ? 'min="1900" max="9998"' : ''}>`;
    const center = choosingPeriod ? input : action('choosePeriod', `${label} <span aria-hidden="true">⌄</span>`, 'aria-label="Choose ' + period.toLowerCase() + ': ' + esc(label) + '"', 'period-label');
    const current = s === bounds(period, localDate(zone))[0];
    const last = choosingPeriod ? action('applyPeriod', 'Done', '', 'period-reset') : current ? '' : action('currentPeriod', 'Current', '', 'period-reset');
    return `<div class="period-nav">${action('periodMove', '‹', data('value', -1) + ' aria-label="Previous period"', 'period-arrow')}${center}${action('periodMove', '›', data('value', 1) + ' aria-label="Next period"', 'period-arrow')}${last}</div>`;
}
function applyPeriod() {
    const v = $('period-picker')?.value || '';
    const d = period === 'Year' ? v + '-01-01' : period === 'Month' ? v + '-01' : v;
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && +d.slice(0, 4) >= 1900 && +d.slice(0, 4) <= 9998 && !isNaN(dateObj(d)) && dateKey(dateObj(d)) === d) {
        anchor = d;
        choosingPeriod = false;
        render();
    } else if ($('period-picker')) {
        $('period-picker').setCustomValidity('Choose a valid date or year.');
        $('period-picker').reportValidity();
    }
}
function journeyView() {
    if (!ids().includes(journeyPerson))
        journeyPerson = db.active;
    const id = journeyPerson, p = db.profiles[id], a = anchor || localDate(effectiveZone(id)), [s, e] = bounds(period, a), rr = Object.entries(db.entries[id]).map(([d,r])=>[d,mergedRecord(r)]).filter(([d]) => d >= s && d < e && d <= localDate(effectiveZone(id))).sort(([a], [b]) => b.localeCompare(a));
    const exercise = r => r.sports.length > 0, study = hasStudy, newExp = hasNew, count = fn => rr.filter(([, r]) => fn(r)).length, hrs = rr.reduce((n, [, r]) => n + (r.hours || 0), 0), timeDays = count(r => r.hours > 0);
    let label = period === 'Week' ? `${fmt(s)} – ${fmt(shift(e, -1), { month: 'short', day: 'numeric', year: 'numeric' })}` : period === 'Month' ? fmt(s, { month: 'long', year: 'numeric' }) : s.slice(0, 4);
    let html = title('Journey', 'Growing at our own pace.') + (db.mode === 'pair' ? `<div class="segmentbar">${ids().map(x => action('journeyPerson', esc(db.profiles[x].name), data('value', x), 'segment' + (x === id ? ' on' : ''))).join('')}</div>` : '') + `<div class="segmentbar">${['Week', 'Month', 'Year'].map(x => action('period', x, data('value', x), 'segment' + (x === period ? ' on' : ''))).join('')}</div><div class="panel">${periodNavigation(a, s, label, effectiveZone(id))}`;
    const metrics = [['exercise', '🏋️', 'Exercise', exercise, '', 'green', () => Object.keys(sportsFor(p)).filter(sp => rr.some(([, r]) => r.sports.includes(sp))).map(sp => `<div class="row spread"><span>${esc(sportsFor(p)[sp])} ${esc(sp)}</span><small>${count(r => r.sports.includes(sp))} days</small></div>`).join('')], ['study', '📖', p.study, study, `${hrs} hours total`, 'blue', () => `<small>Average on days with recorded time: ${timeDays ? (hrs / timeDays).toFixed(1) + 'h' : '—'}</small>`], ['new', '✨', 'New experiences', newExp, '', 'gold', () => rr.filter(([, r]) => hasNew(r)).slice(0, 3).map(([d, r]) => `<p><small>${fmt(d)}</small> ${esc(r.notes.new)}</p>`).join('')], ...p.categories.map(c => ['c:' + c.id, c.icon, c.name, r => r.custom.includes(c.id) || !!r.notes['c:' + c.id]?.trim(), '', 'green', () => ''])];
    for (const [k, icon, n, pred, sub, color, detail] of metrics) {
        html += `<div class="section">${metricRow(k, esc(icon), n, count(pred), sub, color === 'green' ? 'movement' : color === 'blue' ? 'study' : 'gold')}${expandedMetric === k ? `<div class="detail">${detail()}${pixels(s, e, pred, id, color)}<small>Colored = recorded; blank = no record or future.</small></div>` : ''}</div>`;
    }
    html += '</div>';
    for (const [k, n, i] of [['wins', 'Little wins', '☆'], ['new', 'New experiences', '✨']]) {
        const list = rr.filter(([, r]) => r.notes[k]?.trim());
        html += `<div class="panel"><h2 class="gold">${i} ${n}</h2>${list.length ? list.slice(0, 3).map(([d, r]) => `<div class="section"><small>${fmt(d)}</small>${lines(r.notes[k])}</div>`).join('') : '<p class="empty">Nothing recorded in this period.</p>'}${list.length > 3 ? `<details><summary class="edit">Show all ${list.length} dates</summary>${list.slice(3).map(([d, r]) => `<div class="section"><small>${fmt(d)}</small>${lines(r.notes[k])}</div>`).join('')}</details>` : ''}</div>`;
    }
    return html;
}
// 6. Account and journal settings.
function settingsView() { const p = profile(); return `<header><h1>Settings</h1>${action('done', 'Done', '', 'soft')}</header><div class="panel"><h2>My profile</h2>${[['name', 'Display name'], ['avatar', 'Avatar (emoji or text)']].map(([k, n]) => `<div class="setting"><label for="profile-${k}">${n}</label><input id="profile-${k}" data-profile="${k}" value="${esc(p[k])}" maxlength="60"></div>`).join('')}<div class="setting"><label for="profile-zone">Time zone</label><input type="search" id="zone-search" aria-label="Search time zones" placeholder="Search city or country" autocomplete="off"><select id="profile-zone" data-profile="zone">${zoneOptions(p.zone)}</select><small>${esc(zoneCaption('a'))}</small></div><div class="setting"><label for="profile-study">Study / work</label><select id="profile-study" data-profile="study">${STUDY_TYPES.map(v => `<option value="${v}" ${p.study === v ? 'selected' : ''}>${v}</option>`).join('')}</select></div><div class="setting"><label>Usual duration scale</label><select data-profile="max">${[4, 6, 8, 10, 12, 14, 16, 20, 24].map(x => `<option value="${x}" ${p.max === x ? 'selected' : ''}>0–${x} hours</option>`).join('')}</select></div><p class="notice">Time scale is a recording range, not a target.</p></div><div class="panel"><h2>Custom activities</h2><p class="notice">Add a personal category only if you want to track it. It will appear in Recording and Journey.</p>${p.categories.map(c => `<div class="row spread"><span>${esc(c.icon)} ${esc(c.name)}</span>${action('removeCategory', 'Remove', data('value', c.id), 'edit')}</div>`).join('')}<div class="inline-input"><input id="cat-icon" value="🌱" aria-label="Category icon" style="width:65px"><input id="cat-name" placeholder="Category name" maxlength="36">${action('addCategory', 'Add', '', 'soft')}</div></div><div class="panel"><h2>Your data</h2><p class="notice">Backups contain your own profile, records and plans.</p>${action('export', 'Export JSON backup', '', 'soft')} <label class="soft" style="display:inline-block;padding:8px;border-radius:8px;cursor:pointer">Import backup<input id="import" type="file" accept="application/json,.json" class="hidden"></label><div class="section">${action('clearDemo', 'Start with an empty journal', '', 'danger')}</div></div>${accountPanel()}<p class="notice center">Little by Little · v${RELEASE}</p>`; }
function render() { $('app').innerHTML = ({ today: todayView, edit: editView, journal: journalView, journey: journeyView, settings: settingsView }[page])();
    if(page==='edit' && quickSection) {
        for(const el of document.querySelectorAll('#app > .panel > .section')) el.hidden = !el.querySelector('.label.'+quickSection);
        const header=$('app').querySelector('header');
        header.insertAdjacentHTML('afterend',action('fullEdit','Show all sections','','edit'));
        $('app').querySelector('.panel').classList.add('quick-editor');
    }
    footer(); }
function navigate(next) { planDraft = null; page = next; render(); window.scrollTo(0, 0); }
let returnPage = 'today';
function updateToggle(key, value) { const r = editRecord(); if (key === 'sports' && !r.sports.includes(value) && r.linked?.some(x=>x.sport===value)) { alert('This exercise was recorded from a completed plan. Use its linked entry below to undo it.'); return; } r[key] = r[key].includes(value) ? r[key].filter(x => x !== value) : [...r[key], value]; save(); render(); }
// 7. Events: one delegated click handler, immediate persistence for edits.
document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-action]');
    if (!b)
        return;
    const { action: a, value: v, key: k, date: d, index: i } = b.dataset;
    if (planDraft && ['openPlans','planNew','sectionPlan','planPerson','planEdit','journalDay','journalMonth','journalToday','edit','quick'].includes(a) && (planDraft.text.trim() || planDraft.sport || planDraft.sports?.length) && !confirm('Replace your unsaved plan?')) return;
    if (['journalDay','journalMonth','journalToday','edit','quick'].includes(a)) planDraft=null;
    switch (a) {
        case 'openPlans':
        case 'planNew':
            planPerson = db.active; newPlan(d || today()); render(); break;
        case 'sectionPlan':
            newPlan(today(),k); planDraft.location = v || (k==='health'?'movement':k); render(); break;
        case 'planPerson':
            planPerson = v; planDraft = null; render(); break;
        case 'planFold':
            planExpanded.has(k)?planExpanded.delete(k):planExpanded.add(k); render(); break;
        case 'planEdit': {
            const plan = plansFor(db.active).find(p=>p.id===v);
            if (plan && !plan.done) { planDraft = {...plan}; render(); $('plan-text')?.focus(); } break;
        }
        case 'planSport': {
            if (planDraft.id) planDraft.sport = planDraft.sport===v?'':v;
            else { const selected=planDraft.sports||[]; if (!selected.includes(v) && selected.length===1 && planDraft.text.trim()) { alert('Clear the description before selecting multiple sports.'); break; } planDraft.sports=selected.includes(v)?selected.filter(x=>x!==v):[...selected,v]; }
            render(); break;
        }
        case 'planDate':
            planDraft.due = v || null; render(); break;
        case 'planSave':
            savePlan(b.closest('#plan-form')); break;
        case 'planCancel':
            planDraft = null; render(); break;
        case 'editLinked':
            openNotes.has('link:'+v)?openNotes.delete('link:'+v):openNotes.add('link:'+v); render(); break;
        case 'planToggle': {
            const plan = plansFor(db.active).find(p=>p.id===v);
            if (plan) {
                completePlan(db.active, plan);
                save();
                render();
                const feedback = $('task-feedback');
                feedback.textContent = plan.done ? 'Added to your journal.' : 'Completion undone.';
                setTimeout(() => { feedback.textContent = ''; }, 4000);
            }
            break;
        }
        case 'planDelete':
            if (confirm('Delete this plan?')) {
                db.plans[db.active] = plansFor(db.active).filter(p => p.id !== v);
                planDraft = null; save(); render();
            } break;
        case 'page':
            if (planDraft && (planDraft.text.trim() || planDraft.sport || planDraft.sports?.length) && !confirm('Leave without saving this plan?')) break;
            choosingPeriod = false;
            navigate(v);
            break;
        case 'settings':
            if (planDraft && (planDraft.text.trim() || planDraft.sport || planDraft.sports?.length) && !confirm('Leave without saving this plan?')) break;
            returnPage = page;
            navigate('settings');
            break;
        case 'done':
            if (planDraft && (planDraft.text.trim() || planDraft.sport || planDraft.sports?.length) && !confirm('Leave without saving this plan?')) break;
            if (page === 'edit' && db.entries[db.active][editDate] && !hasContent(db.entries[db.active][editDate])) {
                delete db.entries[db.active][editDate];
                save();
            }
            navigate(returnPage);
            syncOnDone();
            break;
        case 'fullEdit': quickSection=''; render(); break;
        case 'quick':
        case 'edit':
            returnPage = page;
            quickSection = a==='quick'?k:'';
            editDate = a==='quick'?today():d;
            openNotes = new Set(quickSection==='study'?['study']:quickSection==='bits'?['daily']:[]);
            moodSlot = -1;
            addingSport = false;
            extended = false;
            navigate('edit');
            break;
        case 'toggle':
            updateToggle(k, v);
            break;
        case 'note':
            openNotes.has(k) ? openNotes.delete(k) : openNotes.add(k);
            render();
            break;
        case 'moodSlot':
            moodSlot = moodSlot === Number(i) ? -1 : Number(i);
            render();
            break;
        case 'mood':
            editRecord().moods[moodSlot] = v;
            moodSlot = -1;
            save();
            render();
            break;
        case 'extend':
            extended = !extended;
            render();
            break;
        case 'clearHours':
            editRecord().hours = null;
            save();
            render();
            break;
        case 'addSport':
            addingSport = !addingSport;
            render();
            break;
        case 'saveSport': {
            const name = $('sport-name').value.trim();
            if (!name)
                return;
            const existing = Object.keys(sportsFor(profile())).find(s => s.toLowerCase() === name.toLowerCase());
            if (!existing)
                profile().sports[name] = '🌿';
            const r = editRecord();
            if (!r.sports.includes(existing || name))
                r.sports.push(existing || name);
            addingSport = false;
            save();
            render();
            break;
        }
        case 'journalMonth':
            journalDate = nextMonth(journalDate || today(), Number(v));
            render();
            break;
        case 'journalDay':
            journalDate = d;
            render();
            break;
        case 'journalToday':
            journalDate = today();
            render();
            break;
        case 'journeyPerson':
            choosingPeriod = false;
            journeyPerson = v;
            anchor = '';
            expandedMetric = '';
            render();
            break;
        case 'period':
            choosingPeriod = false;
            if (period !== v) {
                period = v;
                anchor = '';
                expandedMetric = '';
                render();
            }
            break;
        case 'choosePeriod':
            choosingPeriod = true;
            render();
            $('period-picker').focus();
            break;
        case 'applyPeriod':
            applyPeriod();
            break;
        case 'periodMove':
            choosingPeriod = false;
            periodMove(Number(v));
            render();
            break;
        case 'currentPeriod':
            choosingPeriod = false;
            anchor = '';
            render();
            break;
        case 'metric':
            expandedMetric = expandedMetric === k ? '' : k;
            render();
            break;
        case 'addCategory': {
            const name = $('cat-name').value.trim(), icon = $('cat-icon').value.trim() || '🌱';
            if (!name)
                return;
            profile().categories.push({ id: Date.now().toString(36), name, icon });
            save();
            render();
            break;
        }
        case 'removeCategory':
            if (confirm('Remove this category from the interface? Its past data remains in the backup.')) {
                profile().categories = profile().categories.filter(c => c.id !== v);
                save();
                render();
            }
            break;
        case 'clearDemo':
            if (confirm('Clear all entries and plans in your account? Export a backup first if needed.')) {
                db.entries.a = {};
                db.plans.a = [];
                db.sample = false;
                save();
                render();
            }
            break;
        case 'export': {
            const url = URL.createObjectURL(new Blob([JSON.stringify(ownJournal(), null, 2)], { type: 'application/json' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = 'little-by-little-backup.json';
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            break;
        }
    }
});
function saveNote(t) {
    if (page === 'edit' && t.dataset.link) { const item = editRecord().linked?.find(x=>x.id===t.dataset.link); if (item && item.text !== t.value) { item.text=t.value; save(); } }
    if (page === 'edit' && t.matches('[data-note]') && (rawRecord(db.active,editDate).notes[t.dataset.note] ?? '') !== t.value) {
        editRecord().notes[t.dataset.note] = t.value;
        save();
    }
}
document.addEventListener('input', ev => { const t = ev.target; saveNote(t); if (planDraft && t.id === 'plan-text') { planDraft.text = t.value; const error = $('plan-error'); if (error) error.hidden = true; t.removeAttribute('aria-invalid'); } if (planDraft && t.id === 'plan-due') planDraft.due = t.value || null; if (t.id === 'zone-search') $('profile-zone').innerHTML = zoneOptions(profile().zone, t.value); if (t.id === 'period-picker') t.setCustomValidity(''); if (t.id === 'hours') {
    editRecord().hours = Number(t.value);
    $('hour-value').textContent = duration(Number(t.value));
    save();
} });
document.addEventListener('change', async (ev) => { const t = ev.target; saveNote(t); if (planDraft && t.id === 'plan-kind') { planDraft.kind=t.value; planDraft.sport=''; planDraft.sports=[]; render(); return; } if (t.dataset.profile) {
    const k = t.dataset.profile, v = t.value.trim();
    if (k === 'zone') {
        try {
            clock(v);
        }
        catch (e) {
            alert('Please select a supported time zone.');
            t.value = profile().zone;
            return;
        }
    }
    if (k === 'study' && !STUDY_TYPES.includes(v)) return;
    profile()[k] = k === 'max' ? Number(v) : v || profile()[k];
    if (k === 'zone') {
        if (v === 'auto') { profile().resolvedZone = deviceZone(); profile().zoneUpdatedAt = new Date().toISOString(); }
        anchor = '';
        journalDate = '';
        $('zone-search').value = '';
        t.innerHTML = zoneOptions(v);
    }
    save();
} if (t.id === 'import' && t.files[0]) {
    try {
        const obj = JSON.parse(await t.files[0].text());
        let journal = obj;
        if (obj.profiles && obj.entries) {
            const slot = obj.mode === 'pair' ? prompt('Import which local profile? Enter a or b.', obj.active) : obj.active;
            if (slot === null) return;
            if (!['a','b'].includes(slot)) throw Error();
            journal = {profile: obj.profiles[slot], entries: obj.entries[slot], plans: obj.plans?.[slot] || []};
        }
        if (dirty || writing) { alert('Wait for pending changes before importing.'); return; }
        if (!confirm('Replace your account journal with this backup?')) return;
        const version = generation;
        const result = await request('journal','PUT',{revision:accountState.own.revision,journal});
        if (generation !== version) { conflict = true; status('Import completed during editing. Export pending edits and reload.'); return; }
        accountState.own.revision = result.revision;
        accountState.own.journal = journal;
        setPerson('a',{journal});
        normalizeProfiles(db);
        syncDeviceZone();
        render();
    }
    catch (e) {
        alert('Could not import this backup.');
    }
} });
// Save directly from the button; also support native form submission.
function savePlan(form) {
    if (!form || !planDraft) return;
    const field = id => form.querySelector('#' + id);
    const kind = field('plan-kind').value;
    const selected = kind === 'health' ? (planDraft.id ? (planDraft.sport?[planDraft.sport]:[]) : planDraft.sports||[]) : [];
    const text = field('plan-text').value.trim();
    const items = selected.length ? selected.map(sport=>({sport,text:selected.length===1&&text?text:sport})) : (planDraft.id ? (text?[{text,sport:''}]:[]) : pointList(text).map(text=>({text,sport:''})));
    if (!items.length) {
        const error = field('plan-error');
        error.textContent = 'Enter at least one point, or select an exercise.';
        error.hidden = false;
        field('plan-text').setAttribute('aria-invalid', 'true');
        field('plan-text').focus();
        return;
    }
    const dueField = field('plan-due');
    if (!dueField.checkValidity()) { dueField.reportValidity(); return; }
    const list = plansFor(db.active), due = dueField.value || null;
    for (const item of items) {
        const plan = { id: planDraft.id || (globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2)), kind, ...item, due, done:false };
        const i = list.findIndex(p=>p.id===plan.id);
        if(i<0) list.push(plan); else list[i]=plan;
    }
    if (due !== today()) planExpanded.add(due && due < today() ? 'earlier' : 'upcoming');
    planDraft = null; save(); render();
}
document.addEventListener('submit', ev => {
    if (ev.target.id !== 'plan-form') return;
    ev.preventDefault();
    savePlan(ev.target);
});
// Refresh both clocks immediately on foreground; retain the date of an open editor.
let lastDates = ids().map(id=>localDate(effectiveZone(id))).join();
function updateClocks() {
    syncDeviceZone();
    document.querySelectorAll('[data-clock]').forEach(el => el.textContent = clock(effectiveZone(el.dataset.clock)));
    document.querySelectorAll('[data-zone-caption]').forEach(el => el.textContent = zoneCaption(el.dataset.zoneCaption));
    const notice = $('edit-date-notice');
    if (notice) { notice.hidden = editDate === today(); notice.textContent = `Editing ${fmt(editDate)}. Your current date is ${fmt(today())}.`; }
    const dates=ids().map(id=>localDate(effectiveZone(id))).join();
    if (dates!==lastDates && !choosingPeriod && !planDraft && ['today','journal','journey'].includes(page)) {lastDates=dates;render();}
}
setInterval(updateClocks,15000);
render();
restorePendingStatus();
syncDeviceZone();
document.addEventListener('keydown', ev => {
    if (ev.target.id !== 'period-picker') return;
    if (ev.key === 'Enter') { ev.preventDefault(); applyPeriod(); }
    if (ev.key === 'Escape') { choosingPeriod = false; render(); }
});
function foreground() { updateClocks(); refresh(); if (dirty && !conflict) flush(); }
window.addEventListener('focus',foreground);
window.addEventListener('online',foreground);
document.addEventListener('visibilitychange',()=>{if(!document.hidden) foreground(); else if(dirty&&!conflict) flush();});
