"""Genera el informe HTML de Investia.

Un único fichero autónomo: lleva dentro Plotly, los datos y la interfaz. Se abre
sin servidor, sin Python y sin conexión — también desde el móvil.

    python programa/informe.py                       -> Investia.html en la raíz del proyecto
    python programa/informe.py -s "D:/Drive/Investia" -> lo deja además en esa carpeta

Las cifras confidenciales salen cifradas con la contraseña de la variable de
entorno INVESTIA_PASSWORD (o la que se teclee, si se ejecuta a mano).
"""

import argparse
import getpass
import json
import os
import shutil
import sys
from datetime import datetime
from pathlib import Path

import plotly.offline

AQUI = Path(__file__).resolve().parent          # programa/
RAIZ = AQUI.parent                              # la raíz del proyecto: datos/ y el informe
sys.path.insert(0, str(AQUI / "src"))

import carga  # noqa: E402
import payload  # noqa: E402
import proteccion  # noqa: E402

SALIDA = "Investia.html"


def pedir_clave() -> str:
    """Antes de calcular nada: sin contraseña no se genera el informe."""
    clave = os.environ.get("INVESTIA_PASSWORD")
    if not clave and sys.stdin.isatty():
        clave = getpass.getpass("Contraseña del informe: ")
    if not clave:
        sys.exit("\nFalta la contraseña: define INVESTIA_PASSWORD (en GitHub, como secret).")
    # Al pegar una contraseña en un secret suele colarse un espacio o un salto de
    # línea al final, y entonces lo que se teclea nunca coincide con lo cifrado.
    limpia = clave.strip()
    if limpia != clave:
        print("AVISO · la contraseña llevaba espacios o saltos de línea al principio o al final: se han quitado.")
    print(f"Contraseña del informe: {len(limpia)} caracteres.")
    return limpia


def generar(clave: str, base: Path = RAIZ, destino: Path | None = None) -> Path:
    t0 = datetime.now()

    print("Cargando datos…")
    d = carga.cargar(base)

    print("Calculando (backtests, drawdowns, z-scores)…")
    P = payload.construir(d)

    print("Cifrando las cifras confidenciales…")
    proteccion.proteger(P, clave)

    print("Empaquetando…")
    plantilla = (AQUI / "web" / "plantilla.html").read_text(encoding="utf-8")
    app_js = (AQUI / "web" / "app.js").read_text(encoding="utf-8")
    plotly_js = plotly.offline.get_plotlyjs()

    # `</script>` dentro del JSON cerraría la etiqueta antes de tiempo.
    datos_json = json.dumps(P, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")

    html = (
        plantilla
        .replace("/*__PLOTLY__*/", plotly_js)
        .replace("/*__PAYLOAD__*/", datos_json)
        .replace("/*__APP__*/", app_js)
    )

    salida = base / SALIDA
    salida.write_text(html, encoding="utf-8")

    mb = salida.stat().st_size / 1024 / 1024
    seg = (datetime.now() - t0).total_seconds()
    print(f"\n{salida.name}  ·  {mb:.1f} MB  ·  {seg:.0f} s")
    print(f"  NAV del {P['meta']['actualizado'][:10]}  ·  {P['meta']['n_series']} series  ·  {P['meta']['n_fechas']} fechas")

    if destino:
        destino = Path(destino)
        destino.mkdir(parents=True, exist_ok=True)
        copia = destino / SALIDA
        shutil.copy2(salida, copia)
        print(f"  Copiado a {copia}")

    return salida


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Genera el informe HTML de Investia.")
    ap.add_argument("-s", "--sincronizar", metavar="CARPETA",
                    help="carpeta donde dejar además una copia (Drive, Syncthing…)")
    args = ap.parse_args()
    clave = pedir_clave()

    try:
        generar(clave, RAIZ, args.sincronizar)
    except carga.DatosNoDisponibles as e:
        sys.exit(f"\nNo se puede generar el informe: {e}")
