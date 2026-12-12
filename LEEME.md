# Finanzas — web de análisis de fondos y carteras

[Guía de la vista móvil, comparación por parejas, catálogo y pruebas](MOVIL.md)

[Guía A–D de navegación, listas, comparaciones y simulación](GUIA-FUNCIONES.md)

Genera **un solo fichero HTML** con un catálogo de activos y sus precios:
análisis de cada uno frente a su categoría, últimos valores liquidativos,
carteras modelo y un simulador. Se abre sin internet, también en el móvil, y
se puede publicar tal cual en GitHub Pages.

La web **no lleva la cartera de nadie**. Cada persona pulsa **«Subir cartera»**,
elige un CSV con sus posiciones y la web la calcula **en su navegador**: el
fichero no se envía a ningún sitio. Se recuerda en ese navegador para la
próxima vez, y el botón «Quitar» la borra.

Sirve para **cualquier activo con un precio diario**: fondos, ETF, acciones,
cripto, oro… en euros o en otra moneda.

---

## Empezar en 3 pasos

1. **Instala Python 3.10 o superior** y las librerías:

   ```
   pip install -r requirements.txt
   ```

2. **Pon el catálogo en `config/` y los precios en `datos/`** (abajo se
   explica cada fichero). La carpeta ya trae un catálogo de unos 340 activos.

3. **Genera la web:**

   ```
   python python/informe.py
   ```

   Crea `salida/Finanzas.html`. Ábrelo con el navegador y, en «Mi cartera», pulsa
   **«Probar con la cartera de ejemplo»** para ver una cartera ficticia de
   10.000 €, o sube la tuya.

   - Con una copia en otra carpeta (Drive, Dropbox…): `python python/informe.py -s "D:/Drive"`

---

## Para quien usa la web: el CSV de la cartera

Una fila por activo. Se puede hacer con Excel, LibreOffice o Google Sheets
(*Archivo > Guardar como > CSV*); en «Mi cartera» hay un botón para
**descargar una plantilla**.

```
isin;participaciones;coste_medio;nombre
IE00B03HD191;197,7466;35,8192;Vanguard Global Stock Index
LU1623762843;1,3468;123,7535;Carmignac Portfolio Credit
EUR;1500;1;Liquidez
```

- **isin** (obligatorio): el identificador del activo. Tiene que estar en el
  catálogo de la web: se comprueba con el buscador de la cabecera.
- **participaciones** (obligatorio): cuántas tienes. Si sólo sabes cuánto vale
  cada posición, pon en su lugar una columna **importe** en euros y se
  calculan con el último valor liquidativo.
- **coste_medio** (opcional): lo pagado de media por cada participación, para
  calcular lo ganado. También vale una columna **invertido** con el total
  pagado. Sin ninguna de las dos, esa posición cuenta como si no hubiera ganado
  ni perdido.
- **nombre** (opcional): sólo para reconocer las filas.
- **Liquidez**: identificador `EUR` (o `LIQUIDEZ`, `CASH`); las participaciones
  son los euros.

Se acepta separador `;`, `,` o tabulador; coma o punto decimal; y cabeceras con
otros nombres habituales (`Títulos`, `Precio medio de compra`, `Código ISIN`…).
Un activo que aparezca dos veces se suma. Los que no estén en el catálogo se
avisan y no se cuentan.

### O el histórico de operaciones

En vez de las posiciones se pueden subir las **operaciones**: la web lo
reconoce porque lleva una columna `fecha`. Con ellas calcula las posiciones de
hoy y su coste medio, y además **la historia real**: lo aportado, lo que valía
la cartera cada día, su rentabilidad descontando las aportaciones, la TIR y lo
ganado al vender. En «Mi cartera» hay una **plantilla de operaciones**.

```
fecha;isin;tipo;participaciones;importe;nombre
02/01/2023;IE00B03HD191;compra;186,415;6400;Vanguard Global Stock
03/03/2025;LU0942882589;traspaso_salida;0,4479;68,09;BrightGate Global Income
05/03/2025;LU1623762843;traspaso_entrada;0,4491;68,09;Carmignac Portfolio Credit
02/02/2026;IE00B03HD191;venta;8,8468;500;Vanguard Global Stock
```

