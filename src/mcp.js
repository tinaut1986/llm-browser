#!/usr/bin/env node
// Puente MCP (stdio) → API local del navegador. Si el navegador no está abierto, lo lanza.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { z } = require('zod');

const CFG = path.join(os.homedir(), '.llm-browser', 'api.json');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const readCfg = () => { try { return JSON.parse(fs.readFileSync(CFG, 'utf8')); } catch { return null; } };

async function post(cfg, tool, args) {
  const r = await fetch(`http://127.0.0.1:${cfg.port}/`, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + cfg.token, 'content-type': 'application/json' },
    body: JSON.stringify({ tool, args }),
  });
  return r.json();
}

async function ensureRunning() {
  let cfg = readCfg();
  if (cfg) { try { await post(cfg, 'tabs', {}); return cfg; } catch {} }
  // Instalada, este script corre con el propio ejecutable como Node (ELECTRON_RUN_AS_NODE) y el
  // navegador es ese mismo ejecutable sin la variable. En desarrollo, el binario de node_modules.
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const [cmd, args] = process.versions.electron
    ? [process.execPath, []]
    : [require('electron'), [path.join(__dirname, '..')]];
  if (process.platform === 'linux') args.push('--no-sandbox');
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore', env });
  child.unref();
  for (let i = 0; i < 60; i++) {
    await sleep(500);
    cfg = readCfg();
    if (cfg) { try { await post(cfg, 'tabs', {}); return cfg; } catch {} }
  }
  throw new Error('No se pudo iniciar LLM Browser');
}

async function run(tool, args) {
  try {
    const cfg = await ensureRunning();
    const r = await post(cfg, tool, args);
    if (!r.ok) return { isError: true, content: [{ type: 'text', text: r.error }] };
    if (r.image) return { content: [{ type: 'image', data: r.image, mimeType: r.mime }] };
    return { content: [{ type: 'text', text: r.text ?? 'ok' }] };
  } catch (e) {
    return { isError: true, content: [{ type: 'text', text: String(e.message || e) }] };
  }
}

const server = new McpServer({ name: 'llm-browser', version: require('../package.json').version });
const def = (name, description, shape = {}) => server.tool(name, description, shape, args => run(name, args));

def('read_page', 'Devuelve el contenido visible de la pestaña activa como texto; los elementos interactivos llevan un [ref] que se usa en click/type/scroll/select_option. Úsalo antes de interactuar.', { viewport_only: z.boolean().optional().describe('Solo lo visible en pantalla') });
def('get_text', 'Texto plano completo de la página (innerText).');
def('screenshot', 'Captura de pantalla de la pestaña activa.');
def('tabs', 'Lista las pestañas abiertas.');
def('select_tab', 'Cambia de pestaña.', { id: z.number() });
def('console_logs', 'Mensajes de consola de la pestaña activa.', { clear: z.boolean().optional() });
def('navigate', 'Navega la pestaña activa a una URL (o busca con el buscador elegido en la barra si no es una URL).', { url: z.string() });
def('back', 'Atrás en el historial.');
def('forward', 'Adelante en el historial.');
def('reload', 'Recarga la página.');
def('new_tab', 'Abre una pestaña nueva.', { url: z.string().optional() });
def('close_tab', 'Cierra una pestaña.', { id: z.number() });
def('click', 'Clic con ratón real (el círculo del ratón virtual se mueve y pulsa). Usa ref (de read_page) o coordenadas x,y en píxeles de la captura.', { ref: z.number().optional(), x: z.number().optional(), y: z.number().optional(), button: z.enum(['left', 'right', 'middle']).optional(), double: z.boolean().optional() });
def('mouse_move', 'Mueve el ratón virtual (círculo rojo visible en la página) a x,y en píxeles de la captura; dispara hover/menús desplegables.', { x: z.number(), y: z.number() });
def('drag', 'Arrastra con el botón izquierdo de (x1,y1) a (x2,y2): sliders, mapas, arrastrar y soltar (también el drag & drop HTML5 nativo, p. ej. reordenar listas o canales).', { x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number() });
def('wheel', 'Rueda del ratón en x,y (dy positivo = abajo). Sirve para paneles con scroll propio, mapas con zoom, etc.', { x: z.number(), y: z.number(), dy: z.number().optional(), dx: z.number().optional() });
def('type', 'Escribe texto en el elemento indicado (o el enfocado). clear borra antes; submit pulsa Enter después.', { text: z.string(), ref: z.number().optional(), clear: z.boolean().optional(), submit: z.boolean().optional() });
def('press_key', 'Pulsa una tecla (Enter, Tab, Escape, Backspace, ArrowDown, PageDown, a, ...).', { key: z.string(), modifiers: z.array(z.enum(['shift', 'control', 'alt', 'meta'])).optional() });
def('scroll', 'Desplaza la página (o el elemento ref) dy/dx píxeles; dy positivo = hacia abajo.', { dy: z.number().optional(), dx: z.number().optional(), ref: z.number().optional() });
def('select_option', 'Elige una opción de un <select> por valor o texto.', { ref: z.number(), value: z.string() });
def('upload_file', 'Sube imágenes del disco a la página sin abrir el diálogo de archivos. Indica ref o x,y del botón o campo de adjuntar (con drop: true, de la zona donde soltarlas); sin ellos usa el único campo de archivo de la página.', { paths: z.array(z.string()).min(1).describe('Rutas absolutas de las imágenes'), site: z.string().describe('Dominio de la página activa que recibirá los archivos, p. ej. wiki.example.com'), ref: z.number().optional(), x: z.number().optional(), y: z.number().optional(), drop: z.boolean().optional() });
def('keep_active', 'Mantiene la página activa aunque la ventana del navegador esté tapada o en segundo plano (si no, Chromium retiene o pierde los clics y teclas). Úsalo si una acción avisa de que la página está oculta. Reinicia el navegador reabriendo las pestañas (la sesión se conserva). enabled:false lo desactiva.', { enabled: z.boolean().optional() });
def('user_agent', 'Muestra o cambia el user agent que ven las páginas. Sin mode solo informa. mode: browser (el de LLM Browser, con llm-browser/Electron), chrome (el mismo sin esas marcas, para webs que rechazan Electron como WhatsApp Web) o custom (texto en value). Se guarda en los ajustes; las páginas abiertas lo usan al recargar.', { mode: z.enum(['browser', 'chrome', 'custom']).optional(), value: z.string().optional().describe('User agent para mode custom') });
def('evaluate', 'Ejecuta JavaScript en la página y devuelve el resultado.', { code: z.string() });

server.connect(new StdioServerTransport());
