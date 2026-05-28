# INFORME.md - Robert Alexander Limas Sierra

---

## REP-01

**Archivo y linea:** `backend/src/auth/jwt.guard.ts:19`

**Descripcion del problema:**
Cuando una peticion llega sin el header `Authorization`, el guard lanzaba un `UnauthorizedException` cuyo mensaje incluia `request.path` y `request.ip` mediante template literals. NestJS serializa ese mensaje directamente en el cuerpo de la respuesta HTTP 401, por lo que el cliente recibia la ruta interna y la IP del servidor en claro.

**Impacto:**
Seguridad — viola OWASP A09. La IP interna revela la topologia de red privada del servidor. El path confirma que la ruta existe, facilitando la enumeracion de endpoints validos sin autenticacion.

**Correccion aplicada:**
Se reemplaza el mensaje con template literals por el texto generico `'No autorizado'`, sin incluir ningun dato del contexto de la peticion.

**Commit:** `e3fa057`

---

## REP-02

**Archivo y linea:** `backend/src/auth/jwt.guard.ts:29-33`

**Descripcion del problema:**
El bloque `catch` que rodea `jwtService.verifyAsync(token)` retornaba `true` en lugar de lanzar una excepcion. En NestJS, retornar `true` desde `canActivate` significa acceso permitido. Por tanto, cualquier token malformado, expirado o con firma incorrecta pasaba el guard silenciosamente.

**Impacto:**
Seguridad critica — el mecanismo de autenticacion queda completamente anulado. Cualquier valor en el header `Authorization` permite acceder a todos los endpoints protegidos.

**Correccion aplicada:**
Se reemplaza `return true` en el catch por `throw new UnauthorizedException('Token invalido')`, de forma que cualquier fallo en la verificacion del token resulte en un 401.

**Commit:** `d9620a9`

---

## REP-03

**Archivo y linea:** `frontend/src/components/EmpresaSelector.tsx:11-13`

**Descripcion del problema:**
La funcion `getFreshness` calcula los minutos transcurridos desde `ultima_sync` y clasifica el estado. La logica estaba invertida: `diff > 30` retornaba `'ok'` (verde) cuando deberia retornar `'stale'` (rojo), y el caso base retornaba `'stale'` cuando deberia ser `'ok'`. Las empresas con datos de hace mas de 30 minutos aparecian en verde y las recien sincronizadas en rojo.

**Impacto:**
Experiencia de usuario — el indicador de frescura es el principal elemento visual para detectar datos desactualizados. Con la logica invertida, el usuario tomaba decisiones basadas en informacion erronea.

**Correccion aplicada:**
Se intercambian los valores de retorno: `diff > 30` retorna `'stale'` y el caso base retorna `'ok'`. La rama `warning` (entre 5 y 30 minutos) no necesitaba cambios.

**Commit:** `5404476`

---

## REP-04

**Archivo y linea:**
- `frontend/src/services/api.ts:33-35`
- `frontend/src/components/EmpresaSelector.tsx:57-59`

**Descripcion del problema:**
Dos bugs encadenados producen el mismo sintoma. Primero, `fetchEmpresas` retornaba un array vacio `[]` cuando el servidor respondia con un error HTTP (401, 500, etc.), en lugar de lanzar una excepcion. Esto impedia que el `.catch()` del componente se ejecutara. Segundo, el componente tenia un estado `error` y lo actualizaba correctamente, pero nunca lo renderizaba en el JSX, por lo que el usuario veia la pantalla vacia sin ninguna indicacion.

**Impacto:**
Experiencia de usuario — una pantalla en blanco sin mensaje no permite al usuario saber si hay un problema de red, de autenticacion o de servidor. Ademas, el error silencioso en `api.ts` oculta fallos que deberian ser visibles.

**Correccion aplicada:**
En `api.ts` se reemplaza `return []` por `throw new Error(\`Error \${res.status}: \${res.statusText}\`)`. En `EmpresaSelector.tsx` se agrega un bloque que renderiza el mensaje de error cuando `error !== null`, antes del return principal de la lista.

**Commit:** `566367c`

---

## REP-05

**Archivo y linea:** `backend/src/empresas/empresas.service.ts:13-21`

**Descripcion del problema:**
La query SQL no tenia clausula `WHERE`, por lo que traia todas las filas de la tabla `empresas` (activas e inactivas). El filtrado se realizaba despues en JavaScript con `.filter(e => e.activa === true)`. Con un volumen alto de registros esto supone transferir por red y cargar en memoria del proceso Node todas las filas para luego descartar la mayoria.

