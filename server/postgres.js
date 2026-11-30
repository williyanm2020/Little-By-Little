import { randomBytes, scrypt, createHash, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { validJournal } from './journal.js';

const derive = promisify(scrypt);
const hash = value => createHash('sha256').update(value).digest('hex');
const token = bytes => randomBytes(bytes).toString('hex');
const fail = (status, message) => { throw Object.assign(new Error(message), {status}); };
const publicUser = row => ({id:row.id, name:row.name, revision:row.revision, journal:row.journal});

async function transaction(pool, fn) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const result = await fn(client);
        await client.query('COMMIT');
        return result;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

async function authenticate(pool, input, register) {
    const name = String(input.name || '').trim().toLowerCase();
    if (!/^[a-z0-9_-]{3,40}$/.test(name) || typeof input.password !== 'string' || input.password.length < 10 || input.password.length > 256)
        fail(400,'Use a 3–40 character username and a 10–256 character password.');
    await pool.query("DELETE FROM login_limits WHERE started < now() - interval '10 minutes'");
    const limit = await pool.query(`INSERT INTO login_limits VALUES ($1, now(), 1)
        ON CONFLICT (name) DO UPDATE SET attempts = login_limits.attempts + 1 RETURNING attempts`, [name]);
    if (limit.rows[0].attempts > 20) fail(429,'Too many attempts. Try again in ten minutes.');
    const user = (await pool.query('SELECT id,salt,digest FROM users WHERE name=$1',[name])).rows[0];
    const salt = register || !user ? token(16) : user.salt;
    const digest = await derive(input.password,salt,64);
    if (!register && (!user || !timingSafeEqual(digest,Buffer.from(user.digest,'hex')))) fail(401,'Incorrect username or password.');
    return transaction(pool, async client => {
        let id = user?.id;
        if (register) {
            const result = await client.query('INSERT INTO users(name,salt,digest) VALUES($1,$2,$3) ON CONFLICT(name) DO NOTHING RETURNING id',[name,salt,digest.toString('hex')]);
            if (!result.rows.length) fail(409,'Username unavailable.');
            id = result.rows[0].id;
        }
        const session = token(32);
        await client.query('DELETE FROM sessions WHERE expires <= now()');
        await client.query("INSERT INTO sessions VALUES($1,$2,now()+interval '30 days')",[hash(session),id]);
        return session;
    });
}

async function sharing(pool, route, id, input) {
    return transaction(pool, async client => {
        // Serialize relationship changes, including two people accepting the same invitation.
        await client.query('SELECT pg_advisory_xact_lock(140714)');
        if (route === 'unpair') {
            await client.query('UPDATE users SET partner=NULL,invite=NULL,invite_expires=NULL WHERE id=$1 OR partner=$1',[id]);
            return {};
        }
        if (route === 'invite') {
            const code = token(16);
            const result = await client.query("UPDATE users SET invite=$1,invite_expires=now()+interval '24 hours' WHERE id=$2 AND partner IS NULL RETURNING id",[hash(code),id]);
            if (!result.rows.length) fail(409,'Unlink before creating an invitation.');
            return {code};
        }
        const other = (await client.query('SELECT id FROM users WHERE invite=$1 AND invite_expires>now() AND partner IS NULL AND id<>$2',[hash(String(input.code)),id])).rows[0];
        if (!other) fail(409,'Invitation unavailable.');
        const updated = await client.query(`UPDATE users SET partner=CASE WHEN id=$1 THEN $2::integer ELSE $1::integer END,
            invite=NULL,invite_expires=NULL WHERE id IN ($1,$2) AND partner IS NULL RETURNING id`,[id,other.id]);
        if (updated.rows.length !== 2) fail(409,'Invitation unavailable.');
        return {};
    });
}

async function inputFor(req) {
    if (req.headers.get('content-type')?.split(';')[0] !== 'application/json' || req.headers.get('x-journal-request') !== '1')
        fail(403,'Use the journal application.');
    const raw = await req.text();
    // Reserve space in the function response for both partners' journals.
    if (Buffer.byteLength(raw) > 2 * 1024 * 1024) fail(413,'Account journal exceeds the 2 MB limit.');
    let input;
    try { input = JSON.parse(raw); } catch {}
    if (!input || typeof input !== 'object' || Array.isArray(input)) fail(400,'Invalid JSON.');
    return input;
}

export async function handleRequest(req, pool) {
    const headers = new Headers({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    const url = new URL(req.url);
    const cookie = (value,age) => headers.set('Set-Cookie','lbl_session='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+(url.protocol==='https:' ? '; Secure' : ''));
    const reply = data => Response.json(data,{headers});
    try {
        const route = url.pathname.slice('/api/'.length);
        const input = req.method === 'GET' ? {} : await inputFor(req);
        if (req.method === 'POST' && ['login','register'].includes(route)) {
            cookie(await authenticate(pool,input,route==='register'),30*86400);
            return reply({});
        }
        const session = /(?:^|;\s*)lbl_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.get('cookie') || '')?.[1];
        if (!session) fail(401,'Sign in to continue.');
        const sessionHash = hash(session);
        if (route === 'state' && req.method === 'GET') {
            const {rows} = await pool.query(`SELECT u.id,u.name,u.revision,u.journal,
                CASE WHEN p.id IS NOT NULL THEN jsonb_build_object('id',p.id,'name',p.name,'revision',p.revision,'journal',p.journal) END AS peer
                FROM sessions s JOIN users u ON u.id=s.user_id
                LEFT JOIN users p ON p.id=u.partner AND p.partner=u.id WHERE s.token=$1 AND s.expires>now()`,[sessionHash]);
            if (!rows.length) fail(401,'Sign in to continue.');
            return reply({own:publicUser(rows[0]),partner:rows[0].peer});
        }
        const row = (await pool.query('SELECT user_id FROM sessions WHERE token=$1 AND expires>now()',[sessionHash])).rows[0];
        if (!row) fail(401,'Sign in to continue.');
        if (input.account !== row.user_id) fail(409,'Account changed. Reload the page.');
        if (route === 'journal' && req.method === 'PUT') {
            if (!validJournal(input.journal) || !Number.isSafeInteger(input.revision)) fail(400,'Invalid journal data.');
            const {rows} = await pool.query('UPDATE users SET journal=$1::jsonb,revision=revision+1 WHERE id=$2 AND revision=$3 RETURNING revision',[JSON.stringify(input.journal),row.user_id,input.revision]);
            if (!rows.length) fail(409,'Journal changed on another device. Export your edits, then reload.');
            return reply(rows[0]);
        }
        if (req.method === 'POST' && ['pair','unpair','invite'].includes(route)) return reply(await sharing(pool,route,row.user_id,input));
        if (req.method === 'POST' && route === 'logout') {
            await pool.query('DELETE FROM sessions WHERE token=$1',[sessionHash]);
            cookie('',0);
            return reply({});
        }
        fail(404,'Unknown route.');
    } catch (error) {
        if (!error.status) console.error('Journal operation failed',error.code || error.name);
        return Response.json({error:error.status ? error.message : 'Server error.'},{status:error.status || 500,headers});
    }
}
