/**
 * @fileoverview Adaptador de acceso a datos remotos (Supabase).
 * Encapsula la conexión y las consultas a la nube, aislando el SDK
 * externo del resto de la lógica de negocio y de la interfaz de usuario.
 * 
 * @module adapters/cloudAdapter
 */

/** @constant {String} Llave pública (anon/publishable) protegida mediante políticas RLS */
const SUPABASE_URL = 'https://juhnufjtbwhkkealcyrg.supabase.co';

/** @constant {string} Llave pública (anon/publishable) protegida mediante políticas RLS*/
const SUPABASE_KEY = 'sb_publishable_uBmyo1xAjXS8L2vOh_9Yaw_exxi8BCA';

/**
 * Crea una instancia del adaptador remoto inyectando el cliente de Supabase.
 * Permite ejecutar pruebas unitarias en Node.js sin depender de importaciones CDN.
 * 
 * @param {Object} supabase - Cliente inicializado de Supabase.
 * @returns {{ fetchBatch: Function, fetchByCode: Function }}
 */
export function createCloudAdapter(supabase) {
    if (!supabase || typeof supabase.from !== 'function') {
        throw new Error('createCloudAdapter requires a valid Supabase client instance.');
    }

    return {
        /**
         * Descarga un bloque paginado de productos desde Supabase.
         * Utilizado por ProductSyncService para la carga inicial e incremental.
         *
         * @async
         * @param {Object} params
         * @param {number} params.from - Índice inicial inclusivo (0-based).
         * @param {number} params.to - Índice final inclusivo.
         * @param {string|null} [params.updatedAfter=null] - Timestamp ISO para descarga delta.
         * @returns {Promise<{ rows: Object[], total: number|null }>}
         */
        async fetchBatch({ from, to, updatedAfter = null }) {
            let query = supabase
                .from('products')
                .select('*', { count: 'exact' })
                .order('id', { ascending: true })
                .range(from, to);

            if (updatedAfter) {
                query = query.gt('updated_at', updatedAfter);
            }

            const { data, count, error } = await query;

            if (error) {
                throw new Error(`Error en la nube (fetchBatch): ${error.message}`);
            }

            return {
                rows: data ?? [],
                total: count ?? null,
            };
        },

        /**
         * Busca un producto en la tabla remota a partir de uno de sus códigos de barras.
         *
         * Dado que la columna `barcode` almacena múltiples códigos como texto separado
         * por comas (ej. "780123, 780456"), realiza primero un filtrado amplio en SQL
         * y luego valida la coincidencia exacta en memoria para evitar falsos positivos.
         *
         * @async
         * @param {string|number} barcode - Código de barras escaneado o ingresado.
         * @returns {Promise<Object|null>} Fila cruda de la base de datos o `null`.
         * @throws {Error} Si ocurre un fallo de red o de permisos en Supabase.
         */
        async fetchByCode(barcode) {
            const cleanBarcode = String(barcode ?? '').trim();
            if (!cleanBarcode) return null;

            // 1.- Filtrado inicial en la BD buscando la subcadena dentro del texto
            const { data, error } = await supabase
                .from('products')
                .select('*')
                .ilike('barcode', `%${cleanBarcode}%`);

            if (error) {
                throw new Error(`Error en la nube: ${error.message}`);
            }
            if (!data || data.length === 0) return null;

            // 2.- Validación exacta: evita que "78012" coincida por error con "78012999"
            const exactMatch = data.find((row) => {
                if (!row.barcode) return false;
                const codesArray = row.barcode.split(',').map((code) => code.trim());
                return codesArray.includes(cleanBarcode);
            });

            return exactMatch || null;
        },
    };
}

/**
 * Inicializa el adaptador por defecto cargando el SDK de Supabase desde CDN (solo navegador).
 * @async
 * @returns {Promise<{ fetchBatch: Function, fetchByCode: Function }>}
 */
export async function createDefaultCloudAdapter() {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm');
    const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
    return createCloudAdapter(supabase);
}