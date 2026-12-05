# LECTOR DE PRODUCTOS

Web App para consulta de productos dentro de una BB.DD. en supabase. Con 
esta aplicación un dependiente dentro de un local puede consultar por 
medio de su código interno la ficha de datos del preoducto en cuestión 
sin tener que abrir un caja (POS) para consultar si el producto 
corresponde o no al código consultado, ya que por medio de la cámnara 
del dispositivo se podrá leer el código de barras y consultar sus 
especificaciones cruzandolo con los registros existentes dentro de la 
base de datos.

## Esatdo del proyecto

**En desarrollo inicial**: Se establece la estructura base del proyecto 
en HTML5, dejandole lista para la implementación de la estructura del 
sitio. También se establecen los requisitos técnicos para que la Web App 
sea instalable y pueda utilizarse de manera offline.

## Estructura del proyecto

```text
lector-productos
├── index.html                    # Punto de entrada y estructura semántica principal
├── README.md
├── .gitignore
├── manifest.json
├── sw.js
├── assets/
├── css/
└── js/
    └── script.js
scanner.js
data.js
zxing.js
```
