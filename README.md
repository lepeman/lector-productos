# LECTOR DE PRODUCTOS

Web App para consulta de productos dentro de una base de datos en Supabase. Con 
esta aplicación, un dependiente dentro de un local puede consultar por 
medio de su código interno o codigo de barras la ficha de datos del preducto sin tener que abrir una caja (POS), utilizando la cámara del dispositivo para leer el código y cruzar sus especificaciones con los registros de la base de datos.

## Estado del proyecto

**En desarrollo (Capa de datos y pruebas)**
- [x] Estructura base en HTML5 y configuración PWA (`manifest.json`, `sw.js`) para uso instalable y offline.
- [x] Implementación de `cloudAdapter.js` para consulta de códigos de barras (incluyendo múltiples códigos separados por comas) en Supabase.
- [x] Configuración de entorno modular en Node.js ('ES Module') y suite de pruebas unitarias nativas ('node:test') para el adaptador remoto.
- [] Implementación de `localAdapter.js` y `productRepository.js` para respaldo en almacenamiento local.
- [] Integración completa de la lógica de negocio con la interfaz de escaneo.

## Estructura del proyecto

```text
lector-productos
├── index.html                    # Punto de entrada y estructura semántica principal
├── package.json                  # Configuración de dependencias y ES Modules
├── README.md
├── .gitignore
├── manifest.json
├── sw.js
├── assets/
├── css/
└── js/
    └── adapters/
        └── cloudAdapter.js
└── tests/
    └── cloudAdapter.test.js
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