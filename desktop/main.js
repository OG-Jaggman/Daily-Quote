const { app, BrowserWindow, Menu, shell, dialog } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const https = require("node:https");
const { spawn } = require("node:child_process");

const WEBSITE_URL = "https://daily-quote.today";
const VERSION_URL = "https://daily-quote.today/app-version.json";
let mainWindow;
let updateCheckStarted = false;

function compareVersions(current, latest) {
  const a = String(current).split(".").map(Number);
  const b = String(latest).split(".").map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const difference = (b[i] || 0) - (a[i] || 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, response => {
      if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        return resolve(getJson(response.headers.location));
      }
      if (response.statusCode !== 200) return reject(new Error("Version server returned " + response.statusCode));
      let body = "";
      response.setEncoding("utf8");
      response.on("data", chunk => body += chunk);
      response.on("end", () => {
        try { resolve(JSON.parse(body)); } catch (error) { reject(error); }
      });
    }).on("error", reject);
  });
}

function downloadInstaller(url, destination) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, response => {
      if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        return resolve(downloadInstaller(response.headers.location, destination));
      }
      if (response.statusCode !== 200) return reject(new Error("Download failed: " + response.statusCode));
      const file = fs.createWriteStream(destination);
      response.pipe(file);
      file.on("finish", () => file.close(() => resolve(destination)));
      file.on("error", error => { fs.unlink(destination, () => {}); reject(error); });
    });
    request.on("error", reject);
  });
}

async function checkForRequiredUpdate() {
  if (updateCheckStarted || !app.isPackaged || process.platform !== "win32") return;
  updateCheckStarted = true;
  try {
    const manifest = await getJson(VERSION_URL);
    const latest = manifest.windows;
    if (!latest || !latest.version || !latest.downloadUrl || !compareVersions(app.getVersion(), latest.version)) return;

    const choice = await dialog.showMessageBox(mainWindow, {
      type: "warning",
      title: "Update Required",
      message: "A Daily Quote update is required.",
      detail: "Installed version: " + app.getVersion() + "\nLatest version: " + latest.version + "\n\nYou must install the update before continuing.",
      buttons: ["Download and Install Update", "Exit"],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    });

    if (choice.response !== 0) {
      app.quit();
      return;
    }

    const installerPath = path.join(app.getPath("temp"), "Daily-Quote-Update.exe");
    await dialog.showMessageBox(mainWindow, {
      type: "info",
      title: "Downloading Update",
      message: "Daily Quote is downloading the required update. The installer will open when the download finishes."
    });
    await downloadInstaller(latest.downloadUrl, installerPath);
    spawn(installerPath, [], { detached: true, stdio: "ignore" }).unref();
    app.quit();
  } catch (error) {
    const choice = await dialog.showMessageBox(mainWindow, {
      type: "error",
      title: "Update Check Failed",
      message: "Daily Quote couldn't check for required updates.",
      detail: "Please check your internet connection and try again.\n\n" + error.message,
      buttons: ["Retry", "Exit"],
      defaultId: 0,
      cancelId: 1
    });
    updateCheckStarted = false;
    if (choice.response === 0) checkForRequiredUpdate();
    else app.quit();
  }
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 760,
    minWidth: 420,
    minHeight: 560,
    title: "Daily Quote",
    icon: process.platform === "win32" ? path.join(process.resourcesPath, "favicon.ico") : undefined,
    backgroundColor: "#f8f8f8",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  const menu = Menu.buildFromTemplate([
    {
      label: "File",
      submenu: [
        { label: "Refresh", accelerator: "Ctrl+R", click: () => mainWindow.reload() },
        { type: "separator" },
        { role: "quit" }
      ]
    },
    {
      label: "Help",
      submenu: [
        { label: "Open GitHub Repository", click: () => shell.openExternal("https://github.com/OG-Jaggman/Daily-Quote") },
        { label: "Open Daily Quote Website", click: () => shell.openExternal(WEBSITE_URL) }
      ]
    }
  ]);
  Menu.setApplicationMenu(menu);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url === WEBSITE_URL || url.startsWith(WEBSITE_URL + "/")) mainWindow.loadURL(url);
    else shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (url !== WEBSITE_URL && !url.startsWith(WEBSITE_URL + "/")) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  await mainWindow.loadURL(WEBSITE_URL);
  checkForRequiredUpdate();
}

app.whenReady().then(createWindow);
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
