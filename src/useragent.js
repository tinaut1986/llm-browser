// Agente de usuario que ven las páginas (Ajustes -> Agente de usuario, o la herramienta user_agent).
// 'browser': el de Electron tal cual, que incluye llm-browser/x.y.z y Electron/x.y.z.
// 'chrome': el mismo sin esas dos marcas; algunas webs (WhatsApp Web...) rechazan Electron aunque sea Chromium moderno.
// 'custom': el texto que elija el usuario o el modelo.
const MODES = ['browser', 'chrome', 'custom'];

const chromeLike = ua => String(ua).replace(/\s+(?:llm-browser|Electron)\/\S+/gi, '').trim();

// Valor que se aplica a la sesión. Un modo desconocido o un 'custom' vacío vuelven al del navegador.
function resolve(mode, custom, base) {
  if (mode === 'chrome') return chromeLike(base);
  if (mode === 'custom' && typeof custom === 'string' && custom.trim()) return custom.trim();
  return base;
}

// Lo que pide la herramienta o el menú, validado: { mode, custom }.
function normalize(mode, value) {
  if (!MODES.includes(mode)) throw new Error(`Modo de user agent desconocido: ${mode} (usa ${MODES.join(', ')})`);
  if (mode !== 'custom') return { mode };
  const custom = String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
  if (!custom) throw new Error('El modo custom necesita el texto del user agent en value');
  if (custom.length > 512) throw new Error('User agent demasiado largo (máximo 512 caracteres)');
  return { mode, custom };
}

module.exports = { MODES, chromeLike, resolve, normalize };