**Impacto:**
Rendimiento — el coste de la operacion es proporcional al total de registros de la tabla, no al subconjunto util. PostgreSQL puede resolver el filtro con un indice sobre `activa` sin escanear la tabla completa.

**Correccion aplicada:**
Se agrega `WHERE activa = true` directamente en la query SQL y se elimina el `.filter()` en memoria. La base de datos devuelve unicamente las filas necesarias.

**Commit:** `7de2870`

---

## REP-06

**Archivo y linea:** `backend/src/empresas/empresas.controller.ts:35`

**Descripcion del problema:**
El bloque catch del endpoint `GET /empresas` construia la respuesta de error con un campo `detail` que contenia `error.stack`. El stack trace de Node.js incluye rutas absolutas del sistema de ficheros del servidor, nombres y versiones de librerias internas, y numeros de linea del codigo fuente.

**Impacto:**
Seguridad — exponer el stack trace facilita el reconocimiento de la infraestructura del servidor (versiones vulnerables, rutas internas, estructura del proyecto) y es un vector habitual en ataques dirigidos.

**Correccion aplicada:**
Se elimina el campo `detail` y se simplifica la respuesta a un unico string generico `'Error al obtener empresas'`. El stack trace debe registrarse en el logger del servidor, no enviarse al cliente.

**Commit:** `7c3a801`

---

## REP-07

**Archivo y linea:** `backend/src/auth/auth.service.ts:22`

**Descripcion del problema:**
El payload del JWT incluia el campo `password` con la contraseña en texto plano. Un JWT no esta cifrado: su payload es simplemente base64url, decodificable por cualquier persona que tenga acceso al token. La contraseña quedaba expuesta en cada peticion HTTP y almacenada indefinidamente en el `localStorage` del navegador.

**Impacto:**
Seguridad critica — cualquier atacante con acceso al token (trafico de red, XSS, inspeccion del navegador) obtiene directamente la contraseña del administrador.

**Correccion aplicada:**
Se elimina el campo `password` del objeto payload. El token contiene unicamente `sub`, `email` y `rol`, que son los datos minimos necesarios para identificar al usuario y su nivel de acceso.

**Commit:** `77bd25a`

---

## Hallazgos propios

### Hallazgo 1 — SQL Injection en query de resumen financiero

**Archivo y linea:** `backend/src/empresas/empresas.service.ts:41-50`

**Descripcion:**
La query del endpoint `GET /empresas/:id/resumen` construia el SQL interpolando directamente `empresaId`, `ejercicio` y `mes` mediante template literals. Un atacante que controle cualquiera de esos parametros puede inyectar SQL arbitrario y acceder o modificar datos de otras empresas.

**Correccion aplicada:**
Se reemplaza la interpolacion por parametros posicionales `$1`, `$2`, `$3` que el driver `pg` escapa de forma segura. La query y los valores se pasan por separado a `pool.query()`.

**Commit:** `b7ba6f3`

---

### Hallazgo 2 — Offset de mes en `nombreMes()`

**Archivo y linea:** `frontend/src/lib/formatters.ts:35`

**Descripcion:**
El array `MESES` esta indexado desde 0 pero la funcion recibe el mes en formato 1-12. `MESES[mes]` con `mes=1` devuelve `'Febrero'` en lugar de `'Enero'`. Con `mes=12` devuelve `undefined` y cae en `'Mes desconocido'` en lugar de `'Diciembre'`.

**Correccion aplicada:**
Se cambia `MESES[mes]` por `MESES[mes - 1]` para alinear el indice base-0 del array con el formato 1-12 del parametro.

**Commit:** `4d7594b`

---

### Hallazgo 3 — Uso de `: any` y `as any` en `api.ts` y `jwt.guard.ts`

**Archivo y linea:**
- `frontend/src/services/api.ts:21` — `const data: any`
- `backend/src/auth/jwt.guard.ts:24` — `(request as any).user`

**Descripcion:**
Dos usos de `any` que violan el estandar del equipo. En `api.ts` el tipo de la respuesta del login no estaba declarado. En `jwt.guard.ts` se usaba `as any` para asignar el payload al campo `user` del request, que Express no incluye por defecto en su interfaz `Request`.

