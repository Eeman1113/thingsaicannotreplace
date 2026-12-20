// Fails the build if any em dash (U+2014) or horizontal bar (U+2015) made it into the shipped site.
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", process.argv[2] || "dist");
let bad = [];
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f), st = fs.statSync(p);
    if (st.isDirectory()) walk(p);
    else if (/\.(html|js|css|json|webmanifest|txt|md)$/.test(f)) {
      const t = fs.readFileSync(p, "utf8");
      if (/[—―]/.test(t)) bad.push(path.relative(root, p));
    }
  }
})(root);
if (bad.length) { console.error("Em dash found in:", bad.join(", ")); process.exit(1); }
console.log("No em dashes in", path.relative(process.cwd(), root) || ".");
