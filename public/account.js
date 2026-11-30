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
        const script = document.createElement('script');
        script.src = '/app.js';
        document.body.append(script);
    } catch (error) {
        const root = document.getElementById('app');
        if (error.status !== 401) { root.textContent = 'Could not load journal. Reload to retry.'; return; }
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
let cloudMessage = 'Saved to your account';
function status(message) {
    cloudMessage = message;
    document.getElementById('sync').textContent = message;
}
function save() {
    dirty = true;
    generation++;
    if (conflict) return;
    status('Saving…');
    clearTimeout(timer);
    timer = setTimeout(flush, 250);
}
async function flush() {
    if (writing || !dirty || conflict) return;
    writing = true;
    const version = generation;
    try {
        const result = await request('journal','PUT',{revision: accountState.own.revision, journal: ownJournal()});
        accountState.own.revision = result.revision;
        dirty = generation !== version;
        if (!dirty) status('Saved to your account');
    } catch (error) {
        conflict = [400,409,413].includes(error.status);
        status(error.message + (conflict ? ' Export from Settings before reloading.' : ' Edits pending. Retrying…'));
    } finally {
        writing = false;
        if (dirty && !conflict) timer = setTimeout(flush, 2500);
    }
}
window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
let reading = false;
async function refresh() {
    if (reading || !accountState) return;
    reading = true;
    const version = generation;
    try {
        const next = await request('state');
        if (next.own.id !== accountState.own.id) {
            if (!dirty) location.reload();
            else { conflict = true; status('Account changed. Export your edits before reloading.'); }
            return;
        }
        const peerChanged = next.partner?.id !== accountState.partner?.id || next.partner?.revision !== accountState.partner?.revision;
        const ownChanged = !dirty && !writing && version === generation && next.own.revision > accountState.own.revision;
        if (peerChanged) { accountState.partner = next.partner; setPerson('b',next.partner); db.mode = next.partner ? 'pair' : 'solo'; }
        if (ownChanged) { accountState.own = next.own; setPerson('a',next.own); }
        if (!next.partner) journeyPerson = planPerson = 'a';
        if ((peerChanged || ownChanged) && !planDraft && (page !== 'edit' && (page !== 'settings' || !document.activeElement?.matches('input,select')))) render();
        if (!dirty) status('Saved to your account');
    } catch (e) {
        if (e.status === 401 && !dirty) location.reload();
        else if (!dirty) status('Cloud refresh unavailable. Refresh from Settings to retry.');
    } finally { reading = false; }
}
function accountPanel() {
    const partner = accountState.partner;
    return `<div class="panel"><h2>Account · ${esc(accountState.own.name)}</h2>
      <p>${partner ? 'Sharing with ' + esc(partner.name) : 'Invite a partner to share your full journal and plans. Each person edits their own.'}</p>
      ${partner ? '<button class="soft" data-account="unpair">Unlink partner</button>' :
      '<button class="soft" data-account="invite">Create invitation</button><p id="invite-code"></p><label for="partner-code">Invitation code</label><input id="partner-code" autocomplete="off"><button class="soft" data-account="pair">Accept invitation</button>'}
      <button class="soft" data-account="refresh">Refresh journal</button>
      <button class="edit" data-account="logout">Sign out</button></div>`;
}
document.addEventListener('click',async event => {
    const button = event.target.closest('[data-account]');
    if (!button) return;
    const command = button.dataset.account;
    if (command === 'refresh') { await refresh(); return; }
    if (command === 'unpair' && !confirm('Stop sharing both journals?')) return;
    if (command === 'pair' && !confirm('Share all past and future records and plans with this partner?')) return;
    if (command === 'logout' && dirty) { alert('Changes pending. Wait for save or export before reloading.'); return; }
    button.disabled = true;
    try {
        const result = await request(command,'POST',{code:document.getElementById('partner-code')?.value.trim()});
        if (command === 'logout') location.reload();
        else if (command === 'invite') document.getElementById('invite-code').textContent = 'Share privately · valid for 24 hours: ' + result.code;
        else await refresh();
    } catch (e) { alert(e.message); }
    finally { button.disabled = false; }
});
boot();
if (window.isSecureContext && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(error => console.warn('Home screen offline support unavailable.', error));
}
