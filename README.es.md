# Gladys HSL Helsinki

[English](README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **Español**

[![Licencia: Apache-2.0](https://img.shields.io/badge/licencia-Apache--2.0-blue.svg)](LICENSE)
[![Última versión](https://img.shields.io/github/v/release/William-De71/gladys-hsl-helsinki?sort=semver)](https://github.com/William-De71/gladys-hsl-helsinki/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-hsl-helsinki/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-hsl-helsinki/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![HSL Helsinki para Gladys Assistant](cover.jpg)

Integración externa de [Gladys Assistant](https://gladysassistant.com) para **HSL**, el transporte público de la región de Helsinki, y para el resto de Finlandia gracias a **Digitransit**: las próximas salidas en tiempo real en tus paradas, con su retraso y las salidas canceladas, y las incidencias de tus líneas, con escenas y widgets del panel. Lee la API oficial de Digitransit con tu clave de suscripción gratuita.

Documentación de usuario: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Integración comunitaria, no afiliada ni respaldada por HSL (Helsinki Region Transport), Fintraffic, Waltti o el equipo de Digitransit.

> Datos © Digitransit, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

> Escrita a partir de la documentación pública y del esquema GraphQL de la API de Digitransit, sin clave de prueba: las consultas se comprueban contra el esquema desplegado por Digitransit, pero la integración no se probó con la API real antes de su primera versión. Los comentarios son bienvenidos.

## Funciones

- **Un dispositivo por parada seguida** (tres en el formulario, hasta 7 más con el botón **Añadir una parada**), escrita por su nombre («Kamppi»: una estación de metro toma todos sus andenes), por el código de su cartel («H1234») o por su identificador («HSL:1040129»), y filtrada por **línea** («550», «M1», «4», «I», o «metro», «tram», «bus», «train», «ferry») y **dirección**: próxima salida, espera de las dos próximas salidas, **retraso** de la próxima, número de avisos de incidencias sobre la parada.
- **Un dispositivo por línea seguida**: su estado de tráfico (normal, información, alterado, muy alterado) y su número de avisos.
- **Tiempo real, retraso y cancelaciones**: la previsión cuando el vehículo se sigue en directo, con su retraso; el horario si no (indicado como tal); una salida cancelada se omite en los dispositivos y se tacha en el widget.
- **Cuatro regiones de Digitransit**: HSL (Helsinki, Espoo, Vantaa…), las ciudades Waltti (Tampere, Turku, Oulu…), toda Finlandia y Estonia, el suroeste de Finlandia. Datos en inglés, finés o sueco.
- **Problemas de accesibilidad** (ascensores), contados entre los avisos de las paradas si lo pides.
- **5 disparadores de escena**, **2 acciones de escena** y **2 widgets del panel** (abajo).
- **Respetuosa con la API**: una sola petición para todas las paradas, respuestas guardadas 15 segundos, una pausa de 5 minutos al alcanzar el límite de peticiones, menos lecturas de noche, paradas y líneas buscadas una vez y guardadas en `/data`.
- Botones de configuración: probar la conexión, buscar una parada, añadir / quitar / listar paradas, diagnóstico (nunca la clave).
- Cuatro idiomas en todas partes: inglés, francés, alemán, español.

## Funcionamiento

![Arquitectura: Gladys habla con el contenedor de la integración, que consulta la API de Digitransit con la clave de suscripción por Internet (ilustración)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[Gladys Assistant] <-->|REST /api/integration/v1/* + WebSocket| I[contenedor gladys-hsl-helsinki]
  I -->|HTTPS POST GraphQL<br/>digitransit-subscription-key| A[api.digitransit.fi/routing/v2/hsl/gtfs/v1<br/>salidas, avisos, paradas, líneas]
  I --- D[(/data<br/>paradas y líneas encontradas, eventos vistos)]
```

Al arrancar, la integración busca lo que escribiste — una estación o paradas con ese nombre, un código de cartel, un identificador GTFS, una línea por su nombre corto —, una sola vez, y guarda la respuesta en `/data`. Después lee **todas las paradas seguidas en una sola consulta GraphQL** (un alias por parada o estación, `stoptimesWithoutPatterns` con las salidas canceladas) con su propio temporizador, y los avisos de la región cada 5 minutos. Cada lectura se compara con la anterior para lanzar los disparadores de escena.

```mermaid
sequenceDiagram
  participant U as Usuario
  participant G as Gladys
  participant I as Integración
  participant A as API de Digitransit
  I->>A: stops(name) / stations(name) / routes(name), una vez
  I->>G: dispositivos descubiertos (paradas, líneas)
  U->>G: crea «HSL Kamppi (M1 → Vuosaari)»
  G->>I: device-created
  loop cada minuto (10 min de noche)
    I->>A: salidas de todas las paradas seguidas (una consulta)
    A-->>I: previsión, horario, retraso, cancelaciones
    I->>G: estados (próxima salida, esperas, retraso)
    I->>G: eventos de escena (salida en breve, cancelada)
  end
  loop cada 5 minutos
    I->>A: alerts
    A-->>I: incidencias, avisos de parada, accesibilidad
    I->>G: estados de las líneas, eventos (alterada, fin de la incidencia, nuevo aviso)
  end
  G->>I: widget-get / acción de escena
  I-->>G: contenido de la última lectura (releído si tiene más de un minuto)
```

### Transporte

Solo en la nube (`"transports": ["cloud"]`): el catálogo muestra la insignia de nube. La integración solo contacta con `api.digitransit.fi`, con tu clave y los identificadores de tus paradas. No hay alternativa local, así que no hay botón «preferir la conexión local».

## Dispositivos y funciones

| Dispositivo                          | Función                        | Categoría / tipo             | Valores                              |
| ------------------------------------ | ------------------------------ | ---------------------------- | ------------------------------------ |
| HSL \<parada\>                       | Próximo paso                   | `text` / `text`              | «M1 → Vuosaari · 3 min (+4 min)»     |
| HSL \<parada\>                       | Espera, espera del siguiente   | `duration` / `integer`       | 0 … 180 min                          |
| HSL \<parada\>                       | Retraso del próximo paso       | `duration` / `integer`       | 0 … 180 min                          |
| HSL \<parada\>                       | Avisos de tráfico de la parada | `counter-sensor` / `integer` | 0 … 20                               |
| HSL metro M1, tranvía 4, autobús 550 | Tráfico                        | `text` / `text`              | «Alterado: Bus 550, diversion route» |
| HSL metro M1, tranvía 4, autobús 550 | Avisos de tráfico              | `counter-sensor` / `integer` | 0 … 20                               |

Fuera de la región de Helsinki, los dispositivos se llaman «Digitransit …». De noche, sin ninguna salida, las esperas conservan su último valor (un 0 anunciaría un tren ahora). El retraso solo se publica para una salida seguida en directo. Una salida cancelada nunca es la próxima salida.

## Disparadores, acciones de escena y widgets

![Los dos widgets: las próximas salidas en Kamppi y el tráfico de las líneas seguidas (ilustración generada, no una captura de pantalla)](docs/assets/widgets.es.png)

**Disparadores de escena** (una vez por transición; la primera lectura sirve de referencia y no dispara nada):

- **Salida en breve**: un vehículo de una parada seguida sale dentro de 2, 3, 5, 10, 15 o 20 minutos. Filtros: parada, minutos. Variables: línea, destino, hora, tiempo real, retraso, resumen.
- **Salida cancelada**: una salida de una parada seguida en los próximos 90 minutos se cancela en tiempo real. Filtro: parada.
- **Línea alterada**: una línea seguida pasa a alterada o muy alterada. Filtro: línea.
- **Fin de la incidencia**: una línea seguida que estaba alterada vuelve a la normalidad. Filtro: línea.
- **Nuevo aviso de tráfico**: un nuevo aviso sobre una línea o parada seguida — una incidencia, un aviso de parada, un problema de accesibilidad si se sigue; una incidencia cuyo texto cambia se dispara de nuevo. Filtros: línea o parada, tipo.

**Acciones de escena**: **próximas salidas** de una parada (línea, destino, espera, hora, tiempo real o no, retraso, la siguiente, una frase) y **tráfico de una línea** (estado, alterada o no, número de avisos, último aviso, una frase).

**Widgets**: **Salidas** (una parada seguida, varias en una misma lista, o cualquier parada escrita en los ajustes) y **Tráfico HSL** (las líneas seguidas, las escritas, o las líneas de las paradas seguidas; el metro cuando no se sigue nada).

Ejemplos:

- Cuando **el M1 hacia Vuosaari sale de Kamppi dentro de 5 minutos** → encender en verde la lámpara de la entrada.
- Cuando **tu autobús de las 7:42 se cancela** → enviar `{{triggerEvent.data.summary}}` a tu teléfono.
- Cada día laborable a las 7:30 → **leer las próximas salidas** de tu parada y que el altavoz de la cocina diga el `summary`.

## Requisitos

- Gladys Assistant **5.3.0** o posterior (widgets y disparadores de escena de las integraciones externas, palabras clave y países del catálogo de Gladys 5.3). Las instancias más antiguas no pueden instalar la integración.
- Acceso a Internet desde el servidor de Gladys.
- Una **clave de suscripción de Digitransit** gratuita: una cuenta en el [portal de la API de Digitransit](https://portal-api.digitransit.fi/), una suscripción al producto **Developer**, y luego la clave principal de la pestaña **Profile** ([detalles](https://digitransit.fi/en/developers/api-registration/)).

## Instalación

- **Desde la tienda** de Gladys (Integraciones → Integraciones externas), en un clic, una vez indexada.
- **Desde la URL del repositorio**: `https://github.com/William-De71/gladys-hsl-helsinki`.
- **Modo desarrollador**: construye la imagen en local (`docker build -t gladys-hsl-helsinki .`) e instálala desde Gladys.

## Configuración

| Campo                   | Descripción                                                                                        |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| Clave de suscripción    | Tu clave de Digitransit (secreta, nunca en los registros).                                         |
| Región                  | HSL (por defecto), ciudades Waltti, Finlandia y Estonia, suroeste de Finlandia.                    |
| Idioma de los datos     | Inglés (por defecto), finés, sueco: nombres de paradas y avisos de incidencias.                    |
| Parada (1 a 3)          | Un nombre («Kamppi», «Ooppera»), un código de cartel («H1234») o un identificador («HSL:1040129»). |
| Línea                   | «550», «M1», «4», «I», o «metro», «tram», «bus», «train», «ferry». Vacío: todas las líneas.        |
| Dirección               | Palabras del destino: «Itäkeskus», «Itäkeskus \| Vuosaari». Vacío: ambos.                          |
| Líneas seguidas         | «550, M1, 4, I» (hasta 10): un dispositivo por línea con su tráfico.                               |
| Seguir la accesibilidad | Cuenta los problemas de accesibilidad entre los avisos de las paradas. Desactivado por defecto.    |
| Lectura de las paradas  | 30 s, 1 min (por defecto), 2 min o 5 min; 10 min de noche.                                         |
| Idioma de los textos    | Nombres de los dispositivos, resúmenes y salidas de las escenas.                                   |

Botones: **Probar la conexión** (la clave, las paradas, los avisos), **Buscar una parada** (por nombre o código, con los identificadores), **Añadir una parada**, **Quitar una parada**, **Listar las paradas** (las paradas más allá de las tres del formulario, guardadas en la configuración de Gladys) y **Diagnóstico** (escribe las paradas, líneas, últimas salidas, avisos, errores y peticiones en la pestaña Registros, nunca la clave).

## Uso

1. Consigue una clave de Digitransit, introdúcela con una a tres paradas — más con **Añadir una parada** — (con su línea y dirección si quieres) y las líneas a seguir, y guarda.
2. En la pestaña **Descubrir**, crea los dispositivos «HSL …».
3. Añade los widgets **Salidas** y **Tráfico HSL** a un panel, y crea escenas con los disparadores de arriba.

## Desarrollo

```bash
npm install
npm test                       # node --test, nunca toca la red
npm run lint && npm run format:check
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg a partir de docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<idioma>.png
node scripts/extract-schema.mjs schema.graphqls src/digitransit-api.js test/fixtures/digitransit-schema.graphql
node .github/scripts/release.mjs next
```

En local, el SDK lee `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` y `GLADYS_INTEGRATION_SELECTOR`; `DIGITRANSIT_API_URL` dirige la integración a otra raíz (un simulador); `DEBUG=gladys-integration-sdk` muestra los registros del SDK y comprueba cada contenido de widget. Las pruebas usan un Digitransit falso que **ejecuta cada consulta con graphql-js** contra un extracto del esquema desplegado por Digitransit (`test/fixtures/digitransit-schema.graphql`, regenerado por `scripts/extract-schema.mjs`): un campo o argumento que la API real rechazaría hace fallar las pruebas. Las reglas del proyecto están en [CLAUDE.md](CLAUDE.md).

## Proceso de release

![Pipeline de release (ilustración)](docs/assets/release-pipeline.svg)

Cada fusión en `main` ejecuta la CI y luego calcula la versión a partir de los [Conventional Commits](https://www.conventionalcommits.org/) desde la última etiqueta: `feat` → menor, `fix` / `perf` → parche, `!` o `BREAKING CHANGE` → mayor (una menor por debajo de 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` solos no publican nada. Se genera la sección del changelog, se sube la etiqueta, se construye la imagen multiarquitectura, después `main` recibe el commit de release, se crea la GitHub Release y un último job comprueba la imagen pública, el validador de la tienda y el topic.

- El título de la pull request se convierte en el commit squash y luego en la línea del changelog: escríbelo en inglés, para el usuario (`pr-title.yml` lo comprueba). No edites nunca `CHANGELOG.md` a mano.
- La 1.0.0 es una decisión: Actions → Release → Run workflow con `release-as: 1.0.0`. `dry-run` muestra la versión y las notas sin publicar nada.
- **Rama protegida**: los rulesets exigen una pull request en `main` y bloquean las etiquetas `v*`; solo pasan el mantenedor y las deploy keys. La release sube con la deploy key del entorno `release` (secreto `RELEASE_DEPLOY_KEY`, solo `main`): una ejecución desde otra rama nunca la obtiene. `build.yml` y `github-release.yml` no arrancan con una etiqueta: la release los llama, o lánzalos a mano (Actions → Run workflow, con `version` para la imagen) para terminar una release.
- Tras la primera release, haz público el paquete `ghcr.io` (Package settings → Change visibility), o Gladys no podrá descargarlo.

## Solución de problemas

Ver [docs/es.md](docs/es.md#solución-de-problemas). Informa de los problemas con las versiones de Gladys y de la integración, la región, la parada o línea afectada y las líneas del botón **Diagnóstico**.

## Contribuir

Las issues y pull requests son bienvenidas. Ejecuta `npm run format:check && npm run lint && npm test` antes de abrir una pull request, y no cambies ningún identificador externo ni clave guardada (ver [CLAUDE.md](CLAUDE.md)). Un cambio de consulta debe seguir pasando la comprobación del esquema.

## Seguridad

Ver [SECURITY.md](SECURITY.md): informa de las vulnerabilidades en privado. El único secreto es tu clave de Digitransit: la guarda Gladys, solo se envía en la cabecera `digitransit-subscription-key` a `api.digitransit.fi` y nunca se escribe en los registros, el diagnóstico ni `/data`. El contenedor se ejecuta en solo lectura, con un usuario sin privilegios de root.

## Capturas pendientes

Las imágenes de arriba son ilustraciones, no capturas de pantalla. Las capturas reales irán en `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## Licencia

[Apache License 2.0](LICENSE) — ver también [NOTICE](NOTICE). Las salidas, las incidencias, las paradas y las líneas vienen de la API de Digitransit bajo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) — © Digitransit: los widgets muestran la fuente y la hora de cada lectura. Gracias a la documentación y al SDK de Gladys, y a HSL, Fintraffic y Waltti por la plataforma Digitransit.