**Correccion aplicada:**
En `api.ts` se reemplaza `data: any` por el tipo explicito `{ access_token: string }`. En `jwt.guard.ts` se definen las interfaces `JwtPayload` (con los campos `sub`, `email` y `rol`) y `AuthenticatedRequest` (que extiende `Request` añadiendo `user?: JwtPayload`). El generico de `getRequest<>()` se cambia a `AuthenticatedRequest`, eliminando la necesidad del cast.

**Commit:** `0910823`

---

### Hallazgo 4 — Inconsistencia en el tipo `Programa`

**Archivo y linea:**
- `frontend/src/types/index.ts:1`
- `backend/src/empresas/empresas.types.ts:1`
- `backend/src/common/config.ts:42`

**Descripcion:**
`config.ts` declara `PROGRAMAS_SOPORTADOS` con cuatro valores (`A3ECO`, `A3NOM`, `A3GES`, `A3ASE`), pero el tipo `Programa` tanto en el frontend como en el backend solo incluia tres, omitiendo `A3ASE`. Una empresa con ese programa en base de datos seria tipada incorrectamente en runtime y no se manejaría en ningun switch o comparacion exhaustiva.

**Correccion aplicada:**
Se agrega `'A3ASE'` al union type `Programa` en `frontend/src/types/index.ts` y en `backend/src/empresas/empresas.types.ts`, alineando ambos con `PROGRAMAS_SOPORTADOS`.

**Commit:** `e824126`

---

### Hallazgo 5 — CORS completamente abierto

**Archivo y linea:** `backend/src/main.ts:6`

**Descripcion:**
`app.enableCors()` sin opciones configura `Access-Control-Allow-Origin: *`, permitiendo peticiones desde cualquier dominio. Esto expone la API a ataques CSRF desde paginas maliciosas que podrian hacer peticiones autenticadas en nombre del usuario.

**Correccion aplicada:**
Se restringe el origen a `process.env.CORS_ORIGIN` con fallback a `http://localhost:5173` para desarrollo. En produccion basta con definir la variable de entorno con el dominio real del frontend.

**Commit:** `377068e`

---

### Hallazgo 6 — Division por cero en `ResumenChart`

**Archivo y linea:** `frontend/src/components/ResumenChart.tsx:32-34`

**Descripcion:**
`maxValor` se calcula con `Math.max` sobre todos los importes y se usa como divisor para calcular la altura de las barras en porcentaje. Si todos los valores son 0, `maxValor = 0` y la division produce `NaN`, dejando las barras sin renderizar. Si `datos` llega vacio, `Math.max()` sin argumentos retorna `-Infinity`.

**Correccion aplicada:**
Se agrega `1` como argumento adicional a `Math.max(...)`, garantizando que `maxValor` nunca sea menor que 1 y eliminando ambos casos problematicos sin alterar el comportamiento visual con datos reales. Sin embargo, se debe validar que 1 como maxValor sea adecuado para los valores que se desean visualizar en la grafica.

**Commit:** `9997633`

---

### Hallazgo 7 — Sin validacion de rango de mes y ejercicio

**Archivo y linea:** `backend/src/empresas/empresas.controller.ts:47-49`

**Descripcion:**
El endpoint `GET /empresas/:id/resumen` aceptaba cualquier valor de `mes` y `ejercicio` sin validar su rango. Un `mes=0` o `mes=13` ejecutaba la query SQL con ese valor, no encontraba filas, y devolvía HTTP 200 con todos los totales a 0, sin indicar al cliente que el parametro era invalido.

**Correccion aplicada:**
Se lanzan `BadRequestException` si `mes` no esta entre 1 y 12, o si `ejercicio` esta fuera del rango 1900-2100, antes de llamar al servicio.

**Commit:** `f45ffdc`

---

### Hallazgo 8 — Cast invalido en `formatearImporte`

**Archivo y linea:** `backend/src/reportes/reportes.service.ts:51-53`

**Descripcion:**
El metodo `formatearImporte` acepta `number | string` porque los valores numericos pueden llegar como string desde PostgreSQL. Sin embargo, usaba `(importe as number).toFixed(2)` para formatear el valor. El cast `as number` es una instruccion exclusiva de TypeScript que desaparece al compilar a JavaScript — no convierte el valor en runtime. Si `importe` llega como string, `.toFixed()` no existe en `String.prototype` y lanza `TypeError: importe.toFixed is not a function`.

