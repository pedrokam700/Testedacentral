import {cp, mkdir, readFile, writeFile} from 'node:fs/promises';

const root = new URL('./', import.meta.url);
const dist = new URL('./dist/', root);
await mkdir(dist, {recursive: true});
for (const filename of ['manifest.json', 'worker.mjs', 'profile.mjs', 'mes-client.mjs', 'mes-tab.js', 'app']) {
  await cp(new URL(filename, root), new URL(filename, dist), {recursive: true});
}
const client = await readFile(new URL('mes-client.mjs', root), 'utf8');
await writeFile(new URL('mes-client.js', dist), client.replace(/^export /gm, ''));
