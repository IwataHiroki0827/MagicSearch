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

// HTMLディレクトリをコピー
copyDir('src/view/html', 'dist/src/view/html');

console.log('Copy completed successfully!');
