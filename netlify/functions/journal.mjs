import { getDatabase } from '@netlify/database';
import { handleRequest } from '../../server/postgres.js';

export const config = { path: '/api/:action' };
export default request => handleRequest(request, getDatabase().pool);
