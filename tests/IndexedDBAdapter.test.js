import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Product } from '../js/models/Product.js';
import { IndexedDBAdapter } from '../js/adapters/IndexedDBAdapter.js';

/**
 * Crea un mock ligero en memoria de IDBFactory para pruebas unitarias aisladas en Node.js.
 * Simula apertura, creación de stores/índices, transacciones, put, get por índice, count y clear.
 */
function createMockIndexedDB({ failOnOpen = false, failOnTransaction = false } = {}) {
    const databases = new Map();

    return {
        open(dbName, dbVersion) {
            const request = {
                result: null,
                error: null,
                onupgradeneeded: null,
                onsuccess: null,
                onerror: null,
            };

            queueMicrotask(() => {
                if (failOnOpen) {
                    request.error = new Error('Simulated open error');
                    request.onerror?.({ target: request });
                    return;
                }

                let isNew = false;
                if (!databases.has(dbName)) {
                    databases.set(dbName, {
                        name: dbName,
                        version: dbVersion,
                        stores: new Map(),
                    });
                    isNew = true;
                }

                const dbMeta = databases.get(dbName);

                const dbInstance = {
                    name: dbMeta.name,
                    version: dbMeta.version,
                    closed: false,
                    objectStoreNames: {
                        contains: (name) => dbMeta.stores.has(name),
                    },
                    createObjectStore(storeName, { keyPath }) {
                        const storeMeta = {
                            keyPath,
                            records: new Map(),
                            indexes: new Map(),
                        };
                        dbMeta.stores.set(storeName, storeMeta);

                        return {
                            createIndex(indexName, keyPathName, options) {
                                storeMeta.indexes.set(indexName, { keyPath: keyPathName, options });
                            },
                        };
                    },
                    transaction(storeName) {
                        const storeMeta = dbMeta.stores.get(storeName);
                        const tx = {
                            error: null,
                            oncomplete: null,
                            onerror: null,
                            onabort: null,
                            aborted: false,
                            abort() {
                                this.aborted = true;
                                queueMicrotask(() => this.onabort?.());
                            },
                            objectStore() {
                                return {
                                    put(record) {
                                        if (failOnTransaction) {
                                            tx.error = new Error('Simulated write error');
                                            queueMicrotask(() => tx.onerror?.());
                                            return;
                                        }
                                        storeMeta.records.set(record[storeMeta.keyPath], structuredClone(record));
                                    },
                                    index(indexName) {
                                        const idxMeta = storeMeta.indexes.get(indexName);
                                        return {
                                            get(value) {
                                                const req = { result: undefined, error: null, onsuccess: null, onerror: null };
                                                queueMicrotask(() => {
                                                    if (failOnTransaction) {
                                                        req.error = new Error('Simulated index query error');
                                                        req.onerror?.();
                                                        return;
                                                    }
                                                    for (const record of storeMeta.records.values()) {
                                                        const indexedValue = record[idxMeta.keyPath];
                                                        const isMatch = idxMeta.options?.multiEntry && Array.isArray(indexedValue)
                                                            ? indexedValue.includes(value)
                                                            : indexedValue === value;

                                                        if (isMatch) {
                                                            req.result = structuredClone(record);
                                                            break;
                                                        }
                                                    }
                                                    req.onsuccess?.();
                                                });
                                                return req;
                                            },
                                        };
                                    },
                                    count() {
                                        const req = { result: 0, error: null, onsuccess: null, onerror: null };
                                        queueMicrotask(() => {
                                            if (failOnTransaction) {
                                                req.error = new Error('Simulated count error');
                                                req.onerror?.();
                                                return;
                                            }
                                            req.result = storeMeta.records.size;
                                            req.onsuccess?.();
                                        });
                                        return req;
                                    },
                                    clear() {
                                        const req = { error: null, onsuccess: null, onerror: null };
                                        queueMicrotask(() => {
                                            if (failOnTransaction) {
                                                req.error = new Error('Simulated clear error');
                                                req.onerror?.();
                                                return;
                                            }
                                            storeMeta.records.clear();
                                            req.onsuccess?.();
                                        });
                                        return req;
                                    },
                                };
                            },
                        };

                        queueMicrotask(() => {
                            if (!tx.aborted && !failOnTransaction) {
                                tx.oncomplete?.();
                            }
                        });

                        return tx;
                    },
                    close() {
                        this.closed = true;
                    },
                };

                request.result = dbInstance;

                if (isNew && typeof request.onupgradeneeded === 'function') {
                    request.onupgradeneeded({ target: request });
                }

                request.onsuccess?.({ target: request });
            });

            return request;
        },
    };
}

