/**
 * @fileoverview Servicio de sincronización del catálogo de productos.
 * Coordina la descarga paginada desde la fuente remota (Supabase) hacia
 * el almacenamiento local (IndexedDB) para habilitar el funcionamiento offline.
 *
 * @module services/ProductSyncService
 */

import { Product } from '../models/Product.js';

const DEFAULT_LAST_SYNC_KEY = 'lector_productos_last_sync_at';

export class ProductSyncService {
    /**
     * @param {Object} dependencies
     * @param {Object} dependencies.remoteSource - Adaptador remoto con método fetchBatch({ from, to, updatedAfter }).
     * @param {import('../adapters/IndexedDBAdapter.js').IndexedDBAdapter} dependencies.localStore - Adaptador local IndexedDB.
     * @param {Storage} [dependencies.metaStorage=globalThis.localStorage] - Almacenamiento clave-valor para metadatos de sincronización.
     * @param {number} [dependencies.pageSize=5000] - Cantidad de registros por página en cada consulta.
     * @param {string} [dependencies.lastSyncKey='lector_productos_last_sync_at']
     */
    constructor({
        remoteSource,
        localStore,
        metaStorage = globalThis.localStorage,
        pageSize = 5000,
        lastSyncKey = DEFAULT_LAST_SYNC_KEY,
    }) {
        if (!remoteSource || typeof remoteSource.fetchBatch !== 'function') {
            throw new Error('ProductSyncService requires a remoteSource with a fetchBatch method.');
        }

        if (!localStore || typeof localStore.saveBatch !== 'function' || typeof localStore.count !== 'function') {
            throw new Error('ProductSyncService requires a valid localStore adapter.');
        }

        if (!Number.isInteger(pageSize) || pageSize <= 0) {
            throw new Error('pageSize must be a positive integer.');
        }

        this.remoteSource = remoteSource;
        this.localStore = localStore;
        this.metaStorage = metaStorage;
        this.pageSize = pageSize;
        this.lastSyncKey = lastSyncKey;
        this.isSyncing = false;
    }

    /**
     * Obtiene la fecha ISO de la última sincronización exitosa.
     * @returns {string|null}
     */
    getLastSyncAt() {
        return this.metaStorage?.getItem(this.lastSyncKey) ?? null;
    }

    /**
     * Ejecuta la sincronización completa (primer uso) o incremental (usos posteriores).
     *
     * @param {Object} [options]
     * @param {function({ loaded: number, total: number|null, isFullSync: boolean }): void} [options.onProgress]
     * @param {boolean} [options.forceFullSync=false]
     * @returns {Promise<{ syncedCount: number, isFullSync: boolean, lastSyncAt: string }>}
     */
    async sync({ onProgress, forceFullSync = false } = {}) {
        if (this.isSyncing) {
            throw new Error('A synchronization process is already running.');
        }

        this.isSyncing = true;

        try {
            if (forceFullSync && typeof this.localStore.clear === 'function') {
                await this.localStore.clear();
                this.metaStorage?.removeItem(this.lastSyncKey);
            }

            const localCount = await this.localStore.count();
            const previousSyncAt = this.getLastSyncAt();
            const isFullSync = forceFullSync || localCount === 0 || !previousSyncAt;
            const updatedAfter = isFullSync ? null : previousSyncAt;

            let offset = 0;
            let loaded = 0;
            let totalRecords = null;
            let maxTimestamp = previousSyncAt;

            while (true) {
                const from = offset;
                const to = offset + this.pageSize - 1;

                const { rows, total } = await this.remoteSource.fetchBatch({
                    from,
                    to,
                    updatedAfter,
                });

                if (typeof total === 'number') {
                    totalRecords = total;
                }

                if (!Array.isArray(rows) || rows.length === 0) {
                    break;
                }

                const products = rows.map((row) => {
                    const rowTimestamp = row.updated_at ?? row.created_at;
                    if (rowTimestamp && (!maxTimestamp || rowTimestamp > maxTimestamp)) {
                        maxTimestamp = rowTimestamp;
                    }
                    return Product.fromSupabase(row);
                });

                await this.localStore.saveBatch(products);

                loaded += products.length;
                offset += rows.length;

                if (typeof onProgress === 'function') {
                    onProgress({
                        loaded,
                        total: totalRecords,
                        isFullSync,
                    });
                }

                if (rows.length < this.pageSize) {
                    break;
                }
            }

            const finalSyncAt = maxTimestamp || new Date().toISOString();
            this.metaStorage?.setItem(this.lastSyncKey, finalSyncAt);

            return {
                syncedCount: loaded,
                isFullSync,
                lastSyncAt: finalSyncAt,
            };
        } finally {
            this.isSyncing = false;
        }
    }
}