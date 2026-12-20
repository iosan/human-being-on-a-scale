// Drives an installed Chrome or Edge through its debugging port, without dependencies.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export async function until(check, what, timeout = 20000) {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Timed out: ${what}`);
    await sleep(50);
  }
}

export function findBrowser() {
  return [
    process.env.BROWSER_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ].find((p) => p && fs.existsSync(p));
}

export async function openBrowser(executable) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'scale-test-'));
  const child = spawn(executable, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--window-size=1200,900', '--no-first-run', ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank',
  ], { stdio: 'ignore' });

  const portFile = path.join(profile, 'DevToolsActivePort');
  const port = await until(() => fs.existsSync(portFile) && fs.readFileSync(portFile, 'utf8').split('\n')[0], 'browser start');
  const target = await until(async () => {
    const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    return list.find((t) => t.type === 'page');
  }, 'browser page');
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });

  let id = 0;
  const open = new Map();
  const errors = [];
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === 'Runtime.exceptionThrown') {
      const { text, exception } = message.params.exceptionDetails;
      errors.push(exception?.description ?? text);
    }
    const request = open.get(message.id);
    if (!request) return;
    open.delete(message.id);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    open.set(++id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const run = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const close = async () => {
    const ended = new Promise((resolve) => { child.once('exit', resolve); });
    send('Browser.close').catch(() => {});
    await Promise.race([ended, sleep(5000)]);
    child.kill();
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* still locked */ }
  };
  return { send, run, errors, close };
}

/** Line coverage of one file, put together from several page loads. */
export class Coverage {
  constructor(file, urlEnd) {
    this.source = fs.readFileSync(file, 'utf8');
    this.urlEnd = urlEnd;
    this.seen = new Uint8Array(this.source.length);
  }

  add(scripts) {
    for (const script of scripts.filter((s) => s.url.endsWith(this.urlEnd))) {
      const now = new Uint8Array(this.source.length);
      const ranges = script.functions.flatMap((f) => f.ranges)
        .sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset); // outer first
      for (const r of ranges) now.fill(r.count ? 1 : 0, r.startOffset, r.endOffset);
      now.forEach((v, i) => { this.seen[i] |= v; });
    }
  }

  report() {
    const missing = [];
    let at = 0;
    const lines = this.source.split('\n');
    lines.forEach((line, n) => {
      const code = [...line].map((c, i) => (c.trim() ? this.seen[at + i] : 1));
      if (line.trim() && code.every((v, i) => !line[i].trim() || !v)) missing.push(n + 1);
      at += line.length + 1;
    });
    return { percent: 100 * (1 - missing.length / lines.length), missing };
  }
}
