const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const extensions = {
  'text/css': '.css',
  'text/javascript': '.js',
  'application/javascript': '.js',
  'text/html': '.html',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'font/woff2': '.woff2',
  'font/woff': '.woff',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/aac': '.aac',
  'audio/flac': '.flac',
  'video/mp4': '.mp4',
};
function createResourceDownloader({
  settingsPath,
  defaultDirectory,
  pickDirectory,
  fetcher = fetch,
  maxBytes = 128 * 1024 * 1024,
}) {
  let directory = defaultDirectory,
    loaded = false,
    downloading = false;
  async function load() {
    if (loaded) return;
    loaded = true;
    try {
      const c = JSON.parse(await fs.readFile(settingsPath, 'utf8'));
      if (typeof c.directory === 'string' && path.isAbsolute(c.directory)) directory = c.directory;
    } catch {}
  }
  const indexPath = () => path.join(directory, '.openclass-resources.json');
  async function readIndex() {
    try {
      return JSON.parse(await fs.readFile(indexPath(), 'utf8'));
    } catch {
      return {};
    }
  }
  async function lookup(url) {
    const index = await readIndex();
    let entry = index[url];
    if (!entry) {
      // Earlier releases did not keep a URL index. Only accept one unambiguous
      // exact basename (including a MIME extension appended by the downloader).
      let basename;
      try {
        basename = decodeURIComponent(new URL(url).pathname.split('/').pop() || '');
      } catch {
        return;
      }
      if (!basename || /[\\/:*?"<>|]/.test(basename)) return;
      const names = await fs.readdir(directory).catch(() => []);
      const matches = names.filter(
        (n) => n === basename || Object.values(extensions).some((ext) => n === basename + ext),
      );
      if (matches.length !== 1) return;
      entry = { name: matches[0], url };
    }
    if (typeof entry.name !== 'string' || path.basename(entry.name) !== entry.name) return;
    const destination = path.join(directory, entry.name);
    const st = await fs.lstat(destination).catch(() => undefined);
    if (!st?.isFile() || st.isSymbolicLink() || st.size > maxBytes) return;
    const bytes = await fs.readFile(destination),
      hash = createHash('sha256').update(bytes).digest('hex');
    if (entry.hash && entry.hash !== hash) return;
    return {
      directory,
      path: destination,
      name: entry.name,
      url: entry.url || url,
      bytes: new Uint8Array(bytes),
      cached: true,
    };
  }
  return async function operate(operation, url) {
    await load();
    if (operation === 'directory') return { directory };
    if (operation === 'choose') {
      const selected = await pickDirectory(directory);
      if (selected) {
        await fs.mkdir(path.dirname(settingsPath), { recursive: true });
        await fs.writeFile(settingsPath, JSON.stringify({ directory: selected }), 'utf8');
        directory = selected;
      }
      return { directory };
    }
    if (operation === 'lookup') return (await lookup(url)) || { directory };
    if (operation !== 'download') throw Error('未知资源下载操作');
    if (downloading) throw Error('请等待当前下载完成');
    const target = new URL(url);
    if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password)
      throw Error('仅支持不含账号密码的 HTTP/HTTPS 地址');
    downloading = true;
    try {
      const cached = await lookup(url);
      if (cached) return cached;
      const response = await fetcher(target.href, {
        signal: AbortSignal.timeout(60000),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw Error('下载失败：HTTP ' + response.status);
      }
      if (Number(response.headers.get('content-length')) > maxBytes) {
        await response.body?.cancel();
        throw Error('资源超过128MB，请使用本地文件或网页ZIP');
      }
      const reader = response.body.getReader(),
        chunks = [];
      let size = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > maxBytes) throw Error('资源超过128MB，请使用本地文件或网页ZIP');
          chunks.push(Buffer.from(value));
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
      const bytes = Buffer.concat(chunks),
        mime = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      let name;
      try {
        name = decodeURIComponent(
          new URL(response.url || target.href).pathname.split('/').pop() || 'resource',
        );
      } catch {
        name = 'resource';
      }
      name =
        name
          .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
          .replace(/[. ]+$/g, '')
          .slice(0, 120) || 'resource';
      if (/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(name)) name = 'resource-' + name;
      const ext = extensions[mime];
      if (ext && !name.toLowerCase().endsWith(ext)) name += ext;
      await fs.mkdir(directory, { recursive: true });
      let destination;
      for (let n = 0; n < 10000; n++) {
        const suffix = n ? ' (' + n + ')' : '';
        const parsed = path.parse(name);
        destination = path.join(directory, parsed.name + suffix + parsed.ext);
        try {
          await fs.writeFile(destination, bytes, { flag: 'wx' });
          break;
        } catch (e) {
          if (e.code !== 'EEXIST' || n === 9999) throw e;
        }
      }
      const index = await readIndex();
      index[target.href] = {
        name: path.basename(destination),
        url: response.url || target.href,
        hash: createHash('sha256').update(bytes).digest('hex'),
      };
      const temporary = indexPath() + '.tmp';
      await fs.writeFile(temporary, JSON.stringify(index));
      await fs.rename(temporary, indexPath());
      return {
        directory,
        path: destination,
        name: path.basename(destination),
        bytes: new Uint8Array(bytes),
        url: response.url || target.href,
      };
    } finally {
      downloading = false;
    }
  };
}
module.exports = { createResourceDownloader };
