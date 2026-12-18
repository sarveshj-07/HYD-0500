import { createHash } from 'node:crypto'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { budget, tools } from '../config.mjs'

export function run(command, args, {input, capture = false, env = {}} = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8', input, env: {...process.env, ...env},
    stdio: [input == null ? 'ignore' : 'pipe', capture ? 'pipe' : 'inherit', 'inherit']
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw Error(`${command} failed (${result.signal ?? result.status})`)
  return result.stdout
}
export async function checksum(file, algorithm = 'sha256') {
  const hash = createHash(algorithm)
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}
export function size(file) { return existsSync(file) ? statSync(file).size : 0 }
export const literal = text => "'" + String(text).replaceAll("'", "''") + "'"

export function sql(query, {spatial = true, json = false} = {}) {
  const dir = process.env.DUCKDB_EXTENSION_DIRECTORY
  const input = `
    SET threads=${budget.threads};
    SET memory_limit=${literal(budget.duckdbMemory)};
    SET temp_directory='work/spill';
    SET enable_progress_bar=false;
    SET autoinstall_known_extensions=false;
    ${dir ? 'SET extension_directory=' + literal(dir) + ';' : ''}
    ${spatial ? 'LOAD spatial;' : ''}
    ${query}
  `
  const out = run(tools.duckdb, ['-batch','-bail','-init','/dev/null','-json',':memory:'],
    {input, capture: json})
  if (json) return JSON.parse(out || '[]')
}
