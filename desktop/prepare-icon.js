const fs = require("node:fs/promises");
const path = require("node:path");
const pngToIco = require("png-to-ico");

async function main() {
  const source = path.resolve(__dirname, "../public/favicon-512x512.png");
  const destination = path.join(__dirname, "daily-quote.ico");
  const png = await fs.readFile(source);
  const ico = await pngToIco(png);
  await fs.writeFile(destination, ico);
  console.log("Created Windows app icon:", destination);
}

main().catch(error => {
  console.error("Could not create Windows app icon:", error);
  process.exitCode = 1;
});
