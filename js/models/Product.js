/**
 * @fileoverview Entidad de dominio Product.
 * Encapsula la estructura, validaciones y normalización de un producto,
 * actuando como frontera en tre la base de datos (snake_case) y la aplicación.
 * 
 * @module models/Product
 */

export class Product {
    /**
     * @param {Object} data
     * @param {number|string} data.id
     * @param {string} data.internalCode
     * @param {string} data.descriptor
     * @param {string} data.barcode
     * @param {number} [data.price=0]
     * @param {number|null} [data.oaiPrice=false]
     * @param {boolean} [data.christmasOai=false]
     * @param {string} [data.imageUrl='']
     * @param {string} data.createdAt
     */
    constructor({
        id,
        internalCode,
        descriptor,
        barcode,
        price = 0,
        oaiPrice = null,
        christmasOai = false,
        imageUrl = '',
        createdAt,
    }) {
        if (id === null || id === undefined || String(id).trim() === '') {
            throw new Error('Product id is required.');
        }

        const cleanInternalCode = String(internalCode ?? '').trim();
        if (!cleanInternalCode) {
            throw new Error('Product internalCode is required.');
        }

        const cleanDescriptor = String(descriptor ?? '').trim();
        if (!cleanDescriptor) {
            throw new Error('Product descriptor is required');
        }

        const cleanBarcode = String(barcode ?? '').trim();
        if (!cleanBarcode) {
            throw new Error('Product barcode is required.');
        }

        const cleanCreatedAt = String(createdAt ?? '').trim();

        if (!cleanCreatedAt) {
            throw new Error('Product createdAt is required.');
        }

        const rawPrice = price === null || price === undefined ? 0 : Number(price);
        if (Number.isNaN(rawPrice) || rawPrice < 0) {
            throw new Error('Product price must be a non-negative number or null.');
        }

        let parsedOaiPrice = null;
        if (oaiPrice !== null && oaiPrice !== undefined) {
            const numericOaiPrice = Number(oaiPrice);
            if (Number.isNaN(numericOaiPrice) || numericOaiPrice < 0) {
                throw new Error('Product oaiPrice must be a non-negative number or null.');
            }
            parsedOaiPrice = numericOaiPrice;
        }

        this.id = id;
        this.internalCode = cleanInternalCode;
        this.descriptor = cleanDescriptor;
        this.barcode = cleanBarcode;
        this.price = rawPrice;
        this.oaiPrice = parsedOaiPrice;
        this.christmasOai = Boolean(christmasOai);
        this.imageUrl = imageUrl === null || imageUrl === undefined ? '' : String(imageUrl).trim();
        this.createdAt = cleanCreatedAt;
    }

    /**
     * Transforma un registro crudo de Supabase (snake_case) en una instancia de Product.
     * @param {Object} row
     * @returns {Product}
     */
    static fromSupabase(row) {
        if (!row || typeof row !== 'object') {
            throw new Error('Invalid database record provided to Product.fromSupabase.');
        }

        return new Product({
            id: row.id,
            internalCode: row.internal_code,
            descriptor: row.descriptor,
            barcode: row.barcode,
            price: row.price,
            oaiPrice: row.oai_price,
            christmasOai: row.christmas_oai,
            imageUrl: row.image_url,
            createdAt: row.created_at,
        });
    }
}
