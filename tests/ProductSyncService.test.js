import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Product } from '../js/models/Product.js';
import { ProductSyncService } from '../js/services/ProductSyncService.js';

/**
 * Crea un mock en memoria compatible con la interfaz Storage (getItem, setItem, removeItem).
 */
function createMockMetaStorage(initialData = {}) {
    const store = new Map(Object.entries(initialData));
    return {
        getItem(key) {
            return store.has(key) ? store.get(key) : null;
        },
        setItem(key, value) {
            store.set(key, String(value));
        },
        removeItem(key) {
            store.delete(key);
        },
    };
}

/**
 * Crea un mock en memoria del adaptador local (count, saveBatch, clear).
 */
function createMockLocalStore(initialRecords = []) {
    const records = new Map(initialRecords.map((p) => [p.id, p]));
    const savedBatches = [];
    let clearCalledCount = 0;

    return {
        savedBatches,
        get clearCalledCount() {
            return clearCalledCount;
        },
        async count() {
            return records.size;
        },
        async saveBatch(products) {
            savedBatches.push(products);
            for (const product of products) {
                records.set(product.id, product);
            }
            return products.length;
        },
        async clear() {
            clearCalledCount += 1;
            records.clear();
        },
    };
}

/**
 * Genera una fila cruda estilo Supabase para pruebas.
 */
function buildSupabaseRow(id, timestamp = '2026-12-09T12:00:00.000Z') {
    return {
        id,
        internal_code: `COD-${id}`,
        descriptor: `PRODUCTO DE PRUEBA ${id}`,
        barcode: `7800000000${String(id).padStart(3, '0')}`,
        price: 1000 + id,
        oai_price: null,
        christmas_oai: false,
        image_url: '',
        created_at: timestamp,
        updated_at: timestamp,
    };
}

