/**
 * @fileoverview Caso de uso principal del catálogo de productos.
 * Orquesta la inicialización offline-first y la estrategia de búsqueda
 * local con respaldo remoto (Local-First + Cloud Fallback).
 * 
 * @module services/ProductCatalogService
 */

import { Product } from '../models/Product.js';

export class ProductCatalogService {
    /**
     * @param {Object} dependencies
     * @param {Object} dependencies.localStore - Adaptador local (IndexedDBAdapter).
     * @param {Object} dependencies.remoteSource - Adaptador remoto (cloudAdapter).
     * @param {Object} dependencies.syncService - Servicio de sincronización (ProductSyncService).
     */
    constructor({ localStore, remoteSource, syncService }) {
        if (!localStore || typeof localStore.getByBarcode !== 'function' || typeof localStore.count !== 'function') {
            throw new Error('ProductCatalogService requires a valid localStore.');
        }

        if (!remoteSource || typeof remoteSource.fetchByCode !== 'function') {
            throw new Error('ProductCatalogService requires a valid remoteSource.');
        }

        if (!syncService || typeof syncService.sync !== 'function') {
            throw new Error('ProductCatalogService requires a valid syncService.');
        }

        this.localStore = localStore;
        this.remoteSource = remoteSource;
        this.syncService = syncService;
    }

    /**
     * Evalúa el estado del catálogo local al iniciar la aplicación y decide
     * si requiere una descarga inicial bloqueante o si está listo de inmediato.
     * 
     * @param {Object} [options]
     * @param {Function} [options.onProgress] - Callback para barra de progreso en descarga inicial.
     * @param {boolean} [options.isOnline=true] - Estado de conectividad del navegador.
     * @param {Function} [options.onBackgroundSyncComplete] - Callback opcional al terminar delta sync.
     * @param {Function} [options.onBackgroundSyncError] - Callback opcional si falla delta sync.
     * @returns {Promise<{ status: string, localCount: number, syncResult?: Object }>}
     */
    async initializeCatalog({
        onProgress,
        isOnline = true,
        onBackgroundSyncComplete,
        onBackgroundSyncError
    } = {}) {
        const localCount = await this.localStore.count();

        // Primer uso: catálogo local vacío.
        if (localCount === 0) {
            if (!isOnline) {
                return {
                    status: 'OFFLINE_EMPTY',
                    localCount: 0,
                };
            }

            const syncResult = await this.syncService.sync({ onProgress });
            const updatedCount = await this.localStore.count();

            return {
                status: 'INITIAL_SYNC_COMPLETE',
                localCount: updatedCount,
                syncResult,
            };
        }

        // Uso habitual: hay datos locales -> habilitar escaneo inmediato y sincronizar delta en segundo plano
        if (isOnline && !this.syncService.isSyncing) {
            this.syncService
                .sync({ onProgress })
                .then((result) => {
                    if (typeof onBackgroundSyncComplete === 'function') {
                        onBackgroundSyncComplete(result);
                    }
                })
                .catch((error) => {
                    if (typeof onBackgroundSyncError === 'function') {
                        onBackgroundSyncError(error);
                    }
                });
        }

        return {
            status: 'READY_WITH_LOCAL_DATA',
            localCount,
        };
    }

    /**
     * Busca un producto priorizando la base local (código de baras y código interno)
     * con fallback a Supabase si hay conectividad.
     * 
     * @param {string|number} rawCode - Código escaneado o ingresado manualmente.
     * @param {Object} [options]
     * @param {boolean} [options.isOnline=true] - Estado de conectividad del navegador.
     * @returns {Promise<{ product: Product|null, source: 'local-barcode'|'local-internal'|'remote'|'none' }>}
     */
    async findProduct(rawCode, { isOnline = true } = {}) {
        const cleanCode = String(rawCode ?? '').trim();

        if (!cleanCode) {
            return { product: null, source: 'none' };
        }

        // 1.- Búsqueda local por código de barras (multiEntry)
        const byBarcode = await this.localStore.getByBarcode(cleanCode);
        if (byBarcode) {
            return { product: byBarcode, source: 'local-barcode' };
        }

        // 2.- Búsqueda local por código interno
        const byInternalCode = await this.localStore.getByInternalCode(cleanCode);
        if (byInternalCode) {
            return { product: byInternalCode, source: 'local-internal' };
        }
        
        // 3.- Fallback remoto en la nube si hay conexión
        if (isOnline) {
            const rawRemote = await this.remoteSource.fetchByCode(cleanCode);
            if (rawRemote) {
                const product = Product.fromSupabase(rawRemote);
                await this.localStore.saveBatch([product]);
                return { product, source: 'remote' };
            }
        }

        return { product: null, source: 'none' };
    }
}