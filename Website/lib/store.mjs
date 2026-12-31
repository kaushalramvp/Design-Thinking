import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
export function openStore(directory){
 fs.mkdirSync(directory,{recursive:true});
 const sqlite=new DatabaseSync(path.join(directory,'aquawatch.sqlite'));
 sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
 sqlite.exec(fs.readFileSync(fileURLToPath(new URL('./schema.sql',import.meta.url)),'utf8'));
 const adapter={
  prepare(sql){
   const statement=sqlite.prepare(sql);
   const bound=params=>({
    bind(...values){return bound(values);},
    first(){return statement.get(...params)??null;},
    all(){return {results:statement.all(...params)};},
    run(){const result=statement.run(...params);return {success:true,meta:{changes:Number(result.changes)}};}
   });
   return bound([]);
  },
  batch(statements){
   sqlite.exec('BEGIN IMMEDIATE');
   try{const results=statements.map(s=>s.run());sqlite.exec('COMMIT');return results;}
   catch(error){sqlite.exec('ROLLBACK');throw error;}
  },
  close(){sqlite.close();}
 };
 return adapter;
}
