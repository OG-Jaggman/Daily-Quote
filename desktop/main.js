const { app, BrowserWindow, Menu, dialog, shell } = require("electron");
const { autoUpdater } = require("electron-updater");
const fs = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");
const { pathToFileURL } = require("node:url");

const OWNER = "OG-Jaggman";
const REPO = "Daily-Quote";
const BRANCH = "main";
const SITE_DIR = path.join(app.getPath("userData"), "site");
const PORT = 0;
let server;
let mainWindow;
let localUrl;
let updateCheckTimer;

function mimeType(file) {
  const ext = path.extname(file).toLowerCase();
  return ({
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".ico": "image/x-icon",
    ".svg": "image/svg+xml",
    ".webp": "image/webp"
  })[ext] || "application/octet-stream";
}

async function startLocalServer() {
  server = http.createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
      const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      const target = path.resolve(SITE_DIR, relative);
      if (target !== SITE_DIR && !target.startsWith(SITE_DIR + path.sep)) {
        res.writeHead(403); res.end("Forbidden"); return;
      }
      const data = await fs.readFile(target);
      res.writeHead(200, { "Content-Type": mimeType(target), "Cache-Control": "no-store" });
      res.end(data);
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(PORT, "127.0.0.1", resolve);
  });
  localUrl = `http://127.0.0.1:${server.address().port}/`;
}

async function syncRepository() {
  const api = `https://api.github.com/repos/${OWNER}/${REPO}/git/trees/${BRANCH}?recursive=1`;
  const response = await fetch(api, {
    headers: { "Accept": "application/vnd.github+json", "User-Agent": "Daily-Quote-Desktop" }
  });
  if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`);
  const tree = await response.json();
  if (!Array.isArray(tree.tree)) throw new Error("GitHub repository tree was not returned.");

  const files = tree.tree.filter(item =>
    item.type === "blob" &&
    item.path.startsWith("public/") &&
    !item.path.slice("public/".length).split("/").some(part => part.startsWith("."))
  );

  if (!files.some(file => file.path === "public/index.html")) {
    throw new Error("The repository did not contain public/index.html.");
  }

  await fs.mkdir(SITE_DIR, { recursive: true });
  const keep = new Set(files.map(file => path.resolve(SITE_DIR, file.path.slice(7))));

  // Download in small batches to avoid hammering GitHub.
  for (let i = 0; i < files.length; i += 6) {
    await Promise.all(files.slice(i, i + 6).map(async file => {
      const relative = file.path.slice(7);
      const destination = path.resolve(SITE_DIR, relative);
      if (!destination.startsWith(SITE_DIR + path.sep)) return;
      const rawUrl = `https://raw.githubusercontent.com/${OWNER}/${REPO}/${BRANCH}/${file.path.split("/").map(encodeURIComponent).join("/")}`;
      const download = await fetch(rawUrl, { headers: { "User-Agent": "Daily-Quote-Desktop" } });
      if (!download.ok) throw new Error(`Could not download ${file.path} (HTTP ${download.status}).`);
      const bytes = Buffer.from(await download.arrayBuffer());
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.writeFile(destination, bytes);
    }));
  }

  // Remove cached files that were deleted from the public folder.
  async function prune(folder) {
    let entries = [];
    try { entries = await fs.readdir(folder, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) await prune(full);
      else if (!keep.has(path.resolve(full))) await fs.rm(full, { force: true });
    }
    const remaining = await fs.readdir(folder).catch(() => []);
    if (!remaining.length && folder !== SITE_DIR) await fs.rmdir(folder).catch(() => {});
  }
  await prune(SITE_DIR);
  const websiteVersion = files
    .map(file => `${file.path}:${file.sha}`)
    .sort()
    .join("\\n");
  const versionHash = require("node:crypto").createHash("sha256").update(websiteVersion).digest("hex");
  await fs.writeFile(path.join(SITE_DIR, ".repository-sync.json"), JSON.stringify({
    branch: BRANCH, syncedAt: new Date().toISOString(), websiteVersion: versionHash
  }, null, 2));
  return files.length;
}

