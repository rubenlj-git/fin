"""Crea la cartera de ejemplo: una historia ficticia de operaciones.

    python python/herramientas/crear_ejemplo.py

Escribe en ejemplo/:
  · operaciones.csv  las operaciones, la que carga el botón "Probar con la
                     cartera de ejemplo" y la "Plantilla de operaciones".
  · cartera.csv      las posiciones que quedan después, con su coste medio: la
                     "Plantilla de posiciones".

Es una cartera 80/20:
  · 80 % renta variable: el 80 % de ese tramo en el Vanguard Global Stock y el
    20 % en el Vanguard Emerging Markets (64 % y 16 % del total).
  · 20 % el resto: a partes iguales entre todos los fondos de las carteras
    modelo (config/carteras_modelo.csv) que no son renta variable —liquidez,
    monetarios, renta fija, mixtos y alternativos—.
Cada operación se hace al valor liquidativo real de su fecha, así que todo
cuadra con los precios de NAV.json.

La historia:
  · 02/01/2023  se invierten 10.000 € con esos pesos. Un fondo que aún no
                existía se compra el primer día que tiene precio.
  · 03/03/2025  traspaso de la mitad del BrightGate Global Income al Carmignac
                Credit (sale el 03/03 y entra el 05/03, como uno de verdad).
  · 02/06/2025  se aportan 1.000 € más al Vanguard Global Stock.
  · 02/02/2026  se retiran 500 € del Vanguard Global Stock.

    python python/herramientas/crear_ejemplo.py --importe 5000
"""

import argparse
import sys
from pathlib import Path

import pandas as pd

RAIZ = Path(__file__).resolve().parents[2]      # la carpeta del proyecto
CONFIG = RAIZ / "config"
DATOS = RAIZ / "datos"
sys.path.insert(0, str(RAIZ / "python" / "src"))

from lectura import leer_csv  # noqa: E402

FECHA_COMPRA = "2023-01-02"
LIQUIDEZ = "EUR"
GLOBAL = "IE00B03HD191"                       # Vanguard Global Stock
EMERGENTES = "IE0031786696"                   # Vanguard Emerging Markets
RENTA_VARIABLE, PARTE_EMERGENTES = 0.80, 0.20  # 80/20, y dentro del 80, 20 % emergentes
TRASPASO = ("LU0942882589", "LU1623762843")   # de BrightGate Global Income a Carmignac Credit
FECHAS_TRASPASO = ("2025-03-03", "2025-03-05")
APORTACION = ("2025-06-02", 1000)
RETIRADA = ("2026-02-02", 500)


def euros(x: float) -> str:
    return f"{x:.2f}".replace(".", ",")


def partes(x: float) -> str:
    return f"{x:.4f}".replace(".", ",")


