# LECTOR DE PRODUCTOS

Aplicación Web Progresiva (PWA) *Mobile-First* para consulta rápida deprecios y especificaciones de productos en sala de ventas. Permite a dependiente escanear códigos de barras mediane la cámara del dispositivo (o ingresar códigos internos/EAN manualmente) sin necesidad de abrir una terminal de puento de venta (POS), operando sobre un catálogo local sioncronizado con Supabase.

## Estado del proyecto

**v1.0.0 - En producción (GitHub Pages)**
Demo en vivo: `https://lepeman.github.io/lector-productos/`

- [x] Estructura base en HTML5 y diseño responsivo *mobile-first* (`css/styles.css`) y configuración PWA instalable (`manifest.json`, `sw.js`)  con soporte *offline-first*.
- [x] Entidad de dominio `Product.js` copn validación, normalización de datos y mapeo desde registros de Supabase (`Product.fromSupabase`).
- [x] Adaptador de persistencia local (`IndexedDBAdapter.js`) con índice `multiEntry` para búsqueda instantánea por múltiples códigos de barras separados por comas o por código interno.
- [x] Adaptador remoto (`cloudAdapter.js`) para descarga paginada y consultas de respaldo (*fallback*) en Supabase.
- [x] Adaptador de cámara (`cameraScanner.js`) sobre `@zxing/browser` con selección automática del lente trasero principal con autoenfoque continuo y bloqueo anti-rebote.
- [x] Servicios de aplicación (`ProductSyncService.js` y `ProductCatalogService.js`) con sincronización inicial/incremental y estrategia de lectura *Local-First + Cloud Fallback*.
- [x] Suite de pruebas unitarias nativas (`node:test`) en ES Modules con 46 pruebas automatizadas.
- [x] Despliegue en producción (v1.0.0) vía GitHub Pages con instalación PWA verificada en dispositivo móvil.

## Arquitectura y flujo de datos

1. **Inicialización (`ProductCatalogService.initializeCatalog`):** Al abrir la app, verifica si existen productos en `IndexedDB`. Si la base local está vacía y hay conexión a internet, ejecuta una descarga completa en lotes de 100 registros; si ya hay datos locales, habilita la consulta inmediata y sincroniza cambios incrementales (`updated_at`) en segundo plano.
2. **Consulta (*Local-First*):** Cada lectura busca primero en `IndexedDB` por código de barras (índice `multiEntry`) y luego por código interno. Si no existe en local y hay conexión a internet, consulta en SUpabase y almacena el resultado en caché local.
3. **Resiliencia Offline (`sw.js`):** El Service Worker pre-cachea el *App Sehell* y almacena dinámicamente los módulos ESM externos (`@supabase/supabase-js` y `@zxing/browser`), permitiendo abrir y operar la aplicación completamente sin conexión.

## Estructura del proyecto

```text
lector-productos
├── index.html                         # Punto de entrada y estructura semántica principal
├── manifest.json                      # Metadatos de instalación PWA
├── sw.js                              # Service Worker (caché Offline-First)
├── package.json                       # Configuración de dependencias y ES Modules
├── README.md
├── .gitignore
├── assets/
├── css/
│   └ styles.js
├── js/
│    ├── app.js                        # Controlador principal de UI (AppController) y Composition Root
│    ├── adapters/
│    │   ├── cameraScanner.js          # Encapsulamiento de @zxing/browser y autoenfoque
│    │   ├── cloudAdapter.js           # Adaptador de consultas y paginación en Supabase
│    │   └── IndexedDBAdapter.js       # Persistencia local en IndexedDB con índice multiEntry
│    ├── models/
│    │   └── Product.js                # Entidad de dominio y fábrica desde Supabase
│    └── services/
│        ├── ProductCatalogService.js  # Estrategia de búsqueda Local-First con fallback remoto
│        └── ProductSyncService.js     # Sincronización completa e incremental por lotes
└─ tests/
   ├── IndexedDBAdapter.test.js        # Prubas de persistencia e índices multiEntry
   ├── Product.test.js                 # Pruebas de validación y mapeo de la entidad Product
   ├── ProductCatalogService.test.js   # Pruebas de flujo Local-First y fallback
   └── ProductSyncService.test.js      # Pruebas de paginación, delta sync y concurrencia
```

### Modelo de Dominio (`js/models/Product.js`)

La entidad `Product` encapsula la estructura, validación y normalización de los productos consultados desde la base de datos:

| Propiedad | Tipo | Obligatorio | Valor por defecto | Descripción |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `number \| string` | Sí | - | Identificador único del registro. |
| `internalCode` | `string` | Sí | - | Código interno del producto. |
| `descriptor` | `string` | Sí | - | Nombre o descripción comercial del producto. |
| `barcode` | `string` | Sí | - | Códigos de barras (EAN13) asociado para lectura por escáner. |
| `price` | `number` | Sí | `0` | Precio normal de venta (numérico, `>= 0`). |
| `oaiPrice` | `number \| null` | No | `null` | Precio promocianal OAI vigente en el mes, si aplica |
| `christmasOai` | `boolean` | Sí | `false` | Indica si el producto pertenece a la campaña OAI Navidad. |
| `imageUrl` | `string` | No | `''` | URL de la imagen referencial del producto. |
| `createdAt` | `string` | Sí | - | Marca de tiempo ISO original de cración en base de datos. |

* **Fábrica de datos (`Product.fromSupabase(row)`):** Instancia y valida un objeto `Product` a partir de una fila cruda obtenida desde Supabase.

## Pruebas

Para ejecutar las pruebas unitarias de la capa de conexión en terminal (requiere Node.js):

`node --test tests/cloudAdapter.test.js`

## Servidor de desarrollo local
Dado que el acceso a la cámara(`getUserMedia`) y el registro del Service Worker requieren un contexto seguro (`localhost` o `https`), puedes levantar el proyecto localmente con:

`python -m http.server 8000`

`npx htp-server -a 0.0.0.0 -S -C cert.pem -K key.pem -p 8443 -c-1`
