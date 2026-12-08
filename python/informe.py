"""Genera la web: el catálogo, sus precios y la interfaz.

Lleva dentro Plotly, los datos y la aplicación. Se abre sin servidor, sin Python
y sin conexión — también desde el móvil. No lleva la cartera de nadie: cada
usuario sube la suya con el botón "Subir cartera" y se calcula en su navegador,
sin salir de él.

Desde la carpeta del proyecto:

    python python/informe.py                         -> salida/Finanzas.html
    python python/informe.py -s "D:/Drive/Informes"  -> lo deja además en esa carpeta
    python python/informe.py -w salida/publicar      -> versión para publicar: index.html,
                                                        datos.js y plotly.min.js en salida/publicar/

La versión para publicar separa Plotly y los datos del HTML: el navegador los
guarda en caché y el servidor (GitHub Pages) los manda comprimidos, así que con
un catálogo grande la web pesa varias veces menos.

La configuración (catálogo, carteras modelo, ajustes) se lee de config/ y los
precios de datos/: el LEEME.md explica cada fichero. La interfaz está en web/:
plantilla.html, estilos.css y los trozos de web/js/, que se unen en orden de
nombre (01-…, 02-…) en un solo script.
"""

import argparse
import json
import shutil
import sys
from datetime import datetime
from html import escape
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent   # la carpeta del proyecto: config/, datos/, web/…
sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))

try:
    import plotly.offline
except ImportError:
    sys.exit("Falta instalar las librerías. Ejecuta:  pip install -r requirements.txt")

import carga  # noqa: E402
import payload  # noqa: E402

SALIDA = Path("salida") / "Finanzas.html"
ETIQUETA_PLOTLY = "<script>/*__PLOTLY__*/</script>"
ETIQUETA_DATOS = "<script>const D = /*__PAYLOAD__*/;</script>"


def actualizado(iso: str) -> str:
    """«Actualizado 08/12/2026, 17:22» en hora de Madrid, como lo escribe la web."""
    try:
        from zoneinfo import ZoneInfo
        hora = datetime.fromisoformat(str(iso).replace("Z", "+00:00"))
        if hora.tzinfo is not None:
            hora = hora.astimezone(ZoneInfo("Europe/Madrid"))
        return "Actualizado " + hora.strftime("%d/%m/%Y, %H:%M")
    except Exception:
        return ""                      # la web la escribe al cargar


def publicar_web(plantilla: str, plotly_js: str, datos_json: str, generado: str, carpeta: Path) -> None:
    """index.html con Plotly y los datos en ficheros aparte."""
    carpeta = Path(carpeta)
    carpeta.mkdir(parents=True, exist_ok=True)
    v = generado.replace(" ", "T").replace(":", "")            # para que el navegador no use datos viejos
    for etiqueta in (ETIQUETA_PLOTLY, ETIQUETA_DATOS):
        if etiqueta not in plantilla:
            sys.exit(f"La plantilla ha cambiado: no encuentro {etiqueta}")
    html = (
        plantilla
        .replace(ETIQUETA_PLOTLY, '<script src="plotly.min.js"></script>')
        .replace(ETIQUETA_DATOS, f'<script src="datos.js?v={v}"></script>')
    )
    (carpeta / "index.html").write_text(html, encoding="utf-8")
    (carpeta / "datos.js").write_text("const D = " + datos_json + ";", encoding="utf-8")
    (carpeta / "plotly.min.js").write_text(plotly_js, encoding="utf-8")
    (carpeta / ".nojekyll").touch()
    tam = sum(f.stat().st_size for f in carpeta.iterdir() if f.is_file()) / 1024 / 1024
    print(f"  Web para publicar en {carpeta}  ·  {tam:.1f} MB sin comprimir")


def generar(base: Path = RAIZ, destino: Path | None = None, web: Path | None = None) -> Path:
    t0 = datetime.now()

    print("Cargando datos…")
    d = carga.cargar(base)

    print("Calculando (backtests, drawdowns, z-scores)…")
    P = payload.construir(d)

    print("Empaquetando…")
    plantilla = (RAIZ / "web" / "plantilla.html").read_text(encoding="utf-8")
    estilos = (RAIZ / "web" / "estilos.css").read_text(encoding="utf-8")
    trozos = sorted((RAIZ / "web" / "js").glob("*.js"))
    if not trozos:
        sys.exit("No encuentro la aplicación: faltan los ficheros de web/js/.")
    # Todos los trozos forman una sola función: se unen tal cual, en orden.
    app_js = "".join(t.read_text(encoding="utf-8") for t in trozos)
    plotly_js = plotly.offline.get_plotlyjs()

    # `</script>` dentro del JSON cerraría la etiqueta antes de tiempo.
    datos_json = json.dumps(P, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")

    for marca in ("__TITULO__", "__ACTUALIZADO__"):
        if marca not in plantilla:
            sys.exit(f"La plantilla ha cambiado: no encuentro {marca}")
    # El título y la fecha van ya escritos: se ven antes de que lleguen los datos.
    plantilla = (plantilla
                 .replace("__TITULO__", escape(P["config"]["titulo"]))
                 .replace("__ACTUALIZADO__", escape(actualizado(P["meta"]["actualizado"])))
                 .replace("/*__CSS__*/", estilos.rstrip("\n"))
                 .replace("/*__APP__*/", app_js))
    html = plantilla.replace("/*__PLOTLY__*/", plotly_js).replace("/*__PAYLOAD__*/", datos_json)

    salida = base / SALIDA
    salida.parent.mkdir(parents=True, exist_ok=True)
    salida.write_text(html, encoding="utf-8")

    mb = salida.stat().st_size / 1024 / 1024
    seg = (datetime.now() - t0).total_seconds()
    print(f"\n{salida.relative_to(base).as_posix()}  ·  {mb:.1f} MB  ·  {seg:.0f} s")
    print(f"  Precios hasta el {P['meta']['ultimo_vl']}  ·  {P['meta']['n_series']} series  ·  {P['meta']['n_fechas']} fechas")

    if web:
        publicar_web(plantilla, plotly_js, datos_json, P["meta"]["generado"], web)

    if destino:
        destino = Path(destino)
        destino.mkdir(parents=True, exist_ok=True)
        copia = destino / SALIDA.name
        shutil.copy2(salida, copia)
        print(f"  Copiado a {copia}")

    return salida


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Genera la web con el catálogo y sus precios.")
    ap.add_argument("-s", "--sincronizar", metavar="CARPETA",
                    help="carpeta donde dejar además una copia (Drive, Syncthing…)")
    ap.add_argument("-w", "--web", metavar="CARPETA",
                    help="carpeta donde dejar la versión para publicar (index.html + datos.js + plotly.min.js)")
    args = ap.parse_args()
    try:
        generar(RAIZ, args.sincronizar, args.web)
    except carga.DatosNoDisponibles as e:
        sys.exit(f"\nNo se puede generar la web: {e}")
