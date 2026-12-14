import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const inline = (p, type) => `data:${type};base64,${readFileSync(here(p)).toString('base64')}`;

/**
 * Puts the sign-in screen inside index.html: the moving scene (src/scene), the logo and the dozen letters its
 * words need. Everything the first paint uses comes in the first file, so nothing arrives in steps.
 * And the app's stylesheet is moved from the head to just after that screen: in the head it would hold the
 * first paint back until it had arrived. The app's code still waits for it, as before.
 */
export default function signInScreen() {
  return [
    {
      name: 'sign-in-screen',
      configureServer(server) {
        server.watcher.add(here('./src/scene'));
        server.watcher.on('change', (f) => f.includes('/src/scene/') && server.ws.send({ type: 'full-reload' }));
      },
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          const code = buildSync({ entryPoints: [here('./src/scene/index.js')], bundle: true, minify: true, write: false, format: 'iife', target: 'es2017', charset: 'utf8' })
            .outputFiles[0].text.trim();
          if (/<\/script/i.test(code)) throw new Error('the scene would close its own script tag');
          const put = {
            '%SCENE%': code,
            '%LOGO%': inline('./public/brand/zelab-dark.svg', 'image/svg+xml'),
            '%INTER_400%': inline('./src/scene/inter-400.woff2', 'font/woff2'),
            '%INTER_600%': inline('./src/scene/inter-600.woff2', 'font/woff2'),
          };
          // The note in the page that names them goes first, or they would be filled in there as well.
          const page = html.replace(/<!-- THE SIGN-IN SCREEN IS IN THIS FILE[\s\S]*?-->\s*/, '');
          return page.replace(/%(SCENE|LOGO|INTER_400|INTER_600)%/g, (key) => put[key]);
        },
      },
    },
    {
      name: 'sign-in-screen-first',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler(html) {
          const sheets = html.match(/\s*<link rel="stylesheet"[^>]*href="\/assets\/[^>]*>/g) || [];
          if (!sheets.length || !html.includes('<!-- styles -->')) throw new Error('index.html: the app\'s stylesheet or its place was not found');
          return sheets.reduce((page, tag) => page.replace(tag, () => ''), html)
            .replace('<!-- styles -->', () => sheets.map((t) => t.trim()).join(''))
            // The notes are for us, not for the phone: every letter in this file is in front of the first paint.
            .replace(/\s*<!--[\s\S]*?-->/g, '')
            .replace(/<style>[\s\S]*?<\/style>/, (css) => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s+/g, '\n'));
        },
      },
    },
  ];
}