let checkingWebsite = false;
async function checkForWebsiteUpdates() {
  if (checkingWebsite) return;
  checkingWebsite = true;
  try {
    const api = `https://api.github.com/repos/${OWNER}/${REPO}/git/trees/${BRANCH}?recursive=1`;
    const response = await fetch(api, {
      headers: { "Accept": "application/vnd.github+json", "User-Agent": "Daily-Quote-Desktop" }
    });
    if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`);
    const tree = await response.json();
    if (!Array.isArray(tree.tree)) throw new Error("GitHub repository tree was not returned.");

    const files = tree.tree.filter(item =>
      item.type === "blob" &&
      item.path.startsWith("public/") &&
      !item.path.slice("public/".length).split("/").some(part => part.startsWith("."))
    );
    const websiteVersion = files
      .map(file => `${file.path}:${file.sha}`)
      .sort()
      .join("\\n");
    const versionHash = require("node:crypto").createHash("sha256").update(websiteVersion).digest("hex");

    let cached = {};
    try {
      cached = JSON.parse(await fs.readFile(path.join(SITE_DIR, ".repository-sync.json"), "utf8"));
    } catch {}
    if (cached.websiteVersion === versionHash) return;

    console.log("A website update was found. Downloading the latest Daily Quote files...");
    await syncRepository();
    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(localUrl);
      console.log("Daily Quote website updated.");
    }
  } catch (error) {
    console.error("Could not check for Daily Quote website updates:", error);
  } finally {
    checkingWebsite = false;
  }
}

async function showConnectionError(error) {
  const message = String(error?.message || error).replace(/[<>&"]/g, "");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Daily Quote</title>
  <style>body{font-family:Arial;background:#f8f8f8;color:#333;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center}
  main{max-width:460px;padding:30px}button{background:#4caf50;color:white;border:0;border-radius:4px;padding:10px 16px;cursor:pointer}</style></head>
  <body><main><h1>Daily Quote couldn't download its files</h1><p>${message}</p><p>Check your internet connection and try again.</p>
  <button onclick="location.reload()">Try again</button></main></body></html>`;
  await mainWindow.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
}

async function updateApp() {
  const status = await dialog.showMessageBox(mainWindow, {
    type: "info",
    buttons: ["Update now", "Cancel"],
    defaultId: 0,
    message: "Update Daily Quote from GitHub?",
    detail: "The app will download the latest public website files from the main branch."
  });
  if (status.response !== 0) return;
  try {
    const count = await syncRepository();
    await mainWindow.loadURL(localUrl);
    dialog.showMessageBox(mainWindow, { type: "info", buttons: ["OK"], message: "Daily Quote updated", detail: `Downloaded ${count} repository files.` });
  } catch (error) {
    dialog.showErrorBox("Update failed", error.message);
  }
}

function setupAutoUpdates() {
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("checking-for-update", () => {
    console.log("Checking for Daily Quote app updates...");
  });
  autoUpdater.on("update-available", info => {
    dialog.showMessageBox(mainWindow, {
      type: "info",
      buttons: ["OK"],
      message: "A Daily Quote app update is available",
      detail: `Version ${info.version} is downloading in the background. You can keep using Daily Quote.`
    });
  });
  autoUpdater.on("update-not-available", () => {
    console.log("Daily Quote is up to date.");
  });
  autoUpdater.on("error", error => {
    console.error("Daily Quote auto-update error:", error);
  });
  autoUpdater.on("update-downloaded", async info => {
    const choice = await dialog.showMessageBox(mainWindow, {
      type: "info",
      buttons: ["Restart and install", "Later"],
      defaultId: 0,
      cancelId: 1,
      message: "Daily Quote is ready to update",
      detail: `Version ${info.version} has been downloaded. Restart the app to install it.`
    });
    if (choice.response === 0) autoUpdater.quitAndInstall();
  });

  const check = () => autoUpdater.checkForUpdates().catch(error => {
    console.error("Could not check for Daily Quote app updates:", error);
  });

  // Check shortly after launch, then every four hours.
  setTimeout(check, 15000);
  updateCheckTimer = setInterval(check, 4 * 60 * 60 * 1000);
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900, height: 760, minWidth: 420, minHeight: 560,
    title: "Daily Quote",
    icon: process.platform === "win32" ? path.join(process.resourcesPath, "favicon.ico") : undefined,
    backgroundColor: "#f8f8f8",
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });

  const menu = Menu.buildFromTemplate([
    { label: "File", submenu: [
      { label: "Refresh", accelerator: "Ctrl+R", click: () => mainWindow.loadURL(localUrl) },
      { label: "Check for website updates", click: updateApp },
      { type: "separator" }, { role: "quit" }
    ]},
    { label: "Help", submenu: [
      { label: "Open GitHub Repository", click: () => shell.openExternal("https://github.com/OG-Jaggman/Daily-Quote") },
      { label: "Open Daily Quote Website", click: () => shell.openExternal("https://daily-quote.today") }
    ]}
  ]);
  Menu.setApplicationMenu(menu);

  await startLocalServer();
  try {
    await syncRepository();
  } catch (error) {
    const index = path.join(SITE_DIR, "index.html");
    try {
      await fs.access(index);
      await mainWindow.loadURL(localUrl);
      dialog.showMessageBox(mainWindow, {
        type: "warning", buttons: ["OK"], message: "Using the last downloaded version",
        detail: "GitHub could not be reached, so Daily Quote opened its saved local copy.\n\n" + error.message
      });
      return;
    } catch {
      await showConnectionError(error);
      return;
    }
  }
  await mainWindow.loadURL(localUrl);

  // Check only website assets every five minutes. The installed Electron app
  // and its settings are not touched by these website-only updates.
  if (updateCheckTimer) clearInterval(updateCheckTimer);
  updateCheckTimer = setInterval(checkForWebsiteUpdates, 5 * 60 * 1000);
}

app.whenReady().then(createWindow);
app.on("window-all-closed", () => {
  if (updateCheckTimer) clearInterval(updateCheckTimer);\n  if (server) server.close();
  if (process.platform !== "darwin") app.quit();
});
app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
