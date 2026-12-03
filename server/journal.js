const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = v => typeof v === 'string';
const list = (v, check) => Array.isArray(v) && v.every(check);
const dictionary = (v, check) => object(v) && Object.values(v).every(check);
const date = v => text(v) && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    Number.isFinite(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
const kind = v => ['health','study','daily','food'].includes(v);
function entry(r) {
    return object(r) && ['sports','body','mind','custom','moods'].every(k => list(r[k],text)) &&
        (r.hours === null || Number.isFinite(r.hours)) && dictionary(r.notes,text) &&
        (r.linked === undefined || list(r.linked, x => object(x) && text(x.id) && kind(x.kind) && text(x.text) && text(x.sport)));
}
export function validJournal(j) {
    if (!object(j) || !object(j.profile)) return false;
    const p = j.profile;
    try { if (p.zone !== 'auto') new Intl.DateTimeFormat('en',{timeZone:p.zone});
        if (p.resolvedZone !== undefined) { if (!text(p.resolvedZone) || !p.resolvedZone || p.resolvedZone === 'auto') return false; new Intl.DateTimeFormat('en',{timeZone:p.resolvedZone}); } }
    catch { return false; }
    return [p.name,p.avatar,p.zone,p.study].every(text) && Number.isFinite(p.max) &&
        dictionary(p.sports,text) && list(p.categories,c => object(c) && [c.id,c.name,c.icon].every(text)) &&
        dictionary(j.entries,entry) && Object.keys(j.entries).every(date) &&
        list(j.plans,x => object(x) && text(x.id) && text(x.text) && kind(x.kind) &&
          (x.due == null || date(x.due)) && (x.completedOn == null || date(x.completedOn)) &&
          (x.sport == null || text(x.sport)) && typeof x.done === 'boolean');
}
