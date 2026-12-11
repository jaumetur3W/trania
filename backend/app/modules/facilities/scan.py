"""Alta de máquinas escaneando el QR del fabricante.

El QR de una máquina casi siempre es un enlace a la página del fabricante (vídeos, instrucciones). Aquí se lee esa
página y se propone una ficha (nombre, marca, tipo, nº de serie) que el administrador revisa y corrige antes de guardar.

Seguridad: la URL la controla quien escanea, así que el servidor NO puede ir a donde le pidan (SSRF). Solo http(s) a los
puertos 80/443, solo direcciones IP públicas (se comprueba la IP resuelta de cada salto de redirección y la conexión se
fija a esa IP, así que un DNS que cambie de respuesta no sirve), con límite de tamaño y de tiempo.
"""
import ipaddress
import json
import re
import socket
import unicodedata
from html.parser import HTMLParser
from urllib.parse import parse_qsl, unquote, urljoin, urlsplit

import httpx

MAX_BYTES = 400_000
MAX_REDIRECTS = 4
TIMEOUT = httpx.Timeout(5.0, connect=3.0)
USER_AGENT = "TraniaBot/1.0 (alta de equipos por QR)"
_PORTS = {None, 80, 443}
_DENIED_SCHEMES = re.compile(r"^(javascript|data|file|ftp|tel|mailto|sms|wifi|geo|vbscript|blob):", re.I)
_BARE_DOMAIN = re.compile(r"^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(/\S*)?$", re.I)

# Dominio del fabricante -> marca. Se compara con el dominio y sus subdominios.
BRANDS = {
    "technogym.com": "Technogym", "lifefitness.com": "Life Fitness", "precor.com": "Precor",
    "matrixfitness.com": "Matrix", "hammerstrength.com": "Hammer Strength", "panattasport.com": "Panatta",
    "gymleco.com": "Gymleco", "nautilus.com": "Nautilus", "cybexintl.com": "Cybex", "stairmaster.com": "StairMaster",
    "johnsonhealthtech.com": "Johnson Health Tech", "bhfitness.com": "BH Fitness", "kettler.net": "Kettler",
    "sportsartfitness.com": "Sports Art", "hoistfitness.com": "Hoist", "startrac.com": "Star Trac", "gym80.de": "gym80",
    "eleiko.com": "Eleiko", "roguefitness.com": "Rogue", "pulsefitness.com": "Pulse Fitness", "keiser.com": "Keiser",
    "atlantisstrength.com": "Atlantis", "concept2.com": "Concept2", "wattbike.com": "Wattbike",
    "salter.es": "Salter", "nohrd.com": "Nohrd", "tecnogym.com": "Technogym", "lifefitness.es": "Life Fitness",
    "matrixfitness.es": "Matrix", "technogym.es": "Technogym",
}

_CATEGORY_RULES = (
    ("pulley", r"\b(cable|cables|pulley|polea|poleas|crossover|pulldown|jalon|lat)\b"),
    ("dumbbell", r"\b(dumbbell|dumbbells|mancuerna|mancuernas)\b"),
    ("barbell", r"\b(barbell|barra|barras|olympic|olimpica|olimpico)\b"),
    ("bench", r"\b(bench|banco|bancos)\b"),
    ("machine", r"\b(machine|maquina|press|curl|extension|treadmill|cinta|bike|bicicleta|eliptica|elliptical|"
                r"rower|remo|smith|leg|chest|pec|shoulder|row|fly|abductor|aductor|crunch|cross trainer|stepper)\b"),
)
_GENERIC_SEGMENTS = {
    "qr", "p", "product", "products", "producto", "productos", "machine", "machines", "equipment", "es", "en", "scan",
    "view", "index", "html", "htm", "php", "m", "app", "go", "r", "s", "item", "detail", "details", "support",
    "manual", "manuals", "video", "videos", "how", "to", "use", "guide", "instructions", "instrucciones",
}
_SERIAL_KEYS = {"serial", "serialnumber", "serial_number", "sn", "s_n", "sno"}
_SERIAL_OK = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/\- ]{2,79}$")
_TITLE_SEP = re.compile(r"\s+[|\-–—·•]\s+")


class ScanError(Exception):
    """Contenido del QR que no se puede usar (se muestra tal cual al administrador)."""


class _Blocked(Exception):
    """El servidor se niega a pedir esa dirección (no es pública / no es http(s))."""


# --------------------------------------------------------------------------------------------- red segura