describe('ProductSyncService', () => {
    let metaStorage;
    let localStore;

    beforeEach(() => {
        metaStorage = createMockMetaStorage();
        localStore = createMockLocalStore();
    });

    describe('Validaciones del constructor', () => {
        it('lanza error si falta remoteSource o no implementa fetchBatch', () => {
            assert.throws(
                () => new ProductSyncService({ remoteSource: null, localStore, metaStorage }),
                /requires a remoteSource/
            );
            assert.throws(
                () => new ProductSyncService({ remoteSource: {}, localStore, metaStorage }),
                /requires a remoteSource/
            );
        });

        it('lanza error si falta localStore o no implementa saveBatch / count', () => {
            const remoteSource = { fetchBatch: async () => ({ rows: [], total: 0 }) };

            assert.throws(
                () => new ProductSyncService({ remoteSource, localStore: null, metaStorage }),
                /requires a valid localStore/
            );
            assert.throws(
                () => new ProductSyncService({ remoteSource, localStore: { count: async () => 0 }, metaStorage }),
                /requires a valid localStore/
            );
        });

        it('lanza error si pageSize no es un entero positivo', () => {
            const remoteSource = { fetchBatch: async () => ({ rows: [], total: 0 }) };

            assert.throws(
                () => new ProductSyncService({ remoteSource, localStore, metaStorage, pageSize: 0 }),
                /pageSize must be a positive integer/
            );
            assert.throws(
                () => new ProductSyncService({ remoteSource, localStore, metaStorage, pageSize: -10 }),
                /pageSize must be a positive integer/
            );
            assert.throws(
                () => new ProductSyncService({ remoteSource, localStore, metaStorage, pageSize: 2.5 }),
                /pageSize must be a positive integer/
            );
        });
    });

    describe('Sincronización completa paginada (primer uso)', () => {
        it('descarga todas las páginas, transforma a Product, guarda en lotes y reporta progreso', async () => {
            const allRows = [
                buildSupabaseRow(1, '2026-12-09T10:00:00.000Z'),
                buildSupabaseRow(2, '2026-12-09T10:05:00.000Z'),
                buildSupabaseRow(3, '2026-12-09T10:15:00.000Z'),
                buildSupabaseRow(4, '2026-12-09T10:10:00.000Z'),
                buildSupabaseRow(5, '2026-12-09T10:20:00.000Z'),
            ];

            const fetchCalls = [];
            const remoteSource = {
                async fetchBatch({ from, to, updatedAfter }) {
                    fetchCalls.push({ from, to, updatedAfter });
                    return {
                        rows: allRows.slice(from, to + 1),
                        total: allRows.length,
                    };
                },
            };

            const service = new ProductSyncService({
                remoteSource,
                localStore,
                metaStorage,
                pageSize: 2,
            });

            const progressEvents = [];
            const result = await service.sync({
                onProgress: (info) => progressEvents.push(info),
            });

            // 5 registros con pageSize = 2 => 3 llamadas: [0..1], [2..3], [4..5]
            assert.equal(fetchCalls.length, 3);
            assert.deepEqual(fetchCalls[0], { from: 0, to: 1, updatedAfter: null });
            assert.deepEqual(fetchCalls[1], { from: 2, to: 3, updatedAfter: null });
            assert.deepEqual(fetchCalls[2], { from: 4, to: 5, updatedAfter: null });

            // Verifica que cada lote guardado contenga instancias Product
            assert.equal(localStore.savedBatches.length, 3);
            assert.ok(localStore.savedBatches[0][0] instanceof Product);
            assert.equal(await localStore.count(), 5);

            // Verifica progreso acumulado
            assert.deepEqual(progressEvents, [
                { loaded: 2, total: 5, isFullSync: true },
                { loaded: 4, total: 5, isFullSync: true },
                { loaded: 5, total: 5, isFullSync: true },
            ]);

            // Verifica resultado y persistencia de la marca temporal máxima
            assert.deepEqual(result, {
                syncedCount: 5,
                isFullSync: true,
                lastSyncAt: '2026-12-09T10:20:00.000Z',
            });
            assert.equal(service.getLastSyncAt(), '2026-12-09T10:20:00.000Z');
        });
    });

    describe('Sincronización incremental y forceFullSync', () => {
        it('ejecuta descarga incremental usando updatedAfter cuando ya existen datos locales', async () => {
            const existingProduct = Product.fromSupabase(buildSupabaseRow(1, '2026-12-09T10:00:00.000Z'));
            localStore = createMockLocalStore([existingProduct]);
            metaStorage = createMockMetaStorage({
                lector_productos_last_sync_at: '2026-12-09T10:00:00.000Z',
            });

            let receivedParams = null;
            const remoteSource = {
                async fetchBatch(params) {
                    receivedParams = params;
                    return {
                        rows: [buildSupabaseRow(2, '2026-12-09T11:30:00.000Z')],
                        total: 1,
                    };
                },
            };

            const service = new ProductSyncService({
                remoteSource,
                localStore,
                metaStorage,
                pageSize: 100,
            });

            const result = await service.sync();

            assert.deepEqual(receivedParams, {
                from: 0,
                to: 99,
                updatedAfter: '2026-12-09T10:00:00.000Z',
            });
            assert.equal(result.isFullSync, false);
            assert.equal(result.syncedCount, 1);
            assert.equal(result.lastSyncAt, '2026-12-09T11:30:00.000Z');
            assert.equal(await localStore.count(), 2);
        });

        it('mantiene el timestamp anterior si la sincronización incremental no encuentra cambios nuevos', async () => {
            const existingProduct = Product.fromSupabase(buildSupabaseRow(1, '2026-12-09T10:00:00.000Z'));
            localStore = createMockLocalStore([existingProduct]);
            metaStorage = createMockMetaStorage({
                lector_productos_last_sync_at: '2026-12-09T10:00:00.000Z',
            });

            const remoteSource = {
                async fetchBatch() {
                    return { rows: [], total: 0 };
                },
            };

            const service = new ProductSyncService({ remoteSource, localStore, metaStorage });
            const result = await service.sync();

            assert.equal(result.syncedCount, 0);
            assert.equal(result.isFullSync, false);
            assert.equal(result.lastSyncAt, '2026-12-09T10:00:00.000Z');
        });

        it('limpia el almacén local y fuerza descarga completa cuando forceFullSync es true', async () => {
            const existingProduct = Product.fromSupabase(buildSupabaseRow(1, '2026-12-09T10:00:00.000Z'));
            localStore = createMockLocalStore([existingProduct]);
            metaStorage = createMockMetaStorage({
                lector_productos_last_sync_at: '2026-12-09T10:00:00.000Z',
            });

            let receivedUpdatedAfter = 'not-called';
            const remoteSource = {
                async fetchBatch({ updatedAfter }) {
                    receivedUpdatedAfter = updatedAfter;
                    return {
                        rows: [buildSupabaseRow(10, '2026-12-09T12:00:00.000Z')],
                        total: 1,
                    };
                },
            };

            const service = new ProductSyncService({ remoteSource, localStore, metaStorage });
            const result = await service.sync({ forceFullSync: true });

            assert.equal(localStore.clearCalledCount, 1);
            assert.equal(receivedUpdatedAfter, null);
            assert.equal(result.isFullSync, true);
            assert.equal(await localStore.count(), 1);
        });
    });

    describe('Concurrencia y manejo de errores', () => {
        it('rechaza una segunda llamada a sync() mientras hay una sincronización en curso', async () => {
            let resolveFetch;
            const remoteSource = {
                fetchBatch() {
                    return new Promise((resolve) => {
                        resolveFetch = resolve;
                    });
                },
            };

            const service = new ProductSyncService({ remoteSource, localStore, metaStorage });
            const firstSyncPromise = service.sync();

            await assert.rejects(
                () => service.sync(),
                /synchronization process is already running/
            );

            resolveFetch({ rows: [], total: 0 });
            await firstSyncPromise;
        });

        it('libera la bandera isSyncing incluso si ocurre un error en la descarga', async () => {
            const remoteSource = {
                async fetchBatch() {
                    throw new Error('Network timeout');
                },
            };

            const service = new ProductSyncService({ remoteSource, localStore, metaStorage });

            await assert.rejects(() => service.sync(), /Network timeout/);
            assert.equal(service.isSyncing, false);
        });
    });
});