- **fecha** e **isin** (obligatorios), y **participaciones** o **importe** en
  euros (mejor las dos; con una sola, la otra sale del valor liquidativo de ese
  día, o de una columna **precio** si la hay).
- **tipo**: `compra`, `venta`, `traspaso_salida` o `traspaso_entrada`; también
  se entienden «suscripción», «reembolso», «aportación»… Sin tipo, en positivo
  es compra y en negativo, venta.
- **Compras y ventas** son dinero que entra en la cartera o sale de ella. **Los
  traspasos** se mueven dentro: no cuentan como aportación ni dejan ganancia
  realizada, y el coste de lo que sale pasa al fondo de destino (como en los
  traspasos entre fondos en España). Lo que está en camino entre la salida y la
  entrada sigue contando en el valor.
- Las ventas se calculan con **FIFO**, como exige Hacienda para fondos, ETF y
  acciones: salen primero las participaciones más antiguas de cada activo, y la
  ganancia realizada es el importe menos el coste de esas participaciones. Los
  traspasos llevan sus lotes al fondo de destino con su coste y su antigüedad.
  «Mi cartera» enseña el resultado por año de venta. No tiene en cuenta
  comisiones ni la regla de recompra: es orientativo.
- Se guarda en el navegador el fichero entero, para rehacer la historia al
  volver.

---

## Para quien publica la web: los ficheros de `config/` y `datos/`

Todos son CSV con las mismas facilidades que el de la cartera (separador `;` o
`,`, coma o punto decimal, cabeceras con mayúsculas o acentos).

En `config/` va lo que se edita a mano; en `datos/`, los precios, que
descarga el robot.

| Fichero | ¿Obligatorio? | Para qué |
|---|---|---|
| `config/fondos.csv` | **Sí** | El catálogo: nombre y categoría de cada activo |
| `datos/NAV.json` o `datos/precios.csv` | **Sí** | Los precios diarios |
| `config/carteras_modelo.csv` | No | Carteras modelo con las que comparar |
| `config/seleccion.csv` | No | Activos destacados en Análisis y Novedades |
| `config/ajustes.csv` | No | Título de la web y enlaces de la cabecera |

Y aparte, `ejemplo/cartera.csv` (opcional): la cartera que carga el
botón «Probar con la cartera de ejemplo».

### `fondos.csv` — el catálogo

Un activo por fila. Sólo los activos del catálogo salen en la web y se pueden
usar en una cartera.

```
isin;nombre_fondo;categoria;moneda;tipo
IE00B03HD191;Vanguard Global Stock Index Fund EUR Acc;Renta variable global;;
AAPL;Apple;Acciones;USD;Acción
BTC-EUR;Bitcoin;Cripto;;Cripto
```

- **categoria**: decide los colores, el reparto renta variable / lo demás y
  con qué activos se compara cada uno. Usa una de estas:

  `Monetarios` · `Renta Fija corto plazo` · `Renta Fija medio plazo` ·
  `Renta Fija largo plazo` · `Mixtos` · `Alternativos` ·
  `Renta variable global` · `Renta variable global dividendo` ·
  `Renta variable global pequeñas compañías` · `Renta variable EEUU` ·
  `Renta variable Europa` · `Renta variable emergentes` ·
  `Renta variable Asia y países` · `Renta variable tecnología` ·
  `Renta variable sectores` · `Acciones` · `Apalancados e inversos` ·
  `Cripto` · `Oro y metales`

  Otra categoría también funciona, pero sale en gris. Todo lo que empieza por
  "Renta variable" cuenta como renta variable.
- **moneda** (opcional): la moneda en la que cotiza su precio. Vacía = euros.
  Para cada moneda distinta del euro, el fichero de precios necesita su tipo
  de cambio: una serie `EURUSD`, `EURGBP`… con cuántas unidades de esa moneda
  vale 1 € (EURUSD = 1,08). Todo se pasa a euros.
- **tipo** (opcional): `Fondo`, `ETF`, `Acción`, `Cripto` o lo que quieras. Si
  no lo pones, se deduce: categoría `Acciones` → Acción, `Cripto` → Cripto,
  nombre con "ETF" → ETF, el resto → Fondo.
