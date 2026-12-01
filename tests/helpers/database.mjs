import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
// In-memory adapter used only by tests; no local server or persisted DB.
export function localDb() {
 const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('../../drizzle/0000_bar_state.sql',import.meta.url),'utf8'));
 return {native:db,prepare(sql){const stmt=db.prepare(sql);return {bind(...args){return {async run(){return {meta:{changes:Number(stmt.run(...args).changes)}}},async first(){return stmt.get(...args)||null}}}}}};
}