describe('IndexedDBAdapter', () => {
    /** @type {IndexedDBAdapter} */
    let adapter;

    const sampleProducts = [
        new Product({
            id: 1,
            internalCode: '10010',
            descriptor: 'PARACETAMOL 500 MG X 16 COMP',
            barcode: '7800011111111',
            price: 1990,
            oaiPrice: 1490,
            christmasOai: false,
            imageUrl: 'https://example.com/1.jpg',
            createdAt: '2026-12-09T10:00:00.000Z',
        }),
        new Product({
            id: 2,
            internalCode: '20020',
            descriptor: 'IBUPROFENO 400 MG X 20 COMP',
            barcode: '7800022222222, 7800033333333',
            price: 2590,
            oaiPrice: null,
            christmasOai: true,
            imageUrl: '',
            createdAt: '2026-12-09T10:05:00.000Z',
        }),
    ];

    beforeEach(() => {
        const mockIDB = createMockIndexedDB();
        adapter = new IndexedDBAdapter({ indexedDBFactory: mockIDB });
    });

    afterEach(() => {
        adapter?.close();
    });

    describe('Inicialización y conexión', () => {
        it('lanza error si IndexedDB no está disponible en el entorno', () => {
            assert.throws(
                () => new IndexedDBAdapter({ indexedDBFactory: null }),
                /IndexedDB is not supported/
            );
        });

        it('abre la base de datos y crea el objectStore con sus índices', async () => {
            const db = await adapter.open();
            assert.equal(db.name, 'products_reader_db');
            assert.equal(db.objectStoreNames.contains('products'), true);
        });

        it('reutiliza la conexión activa en llamadas sucesivas a open()', async () => {
            const first = await adapter.open();
            const second = await adapter.open();
            assert.strictEqual(first, second);
        });

        it('rechaza la promesa si falla la apertura de la base de datos', async () => {
            const failingAdapter = new IndexedDBAdapter({
                indexedDBFactory: createMockIndexedDB({ failOnOpen: true }),
            });

            await assert.rejects(() => failingAdapter.open(), /Failed to open IndexedDB/);
        });
    });

    describe('saveBatch()', () => {
        it('guarda un lote de instancias Product y retorna la cantidad insertada', async () => {
            const savedCount = await adapter.saveBatch(sampleProducts);
            const totalInStore = await adapter.count();

            assert.equal(savedCount, 2);
            assert.equal(totalInStore, 2);
        });

        it('retorna 0 sin abrir transacción si el arreglo está vacío', async () => {
            const savedCount = await adapter.saveBatch([]);
            assert.equal(savedCount, 0);
        });

        it('lanza error si el argumento no es un arreglo', async () => {
            await assert.rejects(() => adapter.saveBatch(null), /expects an array/);
            await assert.rejects(() => adapter.saveBatch('invalido'), /expects an array/);
        });

        it('aborta la transacción si algún elemento no es instancia de Product', async () => {
            const invalidBatch = [sampleProducts[0], { id: 99, descriptor: 'objeto plano' }];

            await assert.rejects(
                () => adapter.saveBatch(invalidBatch),
                /must be instances of Product/
            );
        });
    });

    describe('Consultas por índice (getByBarcode y getByInternalCode)', () => {
        beforeEach(async () => {
            await adapter.saveBatch(sampleProducts);
        });

        it('encuentra un producto por código de barras y devuelve una instancia de Product', async () => {
            const found = await adapter.getByBarcode('7800022222222');

            assert.ok(found instanceof Product);
            assert.equal(found.id, 2);
            assert.equal(found.internalCode, '20020');
            assert.equal(found.christmasOai, true);
        });

        it('encuentra un producto usando cualquiera de sus códigos separados por coma', async () => {
            const firstCodeMatch = await adapter.getByBarcode('7800022222222');
            const secondCodeMatch = await adapter.getByBarcode('7800033333333');

            assert.equal(firstCodeMatch?.id, 2);
            assert.equal(secondCodeMatch?.id, 2);
        });

        it('limpia espacios en el código de barras antes de consultar', async () => {
            const found = await adapter.getByBarcode('  7800011111111  ');
            assert.equal(found?.id, 1);
        });

        it('devuelve null si el código de barras no existe o viene vacío', async () => {
            assert.equal(await adapter.getByBarcode('9999999999999'), null);
            assert.equal(await adapter.getByBarcode('   '), null);
            assert.equal(await adapter.getByBarcode(null), null);
        });

        it('encuentra un producto por código interno y devuelve una instancia de Product', async () => {
            const found = await adapter.getByInternalCode('10010');

            assert.ok(found instanceof Product);
            assert.equal(found.barcode, '7800011111111');
            assert.equal(found.oaiPrice, 1490);
        });

        it('devuelve null si el código interno no existe o viene vacío', async () => {
            assert.equal(await adapter.getByInternalCode('00000'), null);
            assert.equal(await adapter.getByInternalCode(''), null);
        });
    });

    describe('count(), clear() y close()', () => {
        it('vacía completamente el almacén con clear()', async () => {
            await adapter.saveBatch(sampleProducts);
            assert.equal(await adapter.count(), 2);

            await adapter.clear();
            assert.equal(await adapter.count(), 0);
        });

        it('cierra la conexión activa y libera la referencia interna', async () => {
            const db = await adapter.open();
            adapter.close();

            assert.equal(db.closed, true);
            assert.equal(adapter.db, null);
        });
    });
});