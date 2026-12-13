/**
 * @fileoverview Controlador principal de la interfaz de usuario (AppController).
 * Conecta los servicios de catálogo y sincronización con el DOM y los adaptadores
 * de cámara y persistencia.
 *
 * @module app
 */

import { IndexedDBAdapter } from './adapters/IndexedDBAdapter.js';
import { createDefaultCloudAdapter } from './adapters/cloudAdapter.js';
import { createCameraScanner } from './adapters/cameraScanner.js';
import { ProductSyncService } from './services/ProductSyncService.js';
import { ProductCatalogService } from './services/ProductCatalogService.js';

const currencyFormatter = new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0,
});

function formatCLP(amount) {
    if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
        return '---';
    }
    return currencyFormatter.format(Number(amount));
}

class AppController {
    /**
     * @param {Object} deps
     * @param {ProductCatalogService} deps.catalogService
     * @param {ProductSyncService} deps.syncService
     * @param {IndexedDBAdapter} deps.localStore
     */
    constructor({ catalogService, syncService, localStore }) {
        this.catalogService = catalogService;
        this.syncService = syncService;
        this.localStore = localStore;
        this.cameraScanner = null;

        this.dom = {
            catalogStats: document.getElementById('catalog-stats'),
            networkStatus: document.getElementById('network-status'),
            btnSync: document.getElementById('btn-sync'),
            statusBanner: document.getElementById('status-banner'),
            initialSyncOverlay: document.getElementById('initial-sync-overlay'),
            syncMessage: document.getElementById('sync-message'),
            syncProgressBar: document.getElementById('sync-progress-bar'),
            syncPercentage: document.getElementById('sync-percentage'),
            searchForm: document.getElementById('search-form'),
            barcodeInput: document.getElementById('barcode-input'),
            btnToggleCamera: document.getElementById('btn-toggle-camera'),
            cameraContainer: document.getElementById('camera-container'),
            cameraVideo: document.getElementById('camera-video'),
            btnCloseCamera: document.getElementById('btn-close-camera'),
            productCard: document.getElementById('product-card'),
            productInternalCode: document.getElementById('product-internal-code'),
            productSource: document.getElementById('product-source'),
            productDescriptor: document.getElementById('product-descriptor'),
            productBarcode: document.getElementById('product-barcode'),
            promoBadges: document.getElementById('promo-badges'),
            regularPriceBox: document.getElementById('regular-price-box'),
            productPrice: document.getElementById('product-price'),
            oaiPriceBox: document.getElementById('oai-price-box'),
            productOaiPrice: document.getElementById('product-oai-price'),
            notFoundCard: document.getElementById('not-found-card'),
            notFoundCode: document.getElementById('not-found-code'),
        };
    }

    async init() {
        this.bindEvents();
        this.updateNetworkIndicator();

        const initState = await this.catalogService.initializeCatalog({
            isOnline: navigator.onLine,
            onProgress: (progress) => this.handleSyncProgress(progress, true),
            onBackgroundSyncComplete: async (result) => {
                await this.refreshLocalCount();
                if (result?.saved > 0) {
                    this.showBanner(`Catálogo actualizado (+${result.saved} cambios).`, 3500);
                } else {
                    this.hideBanner();
                }
            },
            onBackgroundSyncError: () => {
                this.hideBanner();
            },
        });

        this.dom.initialSyncOverlay.classList.add('hidden');
        await this.refreshLocalCount();

        if (initState.status === 'OFFLINE_EMPTY') {
            this.showBanner('Sin conexión y sin catálogo local. Conéctate a internet para descargar los productos.');
        } else if (initState.status === 'READY_WITH_LOCAL_DATA' && navigator.onLine) {
            this.showBanner('Buscando actualizaciones en segundo plano...');
        }

        this.dom.barcodeInput.focus();
    }

    bindEvents() {
        window.addEventListener('online', () => this.updateNetworkIndicator());
        window.addEventListener('offline', () => this.updateNetworkIndicator());

        this.dom.searchForm.addEventListener('submit', async (event) => {
            event.preventDefault();
            const code = this.dom.barcodeInput.value;
            this.dom.barcodeInput.value = '';
            this.dom.barcodeInput.focus();
            await this.handleLookup(code);
        });

        this.dom.btnSync.addEventListener('click', () => this.triggerManualSync());
        this.dom.btnToggleCamera.addEventListener('click', () => this.openCamera());
        this.dom.btnCloseCamera.addEventListener('click', () => this.closeCamera());
    }

    updateNetworkIndicator() {
        const online = navigator.onLine;
        this.dom.networkStatus.textContent = online ? 'Online' : 'Offline';
        this.dom.networkStatus.className = `status-dot ${online ? 'status-online' : 'status-offline'}`;
        this.dom.btnSync.disabled = !online;
    }

    async refreshLocalCount() {
        const count = await this.localStore.count();
        this.dom.catalogStats.textContent = `${count.toLocaleString('es-CL')} productos en local`;
    }

    handleSyncProgress({ fetched = 0, total = null }, isBlocking = false) {
        if (isBlocking) {
            this.dom.initialSyncOverlay.classList.remove('hidden');
            if (total && total > 0) {
                const pct = Math.min(100, Math.round((fetched / total) * 100));
                this.dom.syncProgressBar.style.width = `${pct}%`;
                this.dom.syncPercentage.textContent = `${pct}%`;
                this.dom.syncMessage.textContent = `Descargados ${fetched.toLocaleString('es-CL')} de ${total.toLocaleString('es-CL')} productos`;
            } else {
                this.dom.syncMessage.textContent = `Descargados ${fetched.toLocaleString('es-CL')} productos...`;
            }
        }
    }

