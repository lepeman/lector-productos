/**
 * @fileoverview Suite de pruebas unitarias/integración para cloudAdapter.
 * Utiliza el corredor nativo `node:test` para verificar la consulta de productos
 * contra Supabase sin depender de la interfaz gráfica.
 * 
 * @module test/cloudAdapter.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createCloudAdapter } from '../js/adapters/cloudAdapter.js';

/**
 * Crea un mock encadenable del cliente de Supabase para verificar consultas sin red.
 */
function createMockSupabase({ data = [], count = null, error = null } = {}) {
    const recordedCalls = [];

    const queryBuilder = {
        select(columns, options) {
            recordedCalls.push({ method: 'select', args: [columns, options] });
            return this;
        },
        order(column, options) {
            recordedCalls.push({ method: 'order', args: [column, options] });
            return this;
        },
        range(from, to) {
            recordedCalls.push({ method: 'range', args: [from, to] });
            return this;
        },
        gt(column, value) {
            recordedCalls.push({ method: 'gt', args: [column, value] });
            return this;
        },
        ilike(column, pattern) {
            recordedCalls.push({ method: 'ilike', args: [column, pattern] });
            return this;
        },
        then(resolve) {
            resolve({ data, count, error });
        },
    };

    const client = {
        recordedCalls,
        from(table) {
            recordedCalls.push({ method: 'from', args: [table] });
            return queryBuilder;
        },
    };

    return client;
}

describe('cloudAdapter', () => {
    describe('createCloudAdapter()', () => {
        it('lanza error si no recibe un cliente de Supabase válido', () => {
            assert.throws(() => createCloudAdapter(null), /requires a valid Supabase client/);
            assert.throws(() => createCloudAdapter({}), /requires a valid Supabase client/);
        });
    });

    describe('fetchBatch()', () => {
        it('consulta la tabla products paginada por id y retorna rows y total', async () => {
            const mockRows = [
                { id: 1, descriptor: 'PRODUCTO 1', barcode: '780111' },
                { id: 2, descriptor: 'PRODUCTO 2', barcode: '780222' },
            ];
            const supabase = createMockSupabase({ data: mockRows, count: 62394 });
            const adapter = createCloudAdapter(supabase);

            const result = await adapter.fetchBatch({ from: 0, to: 4999 });

            assert.deepEqual(result, { rows: mockRows, total: 62394 });
            assert.deepEqual(supabase.recordedCalls, [
                { method: 'from', args: ['products'] },
                { method: 'select', args: ['*', { count: 'exact' }] },
                { method: 'order', args: ['id', { ascending: true }] },
                { method: 'range', args: [0, 4999] },
            ]);
        });

        it('aplica filtro gt("updated_at", updatedAfter) en sincronización incremental', async () => {
            const supabase = createMockSupabase({ data: [], count: 0 });
            const adapter = createCloudAdapter(supabase);

            await adapter.fetchBatch({
                from: 0,
                to: 99,
                updatedAfter: '2026-12-10T00:00:00.000Z',
            });

            assert.deepEqual(supabase.recordedCalls.at(-1), {
                method: 'gt',
                args: ['updated_at', '2026-12-10T00:00:00.000Z'],
            });
        });

        it('lanza un error descriptivo si Supabase devuelve error', async () => {
            const supabase = createMockSupabase({
                error: { message: 'JWT expired' },
            });
            const adapter = createCloudAdapter(supabase);

            await assert.rejects(
                () => adapter.fetchBatch({ from: 0, to: 10 }),
                /Error en la nube \(fetchBatch\): JWT expired/
            );
        });
    });

    describe('fetchByCode()', () => {
        it('encuentra coincidencia exacta dentro de códigos separados por coma', async () => {
            const mockRows = [
                { id: 10, barcode: '780123456789099, 780999' },
                { id: 20, barcode: '780111, 7801234567890, 780222' },
            ];
            const supabase = createMockSupabase({ data: mockRows });
            const adapter = createCloudAdapter(supabase);

            const found = await adapter.fetchByCode('  7801234567890  ');

            assert.equal(found?.id, 20);
        });

        it('evita falsos positivos por subcadena y devuelve null si no hay coincidencia exacta', async () => {
            const mockRows = [
                { id: 10, barcode: '780123456789099' },
            ];
            const supabase = createMockSupabase({ data: mockRows });
            const adapter = createCloudAdapter(supabase);

            const found = await adapter.fetchByCode('7801234567890');
            assert.equal(found, null);
        });

        it('devuelve null si el código viene vacío o solo con espacios', async () => {
            const supabase = createMockSupabase();
            const adapter = createCloudAdapter(supabase);

            assert.equal(await adapter.fetchByCode('   '), null);
            assert.equal(await adapter.fetchByCode(null), null);
            assert.equal(supabase.recordedCalls.length, 0);
        });

        it('lanza error formateado si falla la consulta remota', async () => {
            const supabase = createMockSupabase({
                error: { message: 'permission denied for table products' },
            });
            const adapter = createCloudAdapter(supabase);

            await assert.rejects(
                () => adapter.fetchByCode('780123'),
                /Error en la nube: permission denied for table products/
            );
        });
    });
});