const { app, BrowserWindow, Menu, shell } = require('electron');

const URLS = {
  admin: 'https://vipyemen1.github.io/ViPYemen/admin.html',
  platform: 'https://vi-p-yemen.vercel.app/',
};

function createWindow(url = URLS.admin) {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    autoHideMenuBar: false,
    title: 'ViP Yemen',
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:\/\//i.test(target)) shell.openExternal(target);
    return { action: 'deny' };
  });
  win.loadURL(url);
  return win;
}

function buildMenu(win) {
  const template = [
    {
      label: 'ViP Yemen',
      submenu: [
        { label: 'لوحة التحكم', click: () => win.loadURL(URLS.admin) },
        { label: 'المنصة', click: () => win.loadURL(URLS.platform) },
        { label: 'تحديث', role: 'reload' },
        { label: 'تكبير', role: 'zoomIn' },
        { label: 'تصغير', role: 'zoomOut' },
        { type: 'separator' },
        { label: 'خروج', role: 'quit' },
      ],
    },
    { label: 'تحرير', submenu: [{ label: 'نسخ', role: 'copy' }, { label: 'لصق', role: 'paste' }, { label: 'تحديد الكل', role: 'selectAll' }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(() => {
  const win = createWindow();
  buildMenu(win);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const w = createWindow();
      buildMenu(w);
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
