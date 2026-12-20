// Remove dev-only previews from the shipped site.
const fs = require("fs"), path = require("path");
const d = path.join(__dirname, "..", "dist", "preview");
fs.rmSync(d, { recursive: true, force: true });
console.log("cleaned dist/preview");
