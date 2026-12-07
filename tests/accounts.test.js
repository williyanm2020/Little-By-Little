import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('account isolation, pairing, concurrent saves, logout and restart', async t => {
    const dir = await mkdtemp(path.join(tmpdir(),'lbl-test-'));
    let child, base;
    async function start() {
        child = spawn(process.execPath,['server/index.js'],{env:{...process.env, DATA_DIR:dir,PORT:'0',HOST:'127.0.0.1'}});
        const [line] = await once(child.stdout,'data');
        base = 'http://127.0.0.1:' + line.toString().match(/port (\d+)/)[1];
    }
    async function stop() {
        if (!child || child.exitCode !== null || child.signalCode) return;
        const done = once(child,'exit');
        child.kill();
        await done;
    }
    t.after(async () => { await stop(); await rm(dir,{recursive:true,force:true}); });
    await start();
    const call = async (route, method='GET', who={}, data={}) => {
        const result = await fetch(base+'/api/'+route,{method,headers:{cookie:who.cookie || '', 'Content-Type':'application/json','X-Journal-Request':'1'},
            body:method==='GET'?undefined:JSON.stringify({account:who.id,...data})});
        return {status:result.status, json:await result.json(), cookie:result.headers.get('set-cookie')?.split(';')[0]};
    };
    async function register(name) {
        const result = await call('register','POST',{}, {name,password:'test-password-123'});
        assert.equal(result.status,200);
        const state = await call('state','GET',result);
        return {id:state.json.own.id,cookie:result.cookie};
    }
    assert.equal((await call('state')).status,401);
    const a = await register('alice'), b = await register('bobby'), c = await register('carol');
    const journal = {profile:{name:'Alice',avatar:'🌷',zone:'auto',study:'Study',max:8,sports:{},categories:[]},
        entries:{'2026-11-30':{sports:[],body:[],mind:[],moods:[],custom:[],hours:2,notes:{study:'Notes'}}},plans:[]};
    assert.equal((await call('journal','PUT',a,{revision:0,journal})).status,200);
    assert.equal((await call('journal','PUT',a,{revision:0,journal})).status,409);
    assert.equal((await call('state','GET',b)).json.partner,null);
    const {code} = (await call('invite','POST',a)).json;
    assert.equal((await call('pair','POST',a,{code})).status,409);
    assert.equal((await call('pair','POST',b,{code})).status,200);
    assert.equal((await call('pair','POST',c,{code})).status,409);
    assert.equal((await call('state','GET',c)).json.partner,null);
    assert.deepEqual((await call('state','GET',b)).json.partner.journal,journal);
    const synced = 'state?own=' + b.id + ':0&partner=' + a.id + ':1';
    const unchanged = (await call(synced,'GET',b)).json;
    assert.deepEqual(unchanged, {
        own: {id:b.id, name:'bobby', revision:0},
        partner: {id:a.id, name:'alice', revision:1}
    });
    const ownChanged = (await call('state?own=' + a.id + ':0','GET',a)).json;
    assert.deepEqual(ownChanged.own.journal,journal);
    const secondDevice = (await call('login','POST',{}, {name:'alice',password:'test-password-123'})).cookie;
    const secondEdit = {...journal, profile:{...journal.profile, name:'New name'}};
    assert.equal((await call('journal','PUT',{id:a.id,cookie:secondDevice},{revision:1,journal:secondEdit})).status,200);
    const fromSecondDevice = (await call('state?own=' + a.id + ':1&partner=' + b.id + ':0','GET',a)).json;
    assert.deepEqual(fromSecondDevice.own.journal,secondEdit);
    assert.equal('journal' in fromSecondDevice.partner,false);
    const fromPartner = (await call(synced,'GET',b)).json;
    assert.deepEqual(fromPartner.partner.journal,secondEdit);
    assert.equal('journal' in fromPartner.own,false);
    assert.equal((await call('journal','PUT',a,{revision:1,journal})).status,409);
    assert.equal((await call('journal','PUT',b,{account:a.id,revision:1,journal})).status,409);
    await stop(); await start();
    assert.deepEqual((await call('state','GET',b)).json.partner.journal,secondEdit);
    assert.equal((await call('unpair','POST',a)).status,200);
    assert.equal((await call(synced,'GET',b)).json.partner,null);
    const newInvite = (await call('invite','POST',c)).json.code;
    assert.equal((await call('pair','POST',b,{code:newInvite})).status,200);
    const newPartner = (await call('state?own=' + b.id + ':0&partner=' + a.id + ':0','GET',b)).json.partner;
    assert.deepEqual(newPartner,{id:c.id,name:'carol',revision:0,journal:null});
    assert.deepEqual((await call('state','GET',a)).json.own.journal,secondEdit);
    assert.equal((await call('logout','POST',a)).status,200);
    assert.equal((await call('state','GET',a)).status,401);
    assert.equal((await call('login','POST',{}, {name:'alice',password:'wrong-password'})).status,401);
    const login = await call('login','POST',{}, {name:'alice',password:'test-password-123'});
    assert.deepEqual((await call('state','GET',login)).json.own.journal,secondEdit);
});
