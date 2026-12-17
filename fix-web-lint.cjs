const fs = require('fs');
const path = require('path');
const root = __dirname;
let allOk = true;

function patch(relPath, find, replace, label) {
  const p = path.join(root, relPath);
  if (!fs.existsSync(p)) { console.log('[FAIL] ' + label + ' - not found: ' + relPath); allOk = false; return; }
  const original = fs.readFileSync(p, 'utf8');
  const crlf = original.includes('\r\n');
  let content = crlf ? original.replace(/\r\n/g, '\n') : original;
  if (!content.includes(find)) { console.log('[FAIL] ' + label + ' - snippet not found'); allOk = false; return; }
  content = content.replace(find, replace);
  if (crlf) content = content.replace(/\n/g, '\r\n');
  fs.writeFileSync(p, content, 'utf8');
  console.log('[OK] ' + label);
}

patch(
  'documind-3d/apps/web/src/components/toast.tsx',
  '// ==================== HOOK ====================\nexport function useToast()',
  '// ==================== HOOK ====================\n// eslint-disable-next-line react-refresh/only-export-components\nexport function useToast()',
  'toast-disable'
);

patch(
  'documind-3d/apps/web/src/components/ui.tsx',
  "export function buttonClasses(variant: ButtonVariant = 'primary', extra = '')",
  "// eslint-disable-next-line react-refresh/only-export-components\nexport function buttonClasses(variant: ButtonVariant = 'primary', extra = '')",
  'ui-disable'
);

patch(
  'documind-3d/apps/web/src/pages/ExplorerPage.tsx',
  'const NO_EDGES: any[] = []',
  'const NO_EDGES: { source: string; target: string; weight: number }[] = []',
  'explorer-edges'
);

patch(
  'documind-3d/apps/web/src/services/documentsApi.ts',
  '      } catch {}',
  '      } catch {\n        // body may not be JSON on network errors\n      }',
  'catch-comment'
);

console.log(allOk ? 'All 4 patches applied.' : 'Some patches failed - see above.');
process.exit(allOk ? 0 : 1);
