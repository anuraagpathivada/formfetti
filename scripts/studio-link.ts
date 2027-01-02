// npm run studio-link: prints the link that connects a browser to this studio again (src/studio-token.ts).
import { fileURLToPath } from 'node:url';
import { loadStudioKey, studioLink } from '../src/studio-token.ts';

console.log(`Open the studio from this link once per browser (it links the browser to this studio):\n${studioLink(loadStudioKey(fileURLToPath(new URL('..', import.meta.url))))}`);
