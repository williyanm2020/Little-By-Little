// Compare both identity and revision so changing partners at the same revision
// still returns the new partner's journal. Authentication and pairing are part
// of the same database snapshot as the version check.
export const stateSelect = `SELECT
    u.id, u.name, u.revision,
    CASE WHEN u.id || ':' || u.revision <> COALESCE($1, '') THEN u.journal END AS journal,
    p.id AS peer_id, p.name AS peer_name, p.revision AS peer_revision,
    CASE WHEN p.id || ':' || p.revision <> COALESCE($2, '') THEN p.journal END AS peer_journal
    FROM sessions s JOIN users u ON u.id = s.user_id
    LEFT JOIN users p ON p.id = u.partner AND p.partner = u.id
    WHERE s.token = $3 AND s.expires > `;

export function journalState(row, ownVersion, peerVersion) {
    function person(id, name, revision, journal, knownVersion) {
        const user = { id, name, revision };
        if (knownVersion !== id + ':' + revision) {
            user.journal = typeof journal === 'string' ? JSON.parse(journal) : journal;
        }
        return user;
    }
    return {
        own: person(row.id, row.name, row.revision, row.journal, ownVersion),
        partner: row.peer_id == null ? null :
            person(row.peer_id, row.peer_name, row.peer_revision, row.peer_journal, peerVersion)
    };
}
