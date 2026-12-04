import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    cssCodeSplit: false,
    rollupOptions: { output: { format: 'iife', inlineDynamicImports: true } },
  },
  plugins: [{
    name: 'pptb-classic-script',
    transformIndexHtml: {
      order: 'post',
      handler(html, context) {
        return context.bundle
          ? html.replace(/\s*<script type="module" crossorigin (src="[^"]+")><\/script>([\s\S]*?)<\/body>/,
              (_match, src: string, body: string) => `${body}  <script ${src}></script>\n  </body>`)
              .replace(/\s+crossorigin(?=[\s>])/g, '')
          : html;
      },
    },
  }],
});
