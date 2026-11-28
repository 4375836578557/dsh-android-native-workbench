import fs from 'node:fs';
import path from 'node:path';

/** Remove a file or directory tree; fs.rmSync is a no-op in this runtime. */
export function removeTree(target) {
  let stat;
  try {
    stat = fs.lstatSync(target);
  } catch (error) {
    return;
  }
  if (stat.isDirectory() && !stat.isSymbolicLink()) {
    let entries = [];
    try {
      entries = fs.readdirSync(target);
    } catch (error) {
      entries = [];
    }
    for (const name of entries) removeTree(path.join(target, name));
    try { fs.rmdirSync(target); } catch (error) { /* best effort */ }
    return;
  }
  try { fs.unlinkSync(target); } catch (error) { /* best effort */ }
}
