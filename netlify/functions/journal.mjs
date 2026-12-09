import { Pool } from '@neondatabase/serverless';
import { handleRequest } from '../../server/postgres.js';

export const config = { path: '/api/:action' };
export default async function journal(request) {
    const connectionString = process.env.JOURNAL_DATABASE_URL;
    if (!connectionString) {
        return Response.json({error: 'Journal database unavailable.'}, {status: 503, headers: {'Cache-Control': 'no-store'}});
    }
    const pool = new Pool({connectionString});
    try {
        return await handleRequest(request, pool);
    } finally {
        await pool.end();
    }
}
