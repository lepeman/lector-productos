/**
 * @fileoverview Adaptador de persistencia local usando IndexedDB.
 * Permite almacenar y consultar el catálogo de productos sin conexión a internet,
 * manteniendo la frontera con la entidad de dominio Product.
 *
 * @module adapters/IndexedDBAdapter
 */

import { Product } from '../models/Product.js';

/**
 * Divide una cadena de códigos de barras separados por coma n un arreglo limpio
 * para indexación multiEntry en IndexedDB.
 *
 * @param {string} barcodeString
 * @returns {string[]}
 */
const parsedBarcodes = (barcodeString) => {
    return String(barcodeString ?? '')
	.split(',')
	.map((code) => code.trim())
	.filter(Boolean)
}

export class IndexedDBAdapter {
    /**
     * @param {Object} [options]
     * @param {string} [options.dbName='products_reader_db']
     * @param {number} [options.dbVersion=1]
     * @param {string} [options.storeName='products']
     * @param {IDBFactory} [options.indexedDBFactory=globalThis.indexedDB]
     */
    constructor({
        dbName = 'products_reader_db',
        dbVersion = 1,
        storeName = 'products',
        indexedDBFactory = globalThis.indexedDB,
    } = {}) {
        if (!indexedDBFactory) {
            throw new Error('IndexedDB is not supported or available in this environment.');
        }

        this.dbName = dbName;
        this.dbVersion = dbVersion;
        this.storeName = storeName;
        this.indexedDB = indexedDBFactory;
        /** @type {IDBDatabase|null} */
        this.db = null;
    }

    /**
     * Abre la conexión a IndexedDB y crea el esquema e índices si es la primera vez.
     * @returns {Promise<IDBDatabase>}
     */
    open() {
        if (this.db) {
            return Promise.resolve(this.db);
        }

        return new Promise((resolve, reject) => {
            const request = this.indexedDB.open(this.dbName, this.dbVersion);

            request.onupgradeneeded = (event) => {
                const db = event.target.result;

                if (!db.objectStoreNames.contains(this.storeName)) {
                    const store = db.createObjectStore(this.storeName, { keyPath: 'id' });
                    store.createIndex('barcode', 'barcodes', { unique: false, multiEntry: true });
                    store.createIndex('internalCode', 'internalCode', { unique: false });
                }
            };

            request.onsuccess = (event) => {
                this.db = event.target.result;
                resolve(this.db);
            };

            request.onerror = () => {
                reject(new Error(`Failed to open IndexedDB: ${request.error?.message || 'Unknown error'}`));
            };
        });
    }

    /**
     * Guarda o actualiza un lote de instancias Product en una única transacción.
     * @param {Product[]} products
     * @returns {Promise<number>} Cantidad de registros procesados en el lote.
     */
    async saveBatch(products) {
        if (!Array.isArray(products)) {
            throw new Error('saveBatch expects an array of Product instances.');
        }

        if (products.length === 0) {
            return 0;
        }

        const db = await this.open();

        return new Promise((resolve, reject) => {
            const tx = db.transaction(this.storeName, 'readwrite');
            const store = tx.objectStore(this.storeName);

            for (const product of products) {
                if (!(product instanceof Product)) {
                    tx.abort();
                    reject(new Error('All items in saveBatch must be instances of Product.'));
                    return;
                }

                store.put({
                    id: product.id,
                    internalCode: product.internalCode,
                    descriptor: product.descriptor,
                    barcode: product.barcode,
		            barcodes: parsedBarcodes(product.barcode),
                    price: product.price,
                    oaiPrice: product.oaiPrice,
                    christmasOai: product.christmasOai,
                    imageUrl: product.imageUrl,
                    createdAt: product.createdAt,
                });
            }

            tx.oncomplete = () => resolve(products.length);
            tx.onerror = () => reject(new Error(`Transaction failed during saveBatch: ${tx.error?.message || 'Unknown error'}`));
            tx.onabort = () => reject(new Error('Transaction aborted during saveBatch.'));
        });
    }

    /**
     * Busca un producto por su código de barras usando el índice multiEntry.
     * @param {string} barcode
     * @returns {Promise<Product|null>}
     */
    async getByBarcode(barcode) {
        const cleanBarcode = String(barcode ?? '').trim();
        if (!cleanBarcode) {
            return null;
        }

        const db = await this.open();

        return new Promise((resolve, reject) => {
            const tx = db.transaction(this.storeName, 'readonly');
            const store = tx.objectStore(this.storeName);
            const index = store.index('barcode');
            const request = index.get(cleanBarcode);

            request.onsuccess = () => {
                const record = request.result;
                resolve(record ? new Product(record) : null);
            };

            request.onerror = () => {
                reject(new Error(`Failed to query product by barcode: ${request.error?.message || 'Unknown error'}`));
            };
        });
    }

    /**
     * Busca un producto por su código interno usando el índice local.
     * @param {string} internalCode
     * @returns {Promise<Product|null>}
     */
    async getByInternalCode(internalCode) {
        const cleanCode = String(internalCode ?? '').trim();
        if (!cleanCode) {
            return null;
        }

        const db = await this.open();

        return new Promise((resolve, reject) => {
            const tx = db.transaction(this.storeName, 'readonly');
            const store = tx.objectStore(this.storeName);
            const index = store.index('internalCode');
            const request = index.get(cleanCode);

            request.onsuccess = () => {
                const record = request.result;
                resolve(record ? new Product(record) : null);
            };

            request.onerror = () => {
                reject(new Error(`Failed to query product by internalCode: ${request.error?.message || 'Unknown error'}`));
            };
        });
    }

    /**
     * Devuelve la cantidad total de productos almacenados en IndexedDB.
     * @returns {Promise<number>}
     */
    async count() {
        const db = await this.open();

        return new Promise((resolve, reject) => {
            const tx = db.transaction(this.storeName, 'readonly');
            const store = tx.objectStore(this.storeName);
            const request = store.count();

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(new Error(`Failed to count products: ${request.error?.message || 'Unknown error'}`));
        });
    }

    /**
     * Elimina todos los registros del almacén local.
     * @returns {Promise<void>}
     */
    async clear() {
        const db = await this.open();

        return new Promise((resolve, reject) => {
            const tx = db.transaction(this.storeName, 'readwrite');
            const store = tx.objectStore(this.storeName);
            const request = store.clear();

            request.onsuccess = () => resolve();
            request.onerror = () => reject(new Error(`Failed to clear products store: ${request.error?.message || 'Unknown error'}`));
        });
    }

    /**
     * Cierra la conexión activa a la base de datos.
     */
    close() {
        if (this.db) {
            this.db.close();
            this.db = null;
        }
    }
}