def main(importe: float) -> None:
    nav = pd.read_json(DATOS / "NAV.json", orient="records")
    nav = nav.drop(columns="_updated", errors="ignore").set_index("date")
    nav.index = pd.to_datetime(nav.index)
    nav = nav.sort_index()
    nav[LIQUIDEZ] = 1.0

    catalogo = leer_csv(CONFIG / "fondos.csv", obligatorias=["isin"])
    nombres = dict(zip(catalogo["isin"], catalogo["nombre_fondo"]))
    nombres[LIQUIDEZ] = "Liquidez"

    categorias = dict(zip(catalogo["isin"], catalogo["categoria"].fillna("")))
    modelos = pd.read_csv(CONFIG / "carteras_modelo.csv", sep=";", encoding="utf-8-sig")
    # Todo lo que no es renta variable; la liquidez no está en el catálogo, pero cuenta.
    renta_fija = [i for i in modelos["isin"]
                  if i == LIQUIDEZ or (i in categorias and not str(categorias[i]).startswith("Renta variable"))]
    if not renta_fija:
        sys.exit("No hay fondos que no sean de renta variable en carteras_modelo.csv.")
    pesos = pd.Series({GLOBAL: RENTA_VARIABLE * (1 - PARTE_EMERGENTES), EMERGENTES: RENTA_VARIABLE * PARTE_EMERGENTES,
                       **{i: (1 - RENTA_VARIABLE) / len(renta_fija) for i in renta_fija}})

    def precio(isin: str, dia: str):
        """El último precio hasta ese día o, si el fondo es posterior, el primero que tiene."""
        s = nav[isin].dropna() if isin in nav else pd.Series(dtype=float)
        if s.empty:
            sys.exit(f"Sin precios en NAV.json: {isin}")
        antes = s.loc[:dia]
        return (antes.index[-1], float(antes.iloc[-1])) if len(antes) else (s.index[0], float(s.iloc[0]))

    # Las operaciones, con las cifras ya redondeadas como van al CSV: así la web,
    # al leerlo, llega exactamente a las mismas posiciones que cartera.csv.
    ops = []

    def op(dia, isin, tipo, euros_, vl):
        ops.append({"fecha": pd.Timestamp(dia), "isin": isin, "tipo": tipo,
                    "participaciones": round(euros_ / vl, 4), "importe": round(euros_, 2)})

    for isin, w in pesos.items():
        dia, vl = precio(isin, FECHA_COMPRA)
        # Comprado el día de la compra al último VL conocido o, si el fondo es posterior, su primer día.
        op(max(dia, pd.Timestamp(FECHA_COMPRA)), isin, "compra", importe * w, vl)

    if all(i in pesos.index for i in TRASPASO):
        origen, destino = TRASPASO
        tenidas = sum(o["participaciones"] for o in ops if o["isin"] == origen)
        _, vl = precio(origen, FECHAS_TRASPASO[0])
        sale = round(tenidas / 2, 4)
        ops.append({"fecha": pd.Timestamp(FECHAS_TRASPASO[0]), "isin": origen, "tipo": "traspaso_salida",
                    "participaciones": sale, "importe": round(sale * vl, 2)})
        _, vl2 = precio(destino, FECHAS_TRASPASO[1])
        op(FECHAS_TRASPASO[1], destino, "traspaso_entrada", ops[-1]["importe"], vl2)
    if GLOBAL in pesos.index:
        dia, vl = precio(GLOBAL, APORTACION[0]); op(APORTACION[0], GLOBAL, "compra", APORTACION[1], vl)
        dia, vl = precio(GLOBAL, RETIRADA[0]); op(RETIRADA[0], GLOBAL, "venta", RETIRADA[1], vl)

    orden = {"traspaso_salida": 0, "venta": 1, "compra": 2, "traspaso_entrada": 3}
    ops.sort(key=lambda o: (o["fecha"], orden[o["tipo"]]))

    # Las posiciones que quedan, con coste medio ponderado. El coste de lo que
    # sale en un traspaso pasa al fondo de destino (como en la web).
    pos, pool_coste, pool_importe = {}, 0.0, 0.0
    for o in ops:
        p = pos.setdefault(o["isin"], [0.0, 0.0])
        if o["tipo"] in ("compra", "traspaso_entrada"):
            coste = o["importe"]
            if o["tipo"] == "traspaso_entrada" and pool_importe > 0:
                k = min(1.0, o["importe"] / pool_importe)
                coste = pool_coste * k
                pool_coste -= coste
                pool_importe -= pool_importe * k
            p[0] += o["participaciones"]
            p[1] += coste
        else:
            coste = p[1] * min(1.0, o["participaciones"] / p[0])
            if o["tipo"] == "traspaso_salida":
                pool_coste += coste
                pool_importe += o["importe"]
            p[0] -= o["participaciones"]
            p[1] -= coste

    carpeta = RAIZ / "ejemplo"
    carpeta.mkdir(parents=True, exist_ok=True)
    lineas = ["fecha;isin;tipo;participaciones;importe;nombre"] + [
        f"{o['fecha']:%d/%m/%Y};{o['isin']};{o['tipo']};{partes(o['participaciones'])};{euros(o['importe'])};{nombres.get(o['isin'], '')}"
        for o in ops]
    (carpeta / "operaciones.csv").write_text("\n".join(lineas) + "\n", encoding="utf-8-sig")

    cartera = pd.DataFrame(
        [(i, round(n, 4), round(c / n, 4), nombres.get(i, "")) for i, (n, c) in pos.items() if n > 1e-6],
        columns=["isin", "participaciones", "coste_medio", "nombre"])
    cartera.to_csv(carpeta / "cartera.csv", sep=";", index=False, encoding="utf-8-sig")

    aportado = sum(o["importe"] for o in ops if o["tipo"] == "compra")
    retirado = sum(o["importe"] for o in ops if o["tipo"] == "venta")
    print(f"ejemplo/operaciones.csv  ·  {len(ops)} operaciones  ·  80/20 con {len(renta_fija)} fondos en el 20 %")
    print(f"ejemplo/cartera.csv      ·  {len(cartera)} posiciones")
    print(f"Aportado {aportado:,.0f} €  ·  retirado {retirado:,.0f} €".replace(",", "."))


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Crea la cartera de ejemplo.")
    ap.add_argument("--importe", type=float, default=10000, help="euros de la primera inversión (por defecto 10.000)")
    a = ap.parse_args()
    main(a.importe)
