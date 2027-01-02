// The page a prototype link opens (/prototype.html#<token>): loads the shared screens and draws them with the same
// viewer the downloaded file uses. No studio code, no session.
import { PROTOTYPE_CSS, SCREEN_CSP, cleanScreenHtml, mountPrototype } from './prototype-viewer';
import { openShared, tokenIn } from './prototype-share';

const root = document.getElementById('prototype')!;
const style = document.createElement('style');
style.textContent = PROTOTYPE_CSS;
document.head.append(style);

function problem(text: string) {
  const box = document.createElement('div');
  box.className = 'proto-problem';
  box.setAttribute('role', 'alert');
  box.style.cssText = 'max-width:560px;margin:64px auto;padding:24px;background:#fff;border:1px solid #ebebeb;border-radius:10px';
  const title = document.createElement('h1');
  title.style.cssText = 'margin:0 0 8px;font-size:16px';
  title.textContent = 'This prototype cannot be shown';
  const body = document.createElement('p');
  body.style.margin = '0';
  body.textContent = text;
  box.append(title, body);
  root.replaceChildren(box);
}

const token = tokenIn(window.location.hash);
if (!token) problem('The link is incomplete. Copy the whole link from the person who shared it.');
else openShared(token)
  .then(({ data, comments }) => { document.title = `${data.name} · prototype`; mountPrototype(root, data, comments, cleanScreenHtml, SCREEN_CSP); })
  .catch((error: unknown) => problem(error instanceof Error ? error.message : String(error)));