- **links** (opcional): la URL de la ficha del fondo en Finect. Con ella,
  `python/herramientas/actualizar_precios.py` descarga sus valores liquidativos.
- **yahoo** (opcional): su ticker en Yahoo Finance (`AAPL`, `IWDA.AS`,
  `BTC-EUR`…), para acciones, ETF, cripto u oro. Se descarga ya en euros: deja
  vacía su `moneda`.

La liquidez (`EUR`, a 1 € siempre) se añade sola: no hace falta ponerla.

### Los precios — `NAV.json` o `precios.csv`

El precio de cada activo, día a día. Lo más sencillo es `precios.csv`: una
columna `fecha` y una columna por activo, con el mismo identificador que en
`fondos.csv`.

```
fecha;IE00B03HD191;AAPL;BTC-EUR;EURUSD
02/01/2023;34,332;125,07;15700;1,0666
03/01/2023;34,101;125,95;15820;1,0545
```

- Fechas como `02/01/2023` o `2023-01-02`. Los huecos (fines de semana,
  festivos, días sin precio) se rellenan con el último precio conocido.
- Cuantos más años, mejor: el backtest y las métricas a 5 o 10 años los necesitan.
- Si existe `NAV.json`, se usa ese y se ignora `precios.csv`. Formato: una lista de
  `{"date": "AAAA-MM-DD", "<identificador>": precio, …}`.
- Las series que no estén en el catálogo ni en las carteras modelo se ignoran
  (y no engordan la web).

### `carteras_modelo.csv` — con qué comparar (opcional)

Una columna por cartera, con el nombre que quieras y los pesos en % (no hace
falta que sumen exactamente 100: se reparten en proporción).

```
isin;nombre;Conservadora (RV 20 %);Equilibrada (RV 60 %);Indexada 100 % RV
IE00B03HD191;Vanguard Global Stock;15;45;80
IE0031786696;Vanguard Emerging Markets;5;15;20
IE00B18GC888;Vanguard Global Bond;80;40;
```

### `seleccion.csv` y `ajustes.csv` (opcionales)

- `seleccion.csv`: una columna `isin` con los activos destacados (el ámbito
  «Selección» de Análisis y el noticiero de Novedades). Sin él, todo el catálogo.
- `ajustes.csv`: `clave;valor` con `titulo` (el nombre de la web) y, si la
  publicas, `url_actualizar` y `url_descargar` (los dos botones de la
  cabecera). Sin enlace, el botón no sale. `url_actualizar` apunta a la página del workflow en GitHub (donde sólo el
  dueño del repositorio puede pulsar «Run workflow»); el botón va siempre a la
  vista, discreto.

---

## Qué hay en la web

- **Mi cartera**: sin cartera, la pantalla para subirla. Con ella: valor,
  ganancia, rentabilidad y volatilidad por plazos, evolución, posiciones y
  reparto por categoría y riesgo. El **candado** de la cabecera (aparece al
  cargar una cartera) difumina todos los importes en euros, también en los
  gráficos, sin pedir contraseña; los porcentajes se siguen viendo. La web
  siempre arranca con el candado cerrado: abrirlo vale hasta recargar.
- **Novedades**: últimos valores liquidativos (de tu cartera, o de todo el
  catálogo si no has subido ninguna), avisos sobre tus posiciones y un
  noticiero por categorías.
- **Análisis**: cada activo del catálogo comparado con los de su categoría,
  también por grupos («Renta variable», «Renta fija»). Los fondos destacados se
  dibujan juntos y debajo llevan una tabla con sus cifras lado a lado. Cada fila
  tiene un botón **+** para destacarla, y la ficha de cualquier fondo, «Comparar
  con otro fondo».
- **Backtest**: las carteras modelo, tu cartera frente a ellas, sus caídas y
  un simulador para inventar carteras.

Pulsando en cualquier activo se abre su ficha.

### Cómo se calcula el backtest

Toma **la cartera de hoy con sus pesos de hoy** y la lleva hacia atrás, día a
día, reequilibrando a esos pesos. Un activo que aún no existía en una fecha se
rellena con la media de otros de su misma categoría y volatilidad parecida (o,
si no hay ninguno en su categoría, de su mismo bloque: renta variable o lo
demás). Así el histórico no se queda en lo que lleva el activo más joven.

