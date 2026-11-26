// Resolución de rutas del protocolo trania:// → carpeta con el build del panel admin.
// Aislado de Electron para poder probarlo con `node --test`.
const path = require("node:path");

const SCHEME = "trania";
const HOST = "admin";

/**
 * Devuelve la ruta de fichero a servir para una URL trania://admin/<ruta>, o null si es inválida.
 * Rutas sin extensión (las de la SPA: /members, /payments…) devuelven index.html.
 */
function resolveAsset(rootDir, requestUrl) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  if (url.protocol !== `${SCHEME}:` || url.hostname !== HOST) return null;
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch { return null; }
  if (pathname.includes("\0")) return null;
  const root = path.resolve(rootDir);
  const target = path.resolve(root, "." + path.posix.normalize("/" + pathname));
  if (target !== root && !target.startsWith(root + path.sep)) return null; // path traversal
  return path.extname(target) ? target : path.join(root, "index.html");
}

module.exports = { SCHEME, HOST, resolveAsset };
