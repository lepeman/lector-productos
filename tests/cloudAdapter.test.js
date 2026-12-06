/**
 * @fileoverview Suite de pruebas unityarias/integración para cloudAdapter.
 * Utiliza el corredor nativo `node:test` para verificar la consulta de productos
 * contra Supabase sin depender de la interfaz gráfica.
 * 
 * @module test/cloudAdapter.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cloudAdapter } from '../js/adapters/cloudAdapter.js';

describe('cloudAdapter', () => {
    it('debe encontrar un producto cuando su código está dentro de una lista separada por comas', async () => {
        const CODIGO_REAL = '7891317028961';
        
        const result = await cloudAdapter.fetchByCode(CODIGO_REAL);

        assert.ok(result !== null, 'Debería devolver el objeto del producto');
        assert.ok(result.barras.includes(CODIGO_REAL), 'La columna barras debe contener el código buscado');
    });

    it('debe devolver null si se busca una subcadena parcial (evitar falsos positivos)', async () => {
        const SUBCADENA = '780';

        const result = await cloudAdapter.fetchByCode(SUBCADENA);

        assert.strictEqual(result, null);
    });

    it('debe devolver null cuando el código no existe', async () => {
        const result = await cloudAdapter.fetchByCode('0000000000000');

        assert.strictEqual(result, null);
    });
});