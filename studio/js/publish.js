// Preview (service worker + Cache Storage), .zip download, and publishing to GitHub Pages with the user's own token.
const CACHE = 'ssm-preview';
const MIME = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json; charset=utf-8', svg: 'image/svg+xml', csv: 'text/csv; charset=utf-8', txt: 'text/plain; charset=utf-8', ics: 'text/calendar; charset=utf-8' };
const mime = p => MIME[p.split('.').pop()] || 'application/octet-stream';

let swReady = null;
export function initPreview() {
  if (!('serviceWorker' in navigator)) return Promise.resolve(false);
  if (!swReady) {
    swReady = navigator.serviceWorker.register('sw.js').then(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise(r => { navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }); setTimeout(r, 1500); });
      }
      return !!navigator.serviceWorker.controller;
    }).catch(() => false);
  }
  return swReady;
}
export const previewBase = slug => new URL(`preview/${slug}/`, location.href.split('#')[0]).href;
export async function putPreview(slug, files) {
  const c = await caches.open(CACHE);
  const base = previewBase(slug);
  for (const k of await c.keys()) if (k.url.startsWith(base)) await c.delete(k);
  await Promise.all(Object.entries(files).map(([p, body]) => c.put(new Request(base + p), new Response(body, { headers: { 'Content-Type': mime(p), 'Cache-Control': 'no-store' } }))));
  return base;
}

const README = (name, slug) => `${name}: study website
=====================================

Open ${slug}/index.html in a browser to use it on this computer (the videos and Ask a doubt need the internet).

To put it online for free:
- GitHub Pages: upload the ${slug} folder to a GitHub repository, then Settings > Pages > Deploy from branch (main, / root). The site is at https://<your-name>.github.io/<repository>/${slug}/
- Netlify Drop: open https://app.netlify.com/drop and drag the ${slug} folder onto the page.

Made with Study Site Maker.
`;
export async function downloadZip(name, slug, files) {
  const zip = new window.JSZip();
  const dir = zip.folder(slug);
  for (const [p, body] of Object.entries(files)) dir.file(p, body);
  zip.file('README.txt', README(name, slug));
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  saveBlob(blob, `${slug}-study-site.zip`);
}
export function saveBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

// ------------------------------------------------------------------ GitHub
const enc = new TextEncoder();
const toBytes = body => (typeof body === 'string' ? enc.encode(body) : new Uint8Array(body));
function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
async function gitSha(bytes) {
  const head = enc.encode(`blob ${bytes.length}\0`);
  const all = new Uint8Array(head.length + bytes.length); all.set(head); all.set(bytes, head.length);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-1', all));
  return [...h].map(x => x.toString(16).padStart(2, '0')).join('');
}
const MARK = '.study-site-maker';

export async function ghPublish({ token, repo, branch = 'main', folder, files, message, onProgress = () => {} }) {
  repo = String(repo || '').trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/+$/, '');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('Repository should look like your-name/repository-name.');
  if (!/^[a-z0-9][a-z0-9-]*$/.test(folder || '')) throw new Error('The folder name may only have small letters, numbers and dashes.');
  const api = async (path, opts = {}) => {
    const r = await fetch(`https://api.github.com/repos/${repo}/${path}`, { ...opts, headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opts.body ? { 'Content-Type': 'application/json' } : {}) } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const m = j.message || `GitHub error ${r.status}`;
      if (r.status === 401) throw new Error('GitHub did not accept the token. Make a new one (Settings > GitHub publishing has the steps).');
      if (r.status === 403 || (r.status === 404 && /Not Found/.test(m))) throw new Error(`GitHub refused: ${m}. Check that the token can read and write Contents of ${repo}.`);
      throw new Error(`GitHub: ${m}`);
    }
    return j;
  };
  const br = String(branch).split('/').map(encodeURIComponent).join('/');
  onProgress('Reading the repository…');
  const ref = await api(`git/ref/heads/${br}`);
  const head = ref.object.sha;
  const commit = await api(`git/commits/${head}`);
  const tree = await api(`git/trees/${commit.tree.sha}?recursive=1`);
  const prefix = folder + '/';
  const remote = new Map(tree.tree.filter(t => t.type === 'blob' && t.path.startsWith(prefix)).map(t => [t.path, t.sha]));
  if (remote.size && !remote.has(prefix + MARK)) throw new Error(`The folder "${folder}" already exists in ${repo} and was not made by this app. Pick another folder name in the Documents tab so nothing gets overwritten.`);
  const out = { ...files, [MARK]: 'This folder is managed by Study Site Maker. It is replaced each time the subject is published.\n' };
  const entries = [];
  for (const [p, body] of Object.entries(out)) { const bytes = toBytes(body); entries.push({ path: prefix + p, bytes, sha: await gitSha(bytes) }); }
  const changed = entries.filter(e => remote.get(e.path) !== e.sha);
  const gone = [...remote.keys()].filter(p => !entries.some(e => e.path === p));
  if (!changed.length && !gone.length) return { url: await pagesUrl(api, repo, folder), commit: head, changed: 0 };
  let done = 0;
  const items = [];
  const queue = changed.slice();
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) {
      const e = queue.shift();
      const b = await api('git/blobs', { method: 'POST', body: JSON.stringify({ content: b64(e.bytes), encoding: 'base64' }) });
      items.push({ path: e.path, mode: '100644', type: 'blob', sha: b.sha });
      onProgress(`Uploading ${++done} of ${changed.length} files…`);
    }
  }));
  for (const p of gone) items.push({ path: p, mode: '100644', type: 'blob', sha: null });
  const nt = await api('git/trees', { method: 'POST', body: JSON.stringify({ base_tree: commit.tree.sha, tree: items }) });
  const nc = await api('git/commits', { method: 'POST', body: JSON.stringify({ message: message || `Update ${folder} study site`, tree: nt.sha, parents: [head] }) });
  await api(`git/refs/heads/${br}`, { method: 'PATCH', body: JSON.stringify({ sha: nc.sha }) });
  onProgress('Published. GitHub Pages takes about a minute to update.');
  return { url: await pagesUrl(api, repo, folder), commit: nc.sha, changed: changed.length + gone.length };
}
async function pagesUrl(api, repo, folder) {
  try { const p = await api('pages'); if (p.html_url) return p.html_url.replace(/\/?$/, '/') + folder + '/'; } catch (e) { /* Pages may be off or the token can't read it */ }
  const [owner, name] = repo.split('/');
  const host = `https://${owner.toLowerCase()}.github.io/`;
  return name.toLowerCase() === `${owner.toLowerCase()}.github.io` ? `${host}${folder}/` : `${host}${name}/${folder}/`;
}
