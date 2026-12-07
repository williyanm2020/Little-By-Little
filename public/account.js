const RELEASE = "0.10.1";
let accountState;
async function request(endpoint, method = 'GET', values = {}) {
    const options = { method };
    if (method !== 'GET') {
        options.headers = { 'Content-Type': 'application/json', 'X-Journal-Request': '1' };
        options.body = JSON.stringify({ ...values, account: accountState?.own.id });
    }
    const response = await fetch('/api/' + endpoint, options);
    if (!response.ok) {
        const message = (await response.json().catch(() => ({}))).error || 'Request failed.';
        throw Object.assign(new Error(message), { status: response.status });
    }
    return response.json();
}
async function boot() {
    try {
        accountState = await request('state');
        recoverPending();
        const script = document.createElement('script');
        script.src = '/app.js?v=' + RELEASE;
        script.onerror = () => { document.getElementById('app').textContent = 'Could not load application code. Reload to retry.'; };
        document.body.append(script);
    } catch (error) {
        const root = document.getElementById('app');
        if (error.status !== 401) { root.textContent = 'Connect to the internet and reload to open your journal. Unsynchronized edits saved on this device will be restored after sign-in.'; return; }
        root.innerHTML = `<header><h1>little by little</h1></header><form class="panel" id="auth">
            <h2>Your journal</h2><div class="setting"><label for="username">Username</label>
            <input id="username" autocomplete="username" pattern="[a-zA-Z0-9_\\-]{3,40}" required title="3–40 letters, numbers, underscores or hyphens"></div>
            <div class="setting"><label for="password">Password (10 or more characters)</label>
            <input id="password" type="password" autocomplete="current-password" minlength="10" maxlength="256" required></div>
            <button type="submit" value="login" class="primary">Sign in</button>
            <button type="submit" value="register" class="soft">Create account</button>
            <p class="status" role="status"></p></form>`;
        root.querySelector('form').onsubmit = async event => {
            event.preventDefault();
            const form = event.target;
            if (form.dataset.busy) return;
            form.dataset.busy = '1';
            try {
                await request(event.submitter?.value || 'login','POST',{
                    name: form.querySelector('#username').value, password: form.querySelector('#password').value
                });
                location.reload();
            } catch (e) { form.querySelector('[role=status]').textContent = e.message; }
            finally { delete form.dataset.busy; }
        };
    }
}
let dirty = false, writing = false, conflict = false, timer, generation = 0;
let refreshOnSaveCompletion = false;
let cloudMessage = 'Saved to your account', storageFailed = false;
const pendingKey = () => 'lbl-pending-v1:' + accountState.own.id + ':' + accountState.own.name;
const canonical = v => Array.isArray(v) ? '[' + v.map(canonical).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',') + '}' : JSON.stringify(v);
let recovered = null;
function recoverPending() {
    try {
        const raw = localStorage.getItem(pendingKey());
        if (!raw) return;
        const draft = JSON.parse(raw);
        if (!draft || !Number.isSafeInteger(draft.revision) || !draft.journal?.profile || !draft.journal?.entries || !Array.isArray(draft.journal?.plans)) throw Error('Invalid recovery data');
        if (canonical(draft.journal) === canonical(accountState.own.journal)) { localStorage.removeItem(pendingKey()); return; }
        recovered = draft;
        conflict = draft.revision !== accountState.own.revision;
        dirty = true;
        accountState.own.journal = draft.journal;
    } catch (e) { storageFailed = true; }
}
function persistPending() {
    try { localStorage.setItem(pendingKey(), JSON.stringify({revision: conflict && recovered ? recovered.revision : accountState.own.revision, journal:ownJournal()})); storageFailed=false; }
    catch { storageFailed=true; }
}
function clearPending() { try { localStorage.removeItem(pendingKey()); storageFailed=false; } catch { storageFailed=true; } }
function restorePendingStatus() {
    if (dirty) { status(conflict ? 'Recovered edits conflict with cloud. Export from Settings before discarding.' : 'Recovered edits on this device. Syncing…'); if (!conflict) flush(); }
    else if (storageFailed) status('Local recovery unavailable. Keep the app open until synced.');
}

