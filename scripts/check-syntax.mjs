// 构建检查：没有打包步骤。对全部 JS 执行 node --check，并确认必需文件存在。
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const DIRS = ['src', 'public/js', 'test', 'e2e', 'scripts'];
const REQUIRED = ['src/schema.sql', 'public/index.html', 'public/book.html', 'public/admin-login.html', 'public/admin.html', 'public/styles.css', 'Dockerfile'];

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(m?js)$/.test(name)) out.push(p);
  }
  return out;
}

let failed = 0;
const files = DIRS.flatMap((d) => walk(d));
for (const f of files) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) {
    failed++; process.stderr.write(`语法错误：${f}\n${e.stderr}\n`);
  }
}
for (const f of REQUIRED) if (!existsSync(f)) { failed++; process.stderr.write(`缺少文件：${f}\n`); }
if (failed) process.exit(1);
console.log(`build check ok: ${files.length} files`);