No dice lo que hiciste tú —no se conocen tus compras y ventas—, sino cómo se
ha comportado esta mezcla de activos. Las carteras modelo se calculan en
Python al generar la web; la tuya, con el mismo método, en el navegador.

---

## La cartera de ejemplo

`python/herramientas/crear_ejemplo.py` crea una historia ficticia de operaciones en
`ejemplo/operaciones.csv` y las posiciones que deja en `ejemplo/cartera.csv`:
una cartera 80/20 con 10.000 € invertidos el 02/01/2023 —el 80 % en renta
variable (64 % Vanguard Global Stock y 16 % Vanguard Emerging Markets) y el
20 % a partes iguales entre todos los fondos de `carteras_modelo.csv` que no
son renta variable: liquidez, monetarios, renta fija, mixtos y alternativos—,
un traspaso, una aportación y una retirada, todo a los precios reales de cada
día. Se ejecuta de nuevo cuando cambian los fondos de las carteras modelo
(`--importe` para otra cantidad).

El botón «Probar con la cartera de ejemplo» carga las operaciones (con su
historia), y las dos plantillas de la web son estos dos ficheros, para
cambiarles las cifras por las tuyas.

---

## Actualizar los precios

```
python python/herramientas/actualizar_precios.py
```

Descarga los activos del catálogo que tengan `links` (Finect), `fuente_eur` (FT o QueFondos, con correspondencia exacta en `python/herramientas/fuentes_eur.py`) o `yahoo`, y los
añade a `datos/NAV.json`. Para Finect necesita dos variables de entorno,
`FINECT_API_KEY` y `FINECT_COOKIE` (la cookie `_fi_s` de una sesión iniciada;
caduca y hay que renovarla). No pisa nunca un NAV bueno con uno peor: lo que
hoy no se baja conserva lo anterior, y si falla más de una cuarta parte no
escribe nada (`--forzar` para saltárselo). Revisa las condiciones de uso de
cada fuente antes de automatizar descargas y de publicar sus precios.

## Publicar en GitHub Pages

`.github/workflows/publicar.yml` descarga los precios, genera la web con
`python python/informe.py -w salida/publicar` (el HTML, con Plotly y los datos en ficheros
aparte que el servidor manda comprimidos) y la publica. Como no lleva ninguna
cartera, no hace falta contraseña.

1. **Activa Pages**: *Settings > Pages > Source: GitHub Actions*.
2. **Secrets** (sólo si hay fondos con `links`): en *Settings > Secrets and
   variables > Actions*, crea `FINECT_API_KEY` y `FINECT_COOKIE`.
3. Sube los cambios a `main`. Se publica en cada cambio, a mano desde la
   pestaña *Actions* y cada dos o tres horas los días laborables, con minutos
   irregulares (horas UTC): 06:23, 08:52, 11:37, 14:08, 16:29, 18:46, 20:17
   (la principal), 23:43, 01:56 y 04:11. GitHub no garantiza la hora: si una
   se retrasa o se la salta, la siguiente la cubre.

Los precios nuevos se guardan en el repositorio con un commit automático. Si
la descarga falla, se publica igual con los anteriores y la ejecución queda
marcada con un aviso.

---

## Estructura

```
config/                 lo que se edita a mano: catálogo, selección, carteras modelo y ajustes
datos/                  los precios (NAV.json) y la caché de códigos, que actualiza el robot
ejemplo/                la cartera de ejemplo y las dos plantillas de «Mi cartera»
python/
  informe.py            genera la web
  src/                  lectura, carga, calculos y payload (lo que va dentro de la web)
  herramientas/         descarga de precios y creación de la cartera de ejemplo
web/
  plantilla.html        el esqueleto de la página
  estilos.css           el diseño (tema claro y oscuro)
  js/                   la aplicación, en trozos por pestaña; se unen en orden de nombre
                        (01-comun … 09-arranque) en un solo script, así que el orden importa
salida/                 lo generado: Finanzas.html y publicar/ (no se sube)
privado/                el seguimiento de fondos y copias antiguas (no se sube)
.github/workflows/      publicación en GitHub Pages
```