def _public_ips(host: str, port: int | None) -> list[str]:
    try:
        infos = socket.getaddrinfo(host, port or 443, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise _Blocked("el dominio no existe") from exc
    ips: list[str] = []
    for info in infos:
        ip = ipaddress.ip_address(info[4][0].split("%")[0])
        ip = getattr(ip, "ipv4_mapped", None) or ip
        if not ip.is_global:
            raise _Blocked("la dirección no es pública")
        if str(ip) not in ips:
            ips.append(str(ip))
    if not ips:
        raise _Blocked("el dominio no tiene dirección")
    return ips


def check_url(url: str) -> tuple[str, int | None]:
    """Valida esquema, puerto y destino. Devuelve (host, puerto). Lanza _Blocked si no es seguro pedirla."""
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https"):
        raise _Blocked("solo se admiten enlaces http(s)")
    if parts.username or parts.password or not parts.hostname:
        raise _Blocked("enlace no válido")
    try:
        port = parts.port
    except ValueError as exc:
        raise _Blocked("puerto no válido") from exc
    if port not in _PORTS:
        raise _Blocked("puerto no permitido")
    _public_ips(parts.hostname, port)
    return parts.hostname, port


def fetch_page(url: str) -> tuple[str, str | None]:
    """Descarga el HTML. Devuelve (url final, html) o (url, None) si no se pudo/ debió leer. Nunca lanza."""
    current = url
    try:
        with httpx.Client(timeout=TIMEOUT, follow_redirects=False, trust_env=False) as client:
            for _ in range(MAX_REDIRECTS + 1):
                parts = urlsplit(current)
                host = parts.hostname or ""
                ip = _public_ips(host, parts.port)[0]
                if parts.scheme not in ("http", "https") or parts.port not in _PORTS or parts.username:
                    raise _Blocked("enlace no permitido")
                netloc = f"[{ip}]" if ":" in ip else ip
                if parts.port:
                    netloc += f":{parts.port}"
                pinned = parts._replace(netloc=netloc).geturl()  # conecta a la IP ya comprobada
                with client.stream(
                    "GET", pinned,
                    headers={"Host": parts.netloc, "User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml"},
                    extensions={"sni_hostname": host},
                ) as resp:
                    if resp.status_code in (301, 302, 303, 307, 308) and resp.headers.get("location"):
                        current = urljoin(current, resp.headers["location"])
                        continue
                    if resp.status_code != 200:
                        return current, None
                    ctype = resp.headers.get("content-type", "").lower()
                    if "html" not in ctype and "xml" not in ctype:
                        return current, None
                    body = b""
                    for chunk in resp.iter_bytes():
                        body += chunk
                        if len(body) >= MAX_BYTES:
                            break
                    return current, body[:MAX_BYTES].decode(resp.encoding or "utf-8", errors="replace")
    except (_Blocked, httpx.HTTPError, ValueError, OSError):
        return current, None
    return current, None  # demasiadas redirecciones


# ------------------------------------------------------------------------------------------- lectura HTML


class _Head(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.meta: dict[str, str] = {}
        self.title = ""
        self.jsonld: list[str] = []
        self._in_title = False
        self._in_ld = False
        self._ld_buf: list[str] = []

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or "") for k, v in attrs}
        if tag == "title":
            self._in_title = True
        elif tag == "meta":
            key = (a.get("property") or a.get("name") or "").lower()
            if key and a.get("content") and key not in self.meta:
                self.meta[key] = a["content"].strip()
        elif tag == "script" and "ld+json" in a.get("type", "").lower():
            self._in_ld, self._ld_buf = True, []

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False
        elif tag == "script" and self._in_ld:
            self._in_ld = False
            self.jsonld.append("".join(self._ld_buf))

    def handle_data(self, data):
        if self._in_title and len(self.title) < 300:
            self.title += data
        elif self._in_ld:
            self._ld_buf.append(data)


def _products(node) -> list[dict]:
    """Objetos JSON-LD de tipo Product (a cualquier profundidad / dentro de @graph)."""
    found: list[dict] = []
    if isinstance(node, list):
        for item in node:
            found += _products(item)
    elif isinstance(node, dict):
        kind = node.get("@type")
        kinds = kind if isinstance(kind, list) else [kind]
        if "Product" in kinds:
            found.append(node)
        for value in node.get("@graph", []) if isinstance(node.get("@graph"), list) else []:
            found += _products(value)
    return found


def _jsonld_product(blobs: list[str]) -> dict:
    for blob in blobs:
        try:
            data = json.loads(blob)
        except ValueError:
            continue
        products = _products(data)
        if products:
            return products[0]
    return {}


def _text(value) -> str | None:
    if isinstance(value, dict):
        value = value.get("name")
    if isinstance(value, str) and value.strip():
        return re.sub(r"\s+", " ", value).strip()
    return None


# ------------------------------------------------------------------------------------------------ heurística


