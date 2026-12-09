import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { defineConfig, transformWithEsbuild, type ResolvedConfig } from 'vite';
import { resolveViteBasePath } from '../scripts/public-base-path.mjs';

function minifyLegacyAssets(){
  let resolvedConfig: ResolvedConfig;
  return {
    name: 'erp-minify-legacy-assets',
    apply: 'build' as const,
    configResolved(config: ResolvedConfig){
      resolvedConfig = config;
    },
    async closeBundle(){
      if(!resolvedConfig) return;
      const publicAssetsDir = path.join(resolvedConfig.publicDir, 'assets');
      const outputAssetsDir = path.resolve(resolvedConfig.root, resolvedConfig.build.outDir, 'assets');
      const entries = await readdir(publicAssetsDir, { withFileTypes: true });
      const legacyFiles = entries
        .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
        .map((entry) => entry.name);

      await Promise.all(legacyFiles.map(async (fileName) => {
        const outputPath = path.join(outputAssetsDir, fileName);
        /* Vite's public-directory copy can complete after closeBundle on a
           clean output directory. Read the source asset in that case so a
           newly added legacy script is still minified into the build. */
        let source: string;
        try {
          source = await readFile(outputPath, 'utf8');
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
          source = await readFile(path.join(publicAssetsDir, fileName), 'utf8');
        }
        const result = await transformWithEsbuild(source, outputPath, {
          loader: 'js',
          minify: true,
          legalComments: 'eof',
          sourcemap: false,
          target: 'esnext',
        });
        await writeFile(outputPath, result.code, 'utf8');
      }));
    },
  };
}

function diagnosticBuildId(){
  const configured=process.env.RELEASE_COMMIT||process.env.GITHUB_SHA;
  if(configured&&/^[a-f0-9]{40}$/.test(configured))return configured;
  try{
    const commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
    const dirty=execFileSync('git',['status','--porcelain','--untracked-files=no'],{encoding:'utf8'}).trim();
    return /^[a-f0-9]{40}$/.test(commit)?commit+(dirty?'-dirty':''):'development';
  }catch{return 'development';}
}

const dataMode = process.env.VITE_DATA_MODE === 'api' ? 'api' : 'demo';
const isGithubPages = process.env.GITHUB_PAGES === 'true';
const pomeloSignInOpen = process.env.ERP_POMELO_SIGNIN === '1';

export default defineConfig({
  plugins: [minifyLegacyAssets(), {
    name: 'erp-data-mode-entry',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        html=html.replaceAll('%ERP_BUILD_ID%',diagnosticBuildId());
        if (isGithubPages) {
          html = html.replace('</head>', '<meta name="erp-host" content="github-pages" />\n</head>');
        }
        if (pomeloSignInOpen && !isGithubPages) {
          html = html.replace('</head>', '<meta name="pomelo-signin" content="1" />\n</head>');
        }
        if (dataMode !== 'api') return html;
        return html.replace(/\s*<script src="(?:%BASE_URL%|\.\/)assets\/demo-startup-diagnostics\.js[^>]*><\/script>/,'').replace(
          /\s*<script type="module" src="\/src\/erp-demo-runtime\.ts"><\/script>/,
          '',
        ).replace(
          /\s*<script src="(?:%BASE_URL%|\.\/)assets\/erp-system-data-adapter\.js[^>]*><\/script>/,
          '',
        );
      },
    },
  }],
  base: isGithubPages
    ? `/${process.env.GITHUB_REPOSITORY?.split('/')[1] ?? 'ERP-System'}/`
    : resolveViteBasePath(),
  // PGlite loads these files through URL-relative WASM/data imports. Keeping
  // the package out of dependency pre-bundling lets Vite preserve those URLs
  // instead of serving the SPA fallback as a tiny HTML "asset" in dev.
  assetsInclude: ['**/*.wasm', '**/*.data'],
  optimizeDeps: dataMode === 'demo'
    ? { exclude: ['@electric-sql/pglite'] }
    : undefined,
  server: {
    fs: {
      allow: ['..'],
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
