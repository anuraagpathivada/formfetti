// Upstream requests of the online relays and the publisher, to the Pega server registered for the person:
//  - the host name is resolved ONCE, every address must be public (isPrivateAddress), and the connection goes to that
//    checked address (node:https with a `lookup` that answers it), so a second DNS answer (rebinding) cannot point the
//    request inside. TLS still checks the certificate against the real host name (SNI and Host stay the name);
//  - no redirects are followed;
//  - the answer is read with a byte counter and refused above a limit (also when Content-Length says so up front),
//    so a large or endless answer cannot exhaust the function's memory. Compressed answers are not asked for; if one
//    arrives anyway it is decompressed with the same limit on the decompressed size.
import { request as httpsRequest } from 'node:https';
import type { IncomingHttpHeaders } from 'node:http';
import type { LookupAddress } from 'node:dns';
import { lookup } from 'node:dns/promises';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import type { Readable } from 'node:stream';
import { isPrivateAddress } from '../src/hosted-proxy.ts';

/** Largest upstream answer the functions read (Vercel's own response limit is 4.5 MB). */
export const MAX_UPSTREAM_BYTES = 6 * 1024 * 1024;

export class UpstreamError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export type Resolver = (host: string) => Promise<LookupAddress[]>;
const systemResolver: Resolver = host => lookup(host, { all: true });

/** The address to connect to: every address of the name must be public; the first one is used. */
export async function checkedAddress(host: string, resolve: Resolver = systemResolver): Promise<LookupAddress> {
  let addresses: LookupAddress[];
  try { addresses = await resolve(host); } catch { throw new UpstreamError(502, `Cannot find ${host}.`); }
  if (!addresses.length || addresses.some(entry => isPrivateAddress(entry.address))) throw new UpstreamError(403, 'That Pega server resolves to a private address.');
  return addresses[0];
}

export interface PinnedAnswer {
  status: number;
  headers: { get(name: string): string | null };
  body: Buffer;
}

export interface PinnedOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: Buffer | string;
  timeoutMs?: number;
  maxBytes?: number;
  /** For tests: the resolver and the request function. */
  resolve?: Resolver;
  request?: typeof httpsRequest;
}

const headerGetter = (headers: IncomingHttpHeaders) => ({
  get(name: string) {
    const value = headers[name.toLowerCase()];
    return value === undefined ? null : Array.isArray(value) ? value.join(', ') : String(value);
  },
});

/** Reads a stream into a Buffer, refusing more than `max` bytes. */
export function readLimited(stream: Readable, max: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    stream.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > max) { stream.destroy(); reject(new UpstreamError(502, 'The answer from the Pega server is too large.')); return; }
      chunks.push(chunk);
    });
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', error => reject(error instanceof UpstreamError ? error : new UpstreamError(502, 'The answer from the Pega server broke off.')));
  });
}

/** An https request to `url` over the checked address. Throws UpstreamError (status + plain message) on failure. */
export async function pinnedRequest(url: string, options: PinnedOptions = {}): Promise<PinnedAnswer> {
  const target = new URL(url);
  if (target.protocol !== 'https:') throw new UpstreamError(400, 'Only https Pega servers can be reached.');
  const address = await checkedAddress(target.hostname, options.resolve);
  const max = options.maxBytes ?? MAX_UPSTREAM_BYTES;
  const body = options.body === undefined ? undefined : Buffer.from(options.body);
  const headers: Record<string, string> = { ...options.headers, 'accept-encoding': 'identity' };
  const method = (options.method ?? 'GET').toUpperCase();
  if (body) headers['content-length'] = String(body.length);
  else if (!['GET', 'HEAD', 'OPTIONS', 'DELETE'].includes(method)) headers['content-length'] = '0';
  const send = options.request ?? httpsRequest;
  const timeoutMs = options.timeoutMs ?? 25_000;
  return new Promise<PinnedAnswer>((done, failed) => {
    // A limit on the whole exchange (the socket timeout below only covers silence).
    const timer = setTimeout(() => req.destroy(new UpstreamError(504, `${target.hostname} did not answer in time.`)), timeoutMs);
    const resolve = (answer: PinnedAnswer) => { clearTimeout(timer); done(answer); };
    const reject = (error: unknown) => { clearTimeout(timer); failed(error); };
    const req = send({
      protocol: 'https:', hostname: target.hostname, port: target.port || 443, path: `${target.pathname}${target.search}`, method, headers,
      servername: target.hostname,
      // Every connection goes to the address checked above, whatever DNS answers now.
      lookup: ((_host: string, opts: { all?: boolean }, callback: (...args: unknown[]) => void) => {
        if (opts?.all) callback(null, [{ address: address.address, family: address.family }]);
        else callback(null, address.address, address.family);
      }) as never,
      timeout: timeoutMs,
    }, response => {
      const length = Number(response.headers['content-length'] ?? NaN);
      if (Number.isFinite(length) && length > max) { response.destroy(); reject(new UpstreamError(502, 'The answer from the Pega server is too large.')); return; }
      const encoding = String(response.headers['content-encoding'] ?? '').toLowerCase();
      const decoder = encoding === 'gzip' || encoding === 'x-gzip' ? createGunzip() : encoding === 'deflate' ? createInflate() : encoding === 'br' ? createBrotliDecompress() : null;
      const stream: Readable = decoder ? response.pipe(decoder) : response;
      if (decoder) response.on('error', error => decoder.destroy(error));
      const headersOut = { ...response.headers };
      delete headersOut['content-encoding'];
      delete headersOut['content-length'];
      readLimited(stream, max).then(data => resolve({ status: response.statusCode ?? 502, headers: headerGetter(headersOut), body: data }), reject);
    });
    req.on('timeout', () => req.destroy(new UpstreamError(504, `${target.hostname} did not answer in time.`)));
    req.on('error', error => reject(error instanceof UpstreamError ? error : new UpstreamError(502, `Cannot reach ${target.hostname}.`)));
    req.end(body);
  });
}