def _fold(text: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", text.lower()) if not unicodedata.combining(c))


def brand_from_host(host: str) -> str | None:
    host = host.lower().removeprefix("www.")
    for domain, brand in BRANDS.items():
        if host == domain or host.endswith("." + domain):
            return brand
    return None


def normalize_content(content: str) -> str | None:
    """Devuelve la URL http(s) del QR, o None si es texto libre. Lanza ScanError si es un esquema no usable."""
    text = content.strip()
    if re.match(r"^https?://", text, re.I):
        return text
    if _DENIED_SCHEMES.match(text):
        raise ScanError("Este QR no es un enlace de máquina (solo se admiten enlaces web).")
    if _BARE_DOMAIN.match(text):
        return "https://" + text
    return None


def _slug_name(url: str) -> str | None:
    for segment in reversed([s for s in urlsplit(url).path.split("/") if s]):
        seg = unquote(segment).rsplit(".", 1)[0] if "." in segment[-6:] else unquote(segment)
        words = [w for w in re.split(r"[-_+\s]+", seg) if w]
        words = [w for w in words if not (w.isdigit() or re.fullmatch(r"[0-9a-f]{8,}", w, re.I))]
        if not words or all(w.lower() in _GENERIC_SEGMENTS for w in words):
            continue
        if not any(len(w) >= 3 and w.isalpha() for w in words):
            continue
        name = " ".join(words)
        return (name[0].upper() + name[1:])[:150]
    return None


def _clean_title(title: str, brand: str | None, site: str | None, host: str) -> str | None:
    host_word = host.removeprefix("www.").split(".")[0].lower()
    drop = {_fold(x) for x in (brand, site, host_word) if x}
    kept = []
    for part in _TITLE_SEP.split(re.sub(r"\s+", " ", title).strip()):
        folded = _fold(part).strip()
        if folded and folded not in drop and host.removeprefix("www.").lower() not in folded:
            kept.append(part.strip())
    return (kept[0] if kept else None) and kept[0][:150]


def _category(*texts: str | None) -> tuple[str, str]:
    haystack = _fold(" ".join(t for t in texts if t))
    haystack = re.sub(r"[-_/+]", " ", haystack)
    for category, pattern in _CATEGORY_RULES:
        if re.search(pattern, haystack):
            return category, "medium"
    return "machine", "low"


def _serial(url: str, product: dict) -> str | None:
    for key, value in parse_qsl(urlsplit(url).query):
        if key.lower() in _SERIAL_KEYS and _SERIAL_OK.match(value.strip()):
            return value.strip()
    raw = product.get("serialNumber")
    return raw.strip() if isinstance(raw, str) and _SERIAL_OK.match(raw.strip()) else None


def analyze(scanned: str, html: str | None, final_url: str | None = None) -> dict:
    """Propone los datos de la ficha a partir del enlace (y de la página, si se pudo leer). Función pura."""
    url = normalize_content(scanned)
    if url is None:  # texto libre en el QR: se ofrece tal cual como nombre
        text = re.sub(r"\s+", " ", scanned).strip()[:150]
        return {"info_url": None, "name": text, "brand": None, "category": _category(text)[0], "serial_number": None,
                "notes": None, "confidence": {"name": "low", "category": "low"},
                "warnings": ["El QR no contiene un enlace: se ha usado su texto como nombre."]}

    page = urlsplit(final_url or url)
    host = (urlsplit(url).hostname or page.hostname or "")
    head = _Head()
    if html:
        head.feed(html)
        head.close()
    product = _jsonld_product(head.jsonld) if html else {}
    meta = head.meta

    brand = brand_from_host(host) or brand_from_host(page.hostname or "")
    brand_conf = "high"
    if not brand:
        brand = _text(product.get("brand")) or meta.get("og:site_name")
        brand_conf = "medium"
        if brand:
            brand = brand[:80]
    site = meta.get("og:site_name")

    name, name_conf = None, "low"
    if (n := _text(product.get("name"))):
        name, name_conf = n[:150], "high"
    else:
        for raw in (meta.get("og:title"), meta.get("twitter:title"), re.sub(r"\s+", " ", head.title).strip()):
            if raw and (n := _clean_title(raw, brand, site, host)):
                name, name_conf = n, "medium"
                break
    slug = _slug_name(final_url or url) or _slug_name(url)
    if not name and slug:
        name = slug
    category, cat_conf = _category(name, slug, meta.get("og:title"))  # antes del nombre de relleno
    if not name:
        name = f"Máquina {brand}" if brand else "Máquina nueva"

    description = meta.get("og:description") or meta.get("description")
    warnings = [] if html else ["No se pudo leer la página del fabricante: revisa los datos antes de guardar."]
    serial = _serial(url, product) or _serial(final_url or url, product)
    return {
        "info_url": url[:500],
        "name": name,
        "brand": brand,
        "category": category,
        "serial_number": serial,
        "notes": re.sub(r"\s+", " ", description).strip()[:300] if description else None,
        "confidence": {k: v for k, v in {"name": name_conf, "brand": brand_conf if brand else None,
                                         "category": cat_conf, "serial_number": "medium" if serial else None}.items() if v},
        "warnings": warnings,
    }


def scan(content: str) -> dict:
    """Interpreta el QR: valida, lee la página del fabricante si procede y devuelve la propuesta de ficha."""
    url = normalize_content(content)
    html, final = None, None
    if url:
        try:
            check_url(url)
        except _Blocked as exc:
            raise ScanError(f"No se puede leer ese enlace: {exc}.") from exc
        final, html = fetch_page(url)
    result = analyze(content, html, final)
    result["source"] = content.strip()[:2000]
    result["fetched"] = html is not None
    return result