**Correccion aplicada:**
Se reemplaza `(importe as number).toFixed(2)` por `Number(importe).toFixed(2)`. `Number()` convierte correctamente tanto strings numericos como numbers, y elimina el `as number` que violaba el estandar del equipo.

**Commit:** `0088853`

---

### Hallazgo 9 — `@types/express` ausente en devDependencies del backend

**Archivo y linea:** `backend/package.json:24-35`

**Descripcion:**
`@types/express` no estaba declarado en `devDependencies`. Aunque el paquete llegaba de forma transitiva via `@nestjs/platform-express`, TypeScript no puede resolver tipos transitivos no declarados explicitamente. Al compilar dentro del contenedor Docker con `npm ci` y `ts-node-dev`, se producian dos errores encadenados: `TS7016` en `jwt.guard.ts:5` (`import { Request } from 'express'` con tipo implicito `any`) y `TS2339` en `jwt.guard.ts:23` (`Property 'headers' does not exist on type 'AuthenticatedRequest'`), siendo el segundo una consecuencia directa del primero. El backend no arrancaba y Docker Compose detenía todos los contenedores.

**Correccion aplicada:**
Se agrega `"@types/express": "^4.17.0"` a `devDependencies` en `backend/package.json` y se actualiza `package-lock.json` con `npm install --package-lock-only` para que `npm ci` en el build de Docker encuentre la entrada.

**Commit:** `abf202c`

---

### Hallazgo 10 — Frontend sin archivos de entrada: Vite devuelve 404

**Archivo y linea:** `frontend/` (directorio raiz)

**Descripcion:**
El directorio `frontend/` contenia componentes, servicios y tipos pero carecia de todos los archivos que Vite necesita para servir la aplicacion. Sin `index.html` en la raiz, Vite no tiene punto de entrada y responde HTTP 404 a cualquier peticion, incluida la del navegador. Ademas faltaban: `src/main.tsx` (montaje del arbol React), `src/App.tsx` (componente raiz con las pantallas de login, selector de empresa y resumen), `vite.config.ts` (plugin React y binding a `0.0.0.0` necesario dentro del contenedor), `tsconfig.json` (configuracion JSX), `tailwind.config.js`, `postcss.config.js` y `src/index.css` (sin estos tres, las clases de Tailwind usadas en todos los componentes no generan ningun estilo CSS).

**Correccion aplicada:**
Se crean los ocho archivos ausentes. `App.tsx` implementa el flujo completo: pantalla de login con llamada a `POST /auth/login`, pantalla de seleccion de empresa usando el componente `EmpresaSelector` existente, y pantalla de resumen financiero con los datos devueltos por `GET /empresas/:id/resumen`. `vite.config.ts` configura `server.host: true` para que Vite escuche en todas las interfaces dentro del contenedor, permitiendo que el puerto mapeado `5173:5173` sea accesible desde el host.

**Commit:** `1ecbdcd`

---

## Reflexion final

**Que cambiarias si tuvieras mas tiempo:**
Implementaria un sistema de logging robusto y centralizado. El `LoggerMiddleware` ya existe en el proyecto pero esta desactivado. Lo reactivaria con un filtro que sanitice campos sensibles (`password`, `Authorization`, `access_token`) antes de persistir, permitiendo trazabilidad completa sin comprometer seguridad. Complementaria esto con un logger estructurado (JSON) en los bloques catch del backend — actualmente los errores se ocultan al cliente correctamente pero tampoco se registran en ningun sitio, lo que hace imposible diagnosticar fallos en produccion.

**Que regla del estandar de codigo fue mas dificil de cumplir y por que:**
Cero `: any` ni `as any`. El caso de `(request as any).user` en el guard requeria entender como NestJS gestiona el contexto HTTP sobre Express y definir interfaces propias (`JwtPayload`, `AuthenticatedRequest`) en lugar de recurrir al cast rapido.

**Alguna decision tecnica que tomaste y quieras explicar:**
En REP-04 se corrigieron dos capas del mismo problema en un unico commit porque son dos mitades inseparables del mismo fallo funcional: corregir solo `api.ts` sin el componente hubiera dejado el error propagandose correctamente pero sin mostrarse al usuario, y corregir solo el componente sin `api.ts` hubiera dejado un estado `error` que nunca se poblaba. Separarlo en dos commits hubiera creado un estado intermedio con comportamiento incoherente.