function status(message) {
    cloudMessage = message;
    document.getElementById('sync').textContent = message + (storageFailed ? ' Local recovery unavailable; export a backup.' : '');
}
function save() {
    dirty = true;
    generation++;
    persistPending();
    if (conflict) { status('Conflict: edits kept on this device. Export from Settings.'); return; }
    status('Saving…');
    clearTimeout(timer);
    timer = setTimeout(flush, 250);
}
async function flush() {
    if (writing || !dirty || conflict) return;
    writing = true;
    const version = generation;
    const sent = JSON.parse(JSON.stringify(ownJournal()));
    const baseRevision = accountState.own.revision;
    try {
        const result = await request('journal','PUT',{revision: baseRevision, journal: sent});
        accountState.own.revision = result.revision;
        dirty = generation !== version;
        if (!dirty) { clearPending(); status('Saved to your account'); } else persistPending();
    } catch (error) {
        conflict = [400,409,413].includes(error.status);
        // A response may be lost after the server has committed the write.
        if (error.status === 409) {
            try {
                const next = await request('state');
                if (next.own.id === accountState.own.id && canonical(next.own.journal) === canonical(sent)) {
                    accountState.own.revision = next.own.revision; conflict=false; dirty=generation!==version;
                    if(dirty) persistPending(); else clearPending();
                }
            } catch {}
        }
        if (conflict) { recovered = {revision:baseRevision}; persistPending(); if(page==='settings' && !document.activeElement?.matches('input,select,textarea')) render(); }
        status(!dirty ? 'Saved to your account' : error.message + (conflict ? ' Export from Settings before discarding.' : ' Edits pending. Retrying…'));
    } finally {
        writing = false;
        if (dirty && !conflict) timer = setTimeout(flush, 2500);
    }
    if (refreshOnSaveCompletion && (!dirty || conflict)) {
        refreshOnSaveCompletion = false;
        if (!conflict) refresh(true);
    }
}
function syncOnDone() {
    if (dirty && !conflict) {
        refreshOnSaveCompletion = true;
        clearTimeout(timer);
        flush();
    } else {
        refresh(true);
    }
}
window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
let pendingRead;
function refresh(afterMutation = false) {
    if (pendingRead && afterMutation) return pendingRead.then(() => refresh());
    if (!pendingRead) pendingRead = readChanges().finally(() => { pendingRead = null; });
    return pendingRead;
}
async function readChanges() {
    const version = generation;
    try {
        const { own, partner } = accountState;
        const known = new URLSearchParams({own: own.id + ':' + own.revision});
        if (partner) known.set('partner', partner.id + ':' + partner.revision);
        const next = await request('state?' + known);
        if (next.own.id !== accountState.own.id) {
            if (!dirty) location.reload();
            else { conflict = true; status('Account changed. Export your edits before reloading.'); }
            return;
        }
        const peerChanged = next.partner?.id !== accountState.partner?.id || next.partner?.revision !== accountState.partner?.revision;
        const ownChanged = !dirty && !writing && !choosingPeriod && !planDraft && page !== 'edit' && !(page === 'settings' && document.activeElement?.matches('input,select,textarea')) && version === generation && next.own.revision > accountState.own.revision;
        if (peerChanged) { accountState.partner = next.partner; setPerson('b',next.partner); db.mode = next.partner ? 'pair' : 'solo'; }
        if (ownChanged) { accountState.own = next.own; setPerson('a',next.own); normalizeProfiles(db); syncDeviceZone(); }
        if (!next.partner) journeyPerson = planPerson = 'a';
        if ((peerChanged || ownChanged) && !choosingPeriod && !planDraft && (page !== 'edit' && (page !== 'settings' || !document.activeElement?.matches('input,select')))) render();
        if (!dirty) status('Saved to your account');
    } catch (e) {
        if (e.status === 401 && !dirty) location.reload();
        else if (!dirty) status('Cloud refresh unavailable. Refresh from Settings to retry.');
    }
}
function accountPanel() {
    const partner = accountState.partner;
    return `<div class="panel"><h2>Account & sync</h2><p>${esc(accountState.own.name)}</p>
      <p class="notice">Your own journal across devices. Unsynced edits stay in this browser until saved; use a trusted device.</p>
      <button class="soft" data-account="refresh">Refresh journal</button>
      ${conflict ? '<button class="soft" data-account="discard">Discard local edits and reload cloud</button>' : ''}
      <button class="edit" data-account="logout">Sign out</button></div>
      <div class="panel"><details ${partner ? 'open' : ''}><summary>Shared journal · ${partner ? esc(partner.name) : 'Just me'}</summary>
      <p class="notice">Optional: share your full journal and plans with another account. Each person edits their own.</p>
      ${partner ? '<p>Partner time zone: '+esc(zoneCaption('b'))+'</p><button class="soft" data-account="unpair">Unlink partner</button>' :
      '<button class="soft" data-account="invite">Create invitation</button><p id="invite-code"></p><label for="partner-code">Invitation code</label><input id="partner-code" autocomplete="off"><button class="soft" data-account="pair">Accept invitation</button>'}</details></div>`;
}
document.addEventListener('click',async event => {
    const button = event.target.closest('[data-account]');
    if (!button) return;
    const command = button.dataset.account;
    if (command === 'refresh') { await refresh(); if (dirty && !conflict) await flush(); return; }
    if (command === 'discard') { if (!conflict || !confirm('Discard unsynchronized local edits? Export a backup first.')) return; clearPending(); if(storageFailed){alert('Could not clear recovery data.');return;} dirty=false; location.reload(); return; }
    if (command === 'unpair' && !confirm('Stop sharing both journals?')) return;
    if (command === 'pair' && !confirm('Share all past and future records and plans with this partner?')) return;
    if (command === 'logout' && dirty) { alert('Changes pending. Wait for save or export before reloading.'); return; }
    button.disabled = true;
    try {
        const result = await request(command,'POST',{code:document.getElementById('partner-code')?.value.trim()});
        if (command === 'logout') { clearPending(); location.reload(); }
        else if (command === 'invite') document.getElementById('invite-code').textContent = 'Share privately · valid for 24 hours: ' + result.code;
        else await refresh(true);
    } catch (e) { alert(e.message); }
    finally { button.disabled = false; }
});
boot();
if (window.isSecureContext && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js', {updateViaCache:'none'}).catch(error => console.warn('Home screen offline support unavailable.', error));
}
