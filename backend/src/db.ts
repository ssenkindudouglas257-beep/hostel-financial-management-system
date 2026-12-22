import pg from 'pg';
import { loadConfig } from './config.ts';
export const config = loadConfig(process.env);
export const pool = new pg.Pool({ connectionString: config.databaseUrl });