    async triggerManualSync() {
        if (!navigator.onLine || this.syncService.isSyncing) return;

        this.dom.btnSync.disabled = true;
        this.showBanner('Sincronizando catálogo...');

        try {
            const result = await this.syncService.sync();
            await this.refreshLocalCount();
            this.showBanner(`Sincronización lista (${result.saved} registros procesados).`, 3500);
        } catch (error) {
            this.showBanner(`Error al sincronizar: ${error.message}`, 5000);
        } finally {
            this.updateNetworkIndicator();
        }
    }

    async openCamera() {
        try {
            if (!this.cameraScanner) {
                const { BrowserMultiFormatReader } = await import('https://cdn.jsdelivr.net/npm/@zxing/browser@0.1.5/+esm');
                this.cameraScanner = createCameraScanner({
                    ReaderClass: BrowserMultiFormatReader,
                    videoElement: this.dom.cameraVideo,
                });
            }

            this.dom.cameraContainer.classList.remove('hidden');
            this.dom.btnToggleCamera.classList.add('hidden');

            await this.cameraScanner.start({
                onDetected: async (code) => {
                    if (navigator.vibrate) {
                        navigator.vibrate(80);
                    }
                    this.dom.barcodeInput.value = code;
                    await this.handleLookup(code);
                },
                onError: (err) => {
                    console.warn('Error de lectura ZXing:', err);
                },
            });
        } catch (error) {
            this.closeCamera();
            this.showBanner(`No se pudo iniciar la cámara: ${error.message}`, 4500);
        }
    }

    closeCamera() {
        if (this.cameraScanner) {
            this.cameraScanner.stop();
        }
        this.dom.cameraContainer.classList.add('hidden');
        this.dom.btnToggleCamera.classList.remove('hidden');
        this.dom.barcodeInput.focus();
    }

    async handleLookup(rawCode) {
        const cleanCode = String(rawCode ?? '').trim();
        if (!cleanCode) return;

        try {
            const { product, source } = await this.catalogService.findProduct(cleanCode, {
                isOnline: navigator.onLine,
            });

            if (product) {
                this.renderProduct(product, source);
                if (source === 'remote') {
                    await this.refreshLocalCount();
                }
            } else {
                this.renderNotFound(cleanCode);
            }
        } catch (error) {
            this.showBanner(`Error en búsqueda: ${error.message}`, 4000);
        }
    }

    renderProduct(product, source) {
        this.dom.notFoundCard.classList.add('hidden');
        this.dom.productCard.classList.remove('hidden');

        const sourceLabels = {
            'local-barcode': 'Local (EAN)',
            'local-internal': 'Local (Cód. Interno)',
            remote: 'Nube (Actualizado)',
        };

        this.dom.productInternalCode.textContent = `Cód. Interno: ${product.internalCode}`;
        this.dom.productSource.textContent = sourceLabels[source] || source;
        this.dom.productDescriptor.textContent = product.descriptor;
        this.dom.productBarcode.textContent = `EAN: ${product.barcode}`;

        // Badges de campaña
        this.dom.promoBadges.innerHTML = '';
        if (product.superOai) {
            this.dom.promoBadges.innerHTML += '<span class="promo-pill">SUPER OAI</span>';
        }
        if (product.christmasOai) {
            this.dom.promoBadges.innerHTML += '<span class="promo-pill">OAI NAVIDAD</span>';
        }

        // Precios
        this.dom.productPrice.textContent = formatCLP(product.price);
        const hasOaiPrice = product.oaiPrice !== null && product.oaiPrice !== undefined && product.oaiPrice > 0;

        if (hasOaiPrice) {
            this.dom.regularPriceBox.classList.add('is-struck');
            this.dom.oaiPriceBox.classList.remove('hidden');
            this.dom.productOaiPrice.textContent = formatCLP(product.oaiPrice);
        } else {
            this.dom.regularPriceBox.classList.remove('is-struck');
            this.dom.oaiPriceBox.classList.add('hidden');
        }
    }

    renderNotFound(code) {
        this.dom.productCard.classList.add('hidden');
        this.dom.notFoundCard.classList.remove('hidden');
        this.dom.notFoundCode.textContent = `Código consultado: ${code}`;
    }

    showBanner(message, autoHideMs = 0) {
        this.dom.statusBanner.textContent = message;
        this.dom.statusBanner.classList.remove('hidden');

        if (this.bannerTimeout) {
            clearTimeout(this.bannerTimeout);
        }

        if (autoHideMs > 0) {
            this.bannerTimeout = setTimeout(() => this.hideBanner(), autoHideMs);
        }
    }

    hideBanner() {
        this.dom.statusBanner.classList.add('hidden');
    }
}

// Punto de entrada (Composition Root)
document.addEventListener('DOMContentLoaded', async () => {
    try {
        const localStore = new IndexedDBAdapter();
        const remoteSource = await createDefaultCloudAdapter();
        const syncService = new ProductSyncService({
            remoteSource,
            localStore,
            pageSize: 1000,
        });
        const catalogService = new ProductCatalogService({
            localStore,
            remoteSource,
            syncService,
        });

        const app = new AppController({ catalogService, syncService, localStore });
        await app.init();

        if ('serviceWorker' in navigator) {
            navigator.serviceWorker
                .register('./sw.js', { scope: './' })
                .catch((err) => console.warn('No se pudo registrar el Service Worker:', err));
        }
    } catch (error) {
        console.error('Error fatal al iniciar la aplicación:', error);
    }
});