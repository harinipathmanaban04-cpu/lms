const fs = require('fs');
const path = require('path');

const uiContent = fs.readFileSync('client/src/components/ui.jsx', 'utf8');
const uiExports = [];
const exportMatches = uiContent.matchAll(/export\s+(?:function|const)\s+([A-Za-z0-9_]+)/g);
for (const m of exportMatches) {
  uiExports.push(m[1]);
}

function checkFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const missing = [];
  
  // Find all imports in file
  const importedSet = new Set();
  const importBlockRegex = /import\s*\{([\s\S]*?)\}\s*from/g;
  let m;
  while ((m = importBlockRegex.exec(content)) !== null) {
    m[1].split(',').forEach(s => {
      const parts = s.trim().split(/\s+as\s+/);
      const name = parts[parts.length - 1].trim();
      if (name) importedSet.add(name);
    });
  }

  // Also check default imports: import Name from ...
  const defaultImportRegex = /import\s+([A-Za-z0-9_]+)\s+from/g;
  while ((m = defaultImportRegex.exec(content)) !== null) {
    importedSet.add(m[1].trim());
  }

  for (const exp of uiExports) {
    if (importedSet.has(exp)) continue;
    
    // Check if it's declared locally
    const localDecl = new RegExp('(?:function|const|let|var|class)\\s+' + exp + '\\b').test(content);
    if (localDecl) continue;

    // As JSX tag: <ComponentName
    const asJsx = new RegExp('<' + exp + '[\\s/>]').test(content);
    // As identifier function call: e.g. cx(
    const asIdent = exp === 'cx' && /\bcx\(/.test(content);

    if (asJsx || asIdent) {
      missing.push(exp);
    }
  }

  return missing;
}

function walk(dir) {
  const files = fs.readdirSync(dir);
  for (const f of files) {
    const full = path.join(dir, f);
    if (fs.statSync(full).isDirectory()) {
      if (f !== 'node_modules' && f !== 'dist' && f !== '.git') walk(full);
    } else if (/\.(jsx|js)$/.test(f) && !f.endsWith('ui.jsx')) {
      const missing = checkFile(full);
      if (missing.length) {
        console.log(full, missing);
      }
    }
  }
}

walk('client/src');
