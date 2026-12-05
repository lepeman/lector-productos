/**
 * @fileoverview Adaptador de acceso a datos remotos (Supabase).
 * Encapsula la conexión y las consultas a la nube, aislando el SDK
 * externo del resto de la lógica de negocio y de la interfaz de usuario.
 * 
 * @module adapters/cloudAdapter
 */

import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm';

/** @constant {String} Llave pública (anon/publishable) protegida mediante políticas RLS */
const SUPABASE_URL = 'https://juhnufjtbwhkkealcyrg.supabase.co';

/** @constant {string} Llave pública (anon/publishable) protegida mediante políticas RLS*/
const SUPABASE_KEY = 'sb_publishable_uBmyo1xAjXS8L2vOh_9Yaw_exxi8BCA';

/**
 * Instancia única del cliente de Supabase.
 * Se mantiene privada dentro de este módulo para evitar accesos directos
 * desde la UI.
 */
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

/**
 * Adaptador para operaciones de lectura en la base de datos remota.
 * @namespace cloudAdapter 
 */
export const cloudAdapter = {
    /**
     * Busca un producto en la tabla remota a partir de uno de sus códigos de barras.
     * 
     * Dado que la columna `barras` almacena múltiples códigos como texto separado
     * por comas (ej. "780123, 780456"), realiza primero un filtrado amplio en SQL
     * y luego valida la coincidencia exacta en memoria para evitar falsos positivos.
     * 
     * @async
     * @param {string|number} barcode - Código de barras EAN13 escaneado e ingresado. 
     * @returns {Promise<Object>|null} Objeto con la fila cruda de la base de datos
     * si hay coincidencias exacta, o `null` si no existe.
     * @throws {Error} Si ocurre un fallo de red o de permisos en la consulta a
     * Supabase .
     * 
     * @example
     * const rawProduct = await cloudAdapter.fetchByCode('7801234567890');
     */
    async fetchByCode(barcode) {

        const cleanBarcode = String(barcode).trim();

        // 1.- Filtrado inicial en la BD buscando la subcadena dentro del texto
        const { data, error } = await supabase
            .from('productos')
            .select('*')
            .ilike('barras', `%${cleanBarcode}%`);

        if (error) throw new Error('Error en la nube: ${error.message}');
        if (!data || data.length === 0) return null;

        // 2.- Validación exacta: evita que "78012" coincida por error con "78012999"
        const exactMatch = data.find((row) => {
            if (!row.barras) return false;
            const codesArray = row.barras.split(',').map((code) => code.trim());
            return codesArray.includes(cleanBarcode);
        });

        return exactMatch || null;
    },
}