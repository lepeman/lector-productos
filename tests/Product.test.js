import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Product } from '../js/models/Product.js';

describe('Product Entity', () => {
  const validData = {
    id: 101,
    internalCode: '88412',
    descriptor: 'PARACETAMOL 500 MG X 16 COMP',
    barcode: '7800012345678',
    price: 1990,
    oaiPrice: 1490,
    christmasOai: true,
    imageUrl: 'https://example.com/product.jpg',
    createdAt: '2026-12-07T15:00:00.000Z'
  };

  describe('Instanciación válida y normalización', () => {
    it('crea una instancia válida con todos los campos completos', () => {
      const product = new Product(validData);

      assert.equal(product.id, 101);
      assert.equal(product.internalCode, '88412');
      assert.equal(product.descriptor, 'PARACETAMOL 500 MG X 16 COMP');
      assert.equal(product.barcode, '7800012345678');
      assert.equal(product.price, 1990);
      assert.equal(product.oaiPrice, 1490);
      assert.equal(product.christmasOai, true);
      assert.equal(product.imageUrl, 'https://example.com/product.jpg');
      assert.equal(product.createdAt, '2026-12-07T15:00:00.000Z');
    });

    it('limpia espacios en blanco en cadenas de texto y acepta id tipo string', () => {
      const product = new Product({
        ...validData,
        id: 'uuid-9988',
        internalCode: '  88412  ',
        descriptor: '  IBUPROFENO 400 MG  ',
        barcode: '  7800099988877  ',
        imageUrl: '  https://example.com/img.png  ',
        createdAt: '  2026-12-07T15:00:00.000Z  ',
      });

      assert.equal(product.id, 'uuid-9988');
      assert.equal(product.internalCode, '88412');
      assert.equal(product.descriptor, 'IBUPROFENO 400 MG');
      assert.equal(product.barcode, '7800099988877');
      assert.equal(product.imageUrl, 'https://example.com/img.png');
      assert.equal(product.createdAt, '2026-12-07T15:00:00.000Z');
    });
  });

  describe('Valores por defecto y opcionales', () => {
    it('asigna valores por defecto cuando los opcionales vienen null o undefined', () => {
      const product = new Product({
        id: 1,
        internalCode: '1001',
        descriptor: 'PRODUCTO BASE',
        barcode: '7800000000001',
        price: null,
        oaiPrice: undefined,
        christmasOai: undefined,
        imageUrl: null,
        createdAt: '2026-12-07T15:00:00.000Z',
      });

      assert.equal(product.price, 0);
      assert.equal(product.oaiPrice, null);
      assert.equal(product.christmasOai, false);
      assert.equal(product.imageUrl, '');
    });

    it('acepta price y oaiPrice iguales a 0', () => {
      const product = new Product({
        ...validData,
        price: 0,
        oaiPrice: 0,
      });

      assert.equal(product.price, 0);
      assert.equal(product.oaiPrice, 0);
    });
  });

  describe('Validaciones de campos obligatorios y rangos', () => {
    it('lanza error si falta o es inválido id', () => {
      assert.throws(() => new Product({ ...validData, id: null }), /Product id is required/);
      assert.throws(() => new Product({ ...validData, id: '   ' }), /Product id is required/);
    });

    it('lanza error si falta o es vacío internalCode', () => {
      assert.throws(() => new Product({ ...validData, internalCode: null }), /internalCode is required/);
      assert.throws(() => new Product({ ...validData, internalCode: '   ' }), /internalCode is required/);
    });

    it('lanza error si falta o es vacío descriptor', () => {
      assert.throws(() => new Product({ ...validData, descriptor: undefined }), /descriptor is required/);
      assert.throws(() => new Product({ ...validData, descriptor: '' }), /descriptor is required/);
    });

    it('permite barcode vacío o nulo normalizándolo a cadena vacía', () => {
      const productWithNull = new Product({
       id: 10,
       internalCode: '50050',
       descriptor: 'PRODUCTO SIN EAN',
       barcode: null,
       createdAt: '2026-12-12T00:00:00.000Z',
      });

      assert.equal(productWithNull.barcode, '');
    });

    it('lanza error si falta o es vacío createdAt', () => {
      assert.throws(() => new Product({ ...validData, createdAt: null }), /createdAt is required/);
      assert.throws(() => new Product({ ...validData, createdAt: '' }), /createdAt is required/);
    });

    it('lanza error si price es negativo o no numérico', () => {
      assert.throws(() => new Product({ ...validData, price: -500 }), /price must be a non-negative number/);
      assert.throws(() => new Product({ ...validData, price: 'no-num' }), /price must be a non-negative number/);
    });

    it('lanza error si oaiPrice es negativo o no numérico', () => {
      assert.throws(() => new Product({ ...validData, oaiPrice: -10 }), /oaiPrice must be a non-negative number/);
      assert.throws(() => new Product({ ...validData, oaiPrice: 'invalido' }), /oaiPrice must be a non-negative number/);
    });
  });

  describe('Product.fromSupabase()', () => {
    it('mapea correctamente un registro crudo de Supabase', () => {
      const supabaseRow = {
        id: 205,
        internal_code: '99123',
        descriptor: 'VITAMINA C 1G EFERVESCENTE',
        barcode: '7801122334455',
        price: 3490,
        oai_price: 2790,
        christmas_oai: false,
        image_url: 'https://example.com/vitc.jpg',
        created_at: '2026-12-07T18:30:00.000Z',
      };

      const product = Product.fromSupabase(supabaseRow);

      assert.ok(product instanceof Product);
      assert.equal(product.id, 205);
      assert.equal(product.internalCode, '99123');
      assert.equal(product.descriptor, 'VITAMINA C 1G EFERVESCENTE');
      assert.equal(product.barcode, '7801122334455');
      assert.equal(product.price, 3490);
      assert.equal(product.oaiPrice, 2790);
      assert.equal(product.christmasOai, false);
      assert.equal(product.imageUrl, 'https://example.com/vitc.jpg');
      assert.equal(product.createdAt, '2026-12-07T18:30:00.000Z');
    });

    it('lanza error si recibe un registro nulo o no objeto', () => {
      assert.throws(() => Product.fromSupabase(null), /Invalid database record/);
      assert.throws(() => Product.fromSupabase(undefined), /Invalid database record/);
      assert.throws(() => Product.fromSupabase('texto'), /Invalid database record/);
    });
  });
});
