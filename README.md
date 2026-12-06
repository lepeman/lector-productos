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

## Pruebas

Para ejecutar las pruebas unitarias de la capa de conexión en terminal (requiere Node.js):

`node --test tests/cloudAdapter.test.js`