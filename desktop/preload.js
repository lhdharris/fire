// Tells the page it runs inside the desktop app, and on which system.
const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('fireDesktop', { platform: process.platform });
