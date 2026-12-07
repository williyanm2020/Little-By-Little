import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { validJournal } from './journal.js';
import { stateSelect, journalState } from './state.js';

const derive = promisify(scrypt);
const hash = value => createHash('sha256').update(value).digest('hex');
const directory = process.env.DATA_DIR || 'data';
await mkdir(directory, { recursive: true });
const db = new DatabaseSync(path.join(directory, 'journal.sqlite'));
db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, digest TEXT NOT NULL,
 journal TEXT, revision INTEGER NOT NULL DEFAULT 0, partner INTEGER UNIQUE REFERENCES users(id),
 invite TEXT UNIQUE, expires INTEGER
);
CREATE TABLE IF NOT EXISTS sessions (
 token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
); `);
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
function cookie(token, age) {
    return 'lbl_session=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + age +
        (process.env.NODE_ENV === 'production' ? '; Secure' : '');
}
async function body(req) {
    if (req.headers['content-type']?.split(';')[0] !== 'application/json' || req.headers['x-journal-request'] !== '1')
        fail(403, 'Use the journal application.');
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
        size += chunk.length;
        if (size > 8 * 1024 * 1024) fail(413, 'Journal exceeds the 8 MB limit.');
        chunks.push(chunk);
    }
    try { const value = JSON.parse(Buffer.concat(chunks)); if (value && typeof value === 'object') return value; }
    catch {}
    fail(400, 'Invalid JSON.');
}
const attempts = new Map();
function limit(key) {
    const now = Date.now();
    const recent = (attempts.get(key) || []).filter(time => time > now - 600000);
    if (recent.length >= 20) fail(429, 'Too many attempts. Try again in ten minutes.');
    recent.push(now);
    attempts.set(key, recent);
}
setInterval(() => {
    for (const [key, times] of attempts) if (times.at(-1) < Date.now() - 600000) attempts.delete(key);
    db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
}, 600000).unref();
const readState = db.prepare(stateSelect + '$4');
async function api(req, res, url) {
    const method = req.method;
    const input = method === 'GET' ? {} : await body(req);
    if (method === 'POST' && ['/api/register', '/api/login'].includes(url)) {
        const name = String(input.name || '').trim().toLowerCase();
        const password = input.password;
        if (!/^[a-z0-9_-]{3,40}$/.test(name) || typeof password !== 'string' || password.length < 10 || password.length > 256)
            fail(400, 'Use a 3–40 character username and a 10–256 character password.');
        limit('user:' + name);
        let user = db.prepare('SELECT * FROM users WHERE name=?').get(name);
        const registering = url === '/api/register';
        const salt = registering || !user ? randomBytes(16).toString('hex') : user.salt;
        const digest = await derive(password, salt, 64);
        if (registering) {
            const created = db.prepare('INSERT OR IGNORE INTO users(name,salt,digest) VALUES(?,?,?)').run(name,salt,digest.toString('hex'));
            if (!created.changes) fail(409, 'Username unavailable.');
            user = { id: created.lastInsertRowid };
        } else if (!user || !timingSafeEqual(digest, Buffer.from(user.digest, 'hex'))) fail(401, 'Incorrect username or password.');
        const token = randomBytes(32).toString('hex');
        db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(token),user.id,Date.now()+30*86400000);
        res.setHeader('Set-Cookie', cookie(token, 30*86400));
        return {};
    }
    const token = /(?:^|;\s*)lbl_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
    if (url === '/api/state' && method === 'GET') {
        const params = new URL(req.url, 'http://localhost').searchParams;
        const ownVersion = params.get('own');
        const peerVersion = params.get('partner');
        const row = token && readState.get({ $1: ownVersion, $2: peerVersion, $3: hash(token), $4: Date.now() });
        if (!row) fail(401, 'Sign in to continue.');
        return journalState(row, ownVersion, peerVersion);
    }
    const user = token && db.prepare('SELECT users.* FROM sessions JOIN users ON user_id=id WHERE token=? AND sessions.expires>?').get(hash(token),Date.now());
    if (!user) fail(401, 'Sign in to continue.');
    if (method !== 'GET' && input.account !== user.id) fail(409, 'Account changed. Reload the page.');
    if (url === '/api/journal' && method === 'PUT') {
        if (!validJournal(input.journal)) fail(400, 'Invalid journal data.');
        if (!db.prepare('UPDATE users SET journal=?, revision=revision+1 WHERE id=? AND revision=?').run(JSON.stringify(input.journal),user.id,input.revision).changes)
            fail(409, 'Journal changed on another device. Export your edits, then reload.');
        return { revision: user.revision + 1 };
    }
    if (method !== 'POST') fail(404, 'Unknown route.');
    if (url === '/api/logout') {
        db.prepare('DELETE FROM sessions WHERE token=?').run(hash(token));
        res.setHeader('Set-Cookie', cookie('',0));
    } else if (url === '/api/invite') {
        if (user.partner) fail(409, 'Unlink before creating an invitation.');
        const code = randomBytes(16).toString('hex');
        db.prepare('UPDATE users SET invite=?,expires=? WHERE id=?').run(hash(code),Date.now()+86400000,user.id);
        return { code };
    } else if (url === '/api/pair') {
        const other = db.prepare('SELECT id FROM users WHERE invite=? AND expires>? AND partner IS NULL').get(hash(String(input.code)),Date.now());
        if (!other || user.partner || other.id === user.id) fail(409, 'Invitation unavailable.');
        db.prepare('UPDATE users SET partner=CASE WHEN id=? THEN ? ELSE ? END, invite=NULL, expires=NULL WHERE id IN (?,?)')
          .run(user.id, other.id, user.id, user.id, other.id);
    } else if (url === '/api/unpair') {
        db.prepare('UPDATE users SET partner=NULL,invite=NULL,expires=NULL WHERE id=? OR partner=?').run(user.id,user.id);
    } else fail(404, 'Unknown route.');
    return {};
}

const assets = new Map([
    ['/', ['index.html', 'text/html; charset=utf-8']],
    ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
    ['/account.js', ['account.js', 'text/javascript; charset=utf-8']],
    ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
    ['/manifest.webmanifest', ['manifest.webmanifest', 'application/manifest+json']],
    ['/sw.js', ['sw.js', 'text/javascript; charset=utf-8']],
    ...['apple-touch.png', 'journal-192.png', 'journal-512.png'].map(name => ['/icons/' + name, ['icons/' + name, 'image/png']])
]);
const server = http.createServer(async (req,res) => {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    try {
        const url = req.url.split('?')[0];
        if (url === '/health') return res.end('ok');
        if (url.startsWith('/api/')) {
            res.setHeader('Content-Type','application/json');
            return res.end(JSON.stringify(await api(req,res,url)));
        }
        if (!assets.has(url) || req.method !== 'GET') fail(404,'Page not found.');
        const [file,type] = assets.get(url);
        res.setHeader('Content-Type',type);
        res.end(await readFile(new URL('../public/'+file,import.meta.url)));
    } catch (error) {
        res.statusCode = error.status || 500;
        res.setHeader('Content-Type','application/json');
        res.end(JSON.stringify({ error: error.status ? error.message : 'Server error.' }));
    }
});
server.listen(Number(process.env.PORT ?? 3000),process.env.HOST || '0.0.0.0', () => console.log('Journal listening on port '+server.address().port));
