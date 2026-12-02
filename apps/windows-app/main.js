const { app, BrowserWindow } = require('electron');
function createWindow() {
  const win = new BrowserWindow({ width: 1280, height: 800, autoHideMenuBar: true });
  win.loadURL('https://vipyemen1.github.io/ViPYemen/admin.html');
}
app.whenReady().then(createWindow);
