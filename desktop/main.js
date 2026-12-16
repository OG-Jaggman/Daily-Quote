const { app, BrowserWindow, Menu, shell } = require("electron");
const path = require("node:path");

const WEBSITE_URL = "https://daily-quote.today";
let mainWindow;

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 760,
    minWidth: 420,
    minHeight: 560,
    title: "Daily Quote",
    icon: process.platform === "win32"
      ? path.join(process.resourcesPath, "favicon.ico")
      : undefined,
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
        {
          label: "Refresh",
          accelerator: "Ctrl+R",
          click: () => mainWindow.reload()
        },
        { type: "separator" },
        { role: "quit" }
      ]
    },
    {
      label: "Help",
      submenu: [
        {
          label: "Open GitHub Repository",
          click: () => shell.openExternal("https://github.com/OG-Jaggman/Daily-Quote")
        },
        {
          label: "Open Daily Quote Website",
          click: () => shell.openExternal(WEBSITE_URL)
        }
      ]
    }
  ]);

  Menu.setApplicationMenu(menu);

  // Keep Daily Quote pages inside the app, but open off-site links in the
  // user's normal browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(WEBSITE_URL)) {
      mainWindow.loadURL(url);
    } else {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (url !== WEBSITE_URL && !url.startsWith(WEBSITE_URL + "/")) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  await mainWindow.loadURL(WEBSITE_URL);
}

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
