# Proyecto IngSoft3 — Inventario de productos (UCC 2026)

[![CI](https://github.com/marcosdon28/IngeSoft3-2319274/actions/workflows/ci.yml/badge.svg)](https://github.com/marcosdon28/IngeSoft3-2319274/actions/workflows/ci.yml)
Ingeniería del Software 3 - UCC 2026 | Repo del semestre: TP1..TP9 + Integrador

Sistema de gestión de inventario: productos, categorías y movimientos de stock, con las reglas de
negocio del dominio (stock que no puede quedar negativo, SKU único, descuentos por cantidad, alertas
de reposición). Es la **app del semestre**: cada trabajo práctico le agrega una capa.

| | |
|---|---|
| **Frontend** | React 18 + Vite, servido por nginx |
| **Backend** | FastAPI (Python 3.12) + SQLAlchemy 2, organizado en MVC |
| **Base de datos** | PostgreSQL 16 |

---

## Arranque desde cero

Requisitos: **sólo Docker**. No hace falta tener instalado Python, Node ni PostgreSQL.

```bash
git clone https://github.com/marcosdon28/IngeSoft3-2319274.git
cd IngeSoft3-2319274

cp .env.example .env        # ⚠️ PRIMERO esto: el .env no viaja en el repo
docker compose up -d --build
```

Son **dos comandos, no uno**, y eso es a propósito: el secreto de la base es lo único que no puede
estar versionado, así que el arranque necesita ese paso manual. El `.env.example` documenta qué
variables hacen falta, sin traer ningún valor real.

Cuando termine:

| Servicio | URL |
|---|---|
| Aplicación | <http://localhost:3000> |
| API | <http://localhost:8000> |
| Documentación de la API (OpenAPI) | <http://localhost:8000/docs> |
| Salud del backend | <http://localhost:8000/health> |

Para ver la app con contenido: `./scripts/datos-demo.sh`

Para apagar: `docker compose down` (los datos quedan) · `docker compose down -v` (los datos se borran).

### Correr los tests (TP5)

Los tests viven en la etapa `test` de cada Dockerfile: es la **misma receta** que corre el pipeline.

```bash
docker build --target test -t backend-test backend  && docker run --rm backend-test
docker build --target test -t frontend-test frontend && docker run --rm frontend-test
```

Backend: pytest con cobertura de línea y rama, umbral 85 % (combinada). Frontend: vitest con
cobertura v8, umbral 90 % de líneas y 85 % de ramas. Por debajo del umbral, el comando falla — y con
él, el check del Pull Request.

### Integración y e2e (TP7)

En `frontend/e2e/`, con Playwright, contra el entorno desplegado: `api.spec.js` le habla a la api
(sin navegador) y `inventario.spec.js` usa la app con Chromium. En el pipeline corren contra QA
después de cada deploy, y producción sólo se promueve si las dos pasan. Para correrlas contra el
compose local:

```bash
cd frontend && npm ci && npx playwright install chromium
API_BASE_URL=http://localhost:8000 npx playwright test e2e/api.spec.js
E2E_BASE_URL=http://localhost:3000 API_BASE_URL=http://localhost:8000 npx playwright test e2e/inventario.spec.js
```

### Los entornos desplegados (TP6)

El pipeline despliega solo: cada merge a `main` publica las dos imágenes y las lleva a **QA**; corren
la integración y la e2e contra QA, y **producción** recibe **la misma imagen** sólo con aprobación.

| Entorno | Aplicación | API | Base |
|---|---|---|---|
| QA | <https://inventario-front-qa.onrender.com> | <https://inventario-api-qa.onrender.com> | Neon `app_qa` |
| Producción | <https://inventario-front-prod.onrender.com> | <https://inventario-api-prod-7xrj.onrender.com> | Neon `app_prod` |

Son servicios gratuitos de Render: se duermen a los 15 minutos sin tráfico y el primer pedido tarda
hasta un minuto en despertarlos.

### Un entorno más, escrito (TP8)

`infra/` declara **preprod** entero: su base en Neon y sus dos servicios en Render ejecutando la imagen
del TP7. No está vivo: nace con un comando y muere con otro, sin tocar QA ni producción.

```bash
export NEON_API_KEY=… RENDER_API_KEY=… RENDER_OWNER_ID=…   # las credenciales, nunca en el código
cd infra && terraform init && terraform apply              # 5 recursos, ~20 s
curl "$(terraform output -raw api_url)/health"
terraform destroy                                          # al terminar: las horas gratuitas son del workspace
```

### Seguridad y observabilidad (TP9)

- **Dependabot** (`.github/dependabot.yml`: `pip`, `npm` y `github-actions`, semanal), **CodeQL**
  (configuración por defecto: Python, JavaScript y los workflows) y **push protection**: todo en la
  pestaña *Security* del repositorio.
- **Producción observada desde afuera** por un monitor de UptimeRobot sobre `/health` de la api de
  PROD (acepta GET y HEAD); se prende para el ejercicio y se pausa, porque cada chequeo la mantiene
  despierta y las horas gratuitas son del workspace.
- **Y desde adentro** por Sentry, en el back y en el front: `SENTRY_DSN` está sólo en el servicio de
  producción; el DSN del front va en el código porque sólo sirve para enviar eventos.

### Levantarlo sin el código, desde el registry

Las imágenes están publicadas en GitHub Container Registry. Con sólo el compose y el `.env` alcanza:

```bash
cp .env.example .env
docker compose -f docker-compose.registry.yml up -d
```

- `ghcr.io/marcosdon28/inventario-backend:v0.1.0`
- `ghcr.io/marcosdon28/inventario-frontend:v0.1.0`

Desde el TP6 el pipeline publica, en cada merge a `main`, las mismas dos imágenes etiquetadas con el
commit: `…-backend:sha-<commit>` y `…-frontend:sha-<commit>`.

---

## Cómo está organizado

```
backend/                 FastAPI, en capas MVC
  app/models/            SQLAlchemy — las entidades y su persistencia
  app/schemas/           Pydantic — el contrato de entrada y salida de la API
  app/services/          las REGLAS DE NEGOCIO, sin nada de HTTP adentro
  app/routers/           los endpoints: traducen HTTP a llamadas a los services
frontend/                React + Vite
  src/lib/reglas.js      reglas de la vista, funciones puras y testeables
  src/pages/             Resumen · Productos · Categorías · Movimientos
scripts/datos-demo.sh    carga datos de ejemplo contra la API
scripts/render-deploy.sh despliega un servicio de Render por su API y espera a que esté live
infra/                   Terraform: el entorno preprod (Neon + Render con la imagen del TP7)
```

Los services no importan FastAPI: las reglas se pueden testear sin levantar la API. El frontend llama
a `/api/...` con **ruta relativa** — no sabe dónde vive el backend, y por eso la misma imagen sirve en
cualquier entorno (en desarrollo lo resuelve el proxy de Vite; en el contenedor, nginx).

## Las reglas de negocio

| # | Regla | Dónde vive |
|---|---|---|
| 1 | Una salida no puede superar el stock disponible | `services/movimiento_service.py` |
| 2 | El SKU de un producto es único | `services/producto_service.py` |
| 3 | No se puede eliminar una categoría con productos asociados | `services/categoria_service.py` |
| 4 | Precio y stock no negativos; cantidad de movimiento > 0 | `schemas/` (Pydantic) |
| 5 | Descuento por cantidad a partir de un umbral | `services/movimiento_service.py` |
| 6 | Un producto con `stock <= stock_minimo` está en bajo stock | `models/producto.py` |
| 7 | Un producto inactivo no admite movimientos | `services/movimiento_service.py` |

---

## Contenido del repositorio

| Archivo | Qué es |
|---|---|
| [`decisiones.md`](decisiones.md) | Bitácora de decisiones técnicas, problemas resueltos y declaración de uso de IA. Se acumula TP a TP |
| [`evidencias.md`](evidencias.md) | Las capturas del TP1 y del TP2. Desde el TP3 la cátedra no las pide: lo que se corrige se navega en este repo, y cada decisión lleva su URL en `decisiones.md` |
| [`CLAUDE.md`](CLAUDE.md) | Las reglas de trabajo del repositorio: todo por PR, cuándo se actualiza cada archivo, cómo se cierra cada TP |
| [`informes/`](informes/) | Un informe en PDF por trabajo práctico, del TP1 al TP4 |
| [`img/`](img/) | Las imágenes de las evidencias |

## Trabajos prácticos

Planificación y tablero: **[IngSoft3 — Inventario DevOps](https://github.com/users/marcosdon28/projects/2)** (público)


| TP | Tema | Versión |
|---|---|---|
| TP1 | Git colaborativo | [`v1.0.0`](https://github.com/marcosdon28/IngeSoft3-2319274/releases/tag/v1.0.0) |
| TP2 | Contenedores: la app del semestre | [`v2.0.0`](https://github.com/marcosdon28/IngeSoft3-2319274/releases/tag/v2.0.0) |
| TP3 | Planificación y trazabilidad | [`v3.0.0`](https://github.com/marcosdon28/IngeSoft3-2319274/releases/tag/v3.0.0) |
| TP4 | CI: Pipelines as Code | [`v4.0.0`](https://github.com/marcosdon28/IngeSoft3-2319274/releases/tag/v4.0.0) |
| TP5 | Testing en el pipeline: unit tests, coverage y umbral | [`v5.0.0`](https://github.com/marcosdon28/IngeSoft3-2319274/releases/tag/v5.0.0) |
| TP6 | CD: environments, aprobaciones y Render + Neon | [`v6.0.0`](https://github.com/marcosdon28/IngeSoft3-2319274/releases/tag/v6.0.0) |
| TP7 | La imagen como unidad de release + integración y e2e | [`v7.0.0`](https://github.com/marcosdon28/IngeSoft3-2319274/releases/tag/v7.0.0) |
| TP8 | Infraestructura como código: `preprod` con Terraform | [`v8.0.0`](https://github.com/marcosdon28/IngeSoft3-2319274/releases/tag/v8.0.0) |
| TP9 | DevSecOps + observabilidad + continuous feedback | [`v9.0.0`](https://github.com/marcosdon28/IngeSoft3-2319274/releases/tag/v9.0.0) |

Cada práctico se cierra con su tag y su release: el tag marca el commit exacto con el que quedó
entregado.
