// Optional local install. Node 22+, no npm dependencies.
import {mkdir, readFile, rename, writeFile} from 'node:fs/promises';
import {files, verify} from './core.mjs';
const folder = new URL('runtime/', import.meta.url);
await mkdir(folder, {recursive:true});
for (const file of files) {
  const path = new URL(file.name, folder);
  try {
    await verify(file, await readFile(path));
    console.log('Verified', file.name);
    continue;
  } catch {
    console.log('Downloading', file.name);
  }
  const response = await fetch(file.url, {signal: AbortSignal.timeout(180000)});
  if (!response.ok) throw new Error(file.name + ': HTTP ' + response.status);
  const bytes = await verify(file, new Uint8Array(await response.arrayBuffer()));
  const tmp = new URL(file.name + '.' + process.pid + '.tmp', folder);
  await writeFile(tmp, bytes);
  await rename(tmp, path);
  console.log('Installed', file.name);
}
