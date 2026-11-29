const fs = require('fs');
const path = require('path');

// ディレクトリを再帰的にコピーする関数
function copyDir(src, dest) {
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true });
  }
  
  const entries = fs.readdirSync(src, { withFileTypes: true });
  
  for (let entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

console.log('Copying HTML and JavaScript files to dist...');

// コピー先を一度消してからコピーする。消さないと、src から消したファイル(以前の searchCache.js など)が
// dist に残り、VSIX に入ってしまう
fs.rmSync('dist/src/view/html', { recursive: true, force: true });
copyDir('src/view/html', 'dist/src/view/html');

console.log('Copy completed successfully!');
