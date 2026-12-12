import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Product } from '../js/models/Product.js';
import { ProductCatalogService } from '../js/services/ProductCatalogService.js';

function createSampleProduct(overrides = {}) {
    return new Product({
        id: 1,
        internalCode: '10010',
        descriptor: 'PARACETAMOL 500 MG X 16 COMP',
        barcode: '7800011111111',
        price: 1990,
        oaiPrice: 1490,
        christmasOai: false,
        imageUrl: '',
        createdAt: '2026-12-10T10:00:00.000Z',
        ...overrides,
    });
}

function createMocks({ localProducts = [], remoteRow = null } = {}) {
    const savedBatches = [];
    let syncCalls = 0;

    const localStore = {
        async count() {
            return localProducts.length;
        },
        async getByBarcode(code) {
            return localProducts.find((p) =>
                p.barcode.split(',').map((c) => c.trim()).includes(code)
            ) || null;
        },
        async getByInternalCode(code) {
            return localProducts.find((p) => p.internalCode === code) || null;
        },
        async saveBatch(batch) {
            savedBatches.push(batch);
            localProducts.push(...batch);
            return batch.length;
        },
    };

    const remoteSource = {
        fetchCalls: [],
        async fetchByCode(code) {
            this.fetchCalls.push(code);
            return remoteRow;
        },
    };

    const syncService = {
        isSyncing: false,
        async sync() {
            syncCalls += 1;
            const synced = createSampleProduct({ id: 99, barcode: '7809999999999' });
            localProducts.push(synced);
            return { fetched: 1, saved: 1 };
        },
        getSyncCallCount: () => syncCalls,
    };

    return { localStore, remoteSource, syncService, savedBatches };
}

describe('ProductCatalogService', () => {
    describe('Validaciones del constructor', () => {
        it('lanza error si falta alguna dependencia obligatoria', () => {
            const { localStore, remoteSource, syncService } = createMocks();

            assert.throws(() => new ProductCatalogService({}), /localStore/);
            assert.throws(() => new ProductCatalogService({ localStore }), /remoteSource/);
            assert.throws(
                () => new ProductCatalogService({ localStore, remoteSource }),
                /syncService/
            );
            assert.doesNotThrow(
                () => new ProductCatalogService({ localStore, remoteSource, syncService })
            );
        });
    });

    describe('initializeCatalog()', () => {
        it('retorna OFFLINE_EMPTY si la base local está vacía y no hay conexión', async () => {
            const mocks = createMocks({ localProducts: [] });
            const service = new ProductCatalogService(mocks);

            const result = await service.initializeCatalog({ isOnline: false });

            assert.deepEqual(result, { status: 'OFFLINE_EMPTY', localCount: 0 });
            assert.equal(mocks.syncService.getSyncCallCount(), 0);
        });

        it('ejecuta descarga inicial bloqueante cuando la base local está vacía y hay red', async () => {
            const mocks = createMocks({ localProducts: [] });
            const service = new ProductCatalogService(mocks);

            const result = await service.initializeCatalog({ isOnline: true });

            assert.equal(result.status, 'INITIAL_SYNC_COMPLETE');
            assert.equal(result.localCount, 1);
            assert.equal(mocks.syncService.getSyncCallCount(), 1);
        });

        it('retorna READY_WITH_LOCAL_DATA de inmediato cuando ya existen productos locales', async () => {
            const existing = createSampleProduct();
            const mocks = createMocks({ localProducts: [existing] });
            const service = new ProductCatalogService(mocks);

            const result = await service.initializeCatalog({ isOnline: true });

            assert.deepEqual(result, {
                status: 'READY_WITH_LOCAL_DATA',
                localCount: 1,
            });
        });
    });

    describe('findProduct()', () => {
        it('encuentra primero en local por código de barras sin consultar la nube', async () => {
            const product = createSampleProduct({ barcode: '780111, 780222' });
            const mocks = createMocks({ localProducts: [product] });
            const service = new ProductCatalogService(mocks);

            const result = await service.findProduct('  780222  ', { isOnline: true });

            assert.equal(result.source, 'local-barcode');
            assert.equal(result.product?.id, 1);
            assert.equal(mocks.remoteSource.fetchCalls.length, 0);
        });

        it('encuentra en local por código interno si no coincide ningún código de barras', async () => {
            const product = createSampleProduct({ internalCode: '55443' });
            const mocks = createMocks({ localProducts: [product] });
            const service = new ProductCatalogService(mocks);

            const result = await service.findProduct('55443', { isOnline: true });

            assert.equal(result.source, 'local-internal');
            assert.equal(result.product?.internalCode, '55443');
            assert.equal(mocks.remoteSource.fetchCalls.length, 0);
        });

        it('consulta en la nube como fallback si no existe en local, lo guarda en IndexedDB y lo devuelve', async () => {
            const remoteRow = {
                id: 500,
                internal_code: '90090',
                descriptor: 'PRODUCTO NUEVO NUBE',
                barcode: '7805555555555',
                price: 3990,
                oai_price: 2990,
                christmas_oai: false,
                image_url: null,
                created_at: '2026-12-11T12:00:00.000Z',
            };
            const mocks = createMocks({ localProducts: [], remoteRow });
            const service = new ProductCatalogService(mocks);

            const result = await service.findProduct('7805555555555', { isOnline: true });

            assert.equal(result.source, 'remote');
            assert.ok(result.product instanceof Product);
            assert.equal(result.product.id, 500);
            assert.equal(mocks.savedBatches.length, 1);
        });

        it('no intenta consultar la nube cuando isOnline es false y devuelve none', async () => {
            const mocks = createMocks({
                localProducts: [],
                remoteRow: { id: 500, barcode: '7805555555555' },
            });
            const service = new ProductCatalogService(mocks);

            const result = await service.findProduct('7805555555555', { isOnline: false });

            assert.deepEqual(result, { product: null, source: 'none' });
            assert.equal(mocks.remoteSource.fetchCalls.length, 0);
        });
    });
});