"""Crea los datos de la cartera de ejemplo: una cartera ficticia de 10.000 €.

    python herramientas/crear_ejemplo.py

Escribe el catálogo y las carteras modelo en datos/, y la cartera en
ejemplo/cartera.csv (la que carga el botón "Probar con el ejemplo" de la web).
NAV.json tiene que existir ya: las compras se hacen al valor liquidativo real de
cada fecha, así que las participaciones y el coste medio cuadran con los precios.

La historia ficticia:
  · 02/01/2023  se invierten 9.000 € en ocho fondos indexados y de renta fija.
  · 03/06/2024  se añaden 500 € más al fondo global y 500 € a un fondo de
                tecnología nuevo. Total invertido: 10.000 €.

datos/fondos.csv y datos/carteras_modelo.csv sólo se escriben si no existen, para
no pisar un catálogo propio. Con --forzar se reescriben.
"""

import argparse
from pathlib import Path

import pandas as pd

RAIZ = Path(__file__).resolve().parent.parent
DATOS = RAIZ / "datos"

# isin, nombre, categoría. Las categorías son las del informe (ver LEEME.md).
CATALOGO = [
    ("FR0000989626", "Groupama Trésorerie IC", "Monetarios"),
    ("FR0010149120", "Carmignac Sécurité A EUR Acc", "Renta Fija corto plazo"),
    ("LU0034353002", "DWS Floating Rate Notes LC", "Renta Fija corto plazo"),
    ("ES0175437039", "Dunas Valor Prudente I FI", "Renta Fija corto plazo"),
    ("LU0113257694", "Schroder ISF Euro Corporate Bond A Acc EUR", "Renta Fija medio plazo"),
    ("IE00B18GC888", "Vanguard Global Bond Index Fund EUR Hedged Acc", "Renta Fija medio plazo"),
    ("IE00B03HD191", "Vanguard Global Stock Index Fund EUR Acc", "Renta variable global"),
    ("IE00BYX5NX33", "Fidelity MSCI World Index Fund P-Acc-EUR", "Renta variable global"),
    ("LU0996182563", "Amundi Index MSCI World AE-C", "Renta variable global"),
    ("IE00BD0NCM55", "iShares Developed World Index Fund (IE) D Acc EUR", "Renta variable global"),
    ("IE00B42W4L06", "Vanguard Global Small-Cap Index Fund EUR Acc", "Renta variable global pequeñas compañías"),
    ("IE0032126645", "Vanguard U.S. 500 Stock Index Fund EUR Acc", "Renta variable EEUU"),
    ("IE00BYX5MX67", "Fidelity S&P 500 Index Fund P-Acc-EUR", "Renta variable EEUU"),
    ("IE0031786696", "Vanguard Emerging Markets Stock Index Fund EUR Acc", "Renta variable emergentes"),
    ("LU1213836080", "Fidelity Funds Global Technology Fund A-Acc-EUR", "Renta variable tecnología"),
]

# Las compras: fecha -> {isin: euros}.
COMPRAS = {
    "2023-01-02": {
        "IE00B03HD191": 3000, "IE0032126645": 1000, "IE0031786696": 800, "IE00B42W4L06": 500,
        "IE00B18GC888": 1500, "LU0113257694": 800, "FR0010149120": 800, "LU0034353002": 600,
    },
    "2024-06-03": {"IE00B03HD191": 500, "LU1213836080": 500},
}

# Carteras modelo, en % (cada columna suma 100). Hechas con fondos indexados
# del catálogo y una regla fija de renta variable: sirven de vara de medir.
MODELOS = {
    "Conservadora (RV 20 %)": {"IE00B03HD191": 15, "IE0031786696": 5, "IE00B18GC888": 40, "LU0113257694": 20, "LU0034353002": 20},
    "Moderada (RV 40 %)":     {"IE00B03HD191": 30, "IE0031786696": 10, "IE00B18GC888": 35, "LU0113257694": 15, "LU0034353002": 10},
    "Equilibrada (RV 60 %)":  {"IE00B03HD191": 45, "IE0031786696": 15, "IE00B18GC888": 25, "LU0113257694": 15},
    "Agresiva (RV 80 %)":     {"IE00B03HD191": 60, "IE0031786696": 20, "IE00B18GC888": 20},
    "Indexada 100 % RV":      {"IE00B03HD191": 80, "IE0031786696": 20},
}


FORZAR = False


def escribir(df: pd.DataFrame, ruta: Path, proteger: bool = False) -> None:
    if proteger and ruta.exists() and not FORZAR:
        print(f"  {ruta.relative_to(RAIZ)}  ya existe: no se toca (--forzar para reescribirlo)")
        return
    ruta.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(ruta, sep=";", index=False, encoding="utf-8-sig")
    print(f"  {ruta.relative_to(RAIZ)}  ({len(df)} filas)")


def main() -> None:
    nav = pd.read_json(DATOS / "NAV.json", orient="records")
    nav = nav.drop(columns="_updated", errors="ignore").set_index("date")
    nav.index = pd.to_datetime(nav.index)
    nav = nav.sort_index()
    nombres = {i: n for i, n, _ in CATALOGO}

    print("Creando la cartera de ejemplo:")
    escribir(pd.DataFrame(CATALOGO, columns=["isin", "nombre_fondo", "categoria"]), DATOS / "fondos.csv", proteger=True)

    # Las compras, acumuladas fecha a fecha: participaciones y coste medio.
    posiciones = {}                                     # isin -> [participaciones, coste total]
    for fecha, compras in COMPRAS.items():
        for isin, euros in compras.items():
            vl = float(nav[isin].loc[:fecha].dropna().iloc[-1])
            p = posiciones.setdefault(isin, [0.0, 0.0])
            p[0] += euros / vl
            p[1] += euros
    cartera = pd.DataFrame(
        [(i, round(p, 4), round(c / p, 4), nombres[i]) for i, (p, c) in posiciones.items()],
        columns=["isin", "participaciones", "coste_medio", "nombre"],
    )
    escribir(cartera, RAIZ / "ejemplo" / "cartera.csv")

    filas = []
    for isin in sorted({i for m in MODELOS.values() for i in m}, key=list(nombres).index):
        filas.append({"isin": isin, "nombre": nombres[isin], **{m: w.get(isin) for m, w in MODELOS.items()}})
    escribir(pd.DataFrame(filas), DATOS / "carteras_modelo.csv", proteger=True)

    total = sum(c for _, c in posiciones.values())
    print(f"Invertido en total: {total:,.0f} €".replace(",", "."))


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Crea la cartera de ejemplo.")
    ap.add_argument("--forzar", action="store_true",
                    help="reescribe datos/fondos.csv y datos/carteras_modelo.csv aunque existan")
    FORZAR = ap.parse_args().forzar
    main()
