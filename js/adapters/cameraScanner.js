/**
 * @fileoverview Adaptador de cámara para lectura de códigos de barras usando @zxing/browser.
 * Selecciona explícitamente el lente trasero principal (evitando el ultra gran angular
 * de foco fijo en teléfonos multi-cámara) y aplica anti-rebote.
 *
 * @module adapters/cameraScanner
 */

/**
 * Busca el deviceId de la cámara trasera que soporta autoenfoque continuo (lente principal 1x).
 *
 * @param {Function} ReaderClass - Clase BrowserMultiFormatReader de @zxing/browser.
 * @returns {Promise<string|undefined>} deviceId de la cámara principal o undefined para fallback.
 */
async function selectAutofocusRearCameraId(ReaderClass) {
    if (typeof ReaderClass.listVideoInputDevices !== 'function') {
        return undefined;
    }

    const devices = await ReaderClass.listVideoInputDevices();
    if (!devices || devices.length === 0) {
        return undefined;
    }

    // En Android/Samsung las cámaras traseras suelen etiquetarse como "camera2 X, facing back"
    const rearCameras = devices.filter((device) => {
        const label = (device.label || '').toLowerCase();
        return label.includes('back') || label.includes('rear') || label.includes('trasera') || label.includes('environment');
    });

    // En Android/Samsung, camera2 0 (la primera cámara trasera listada) es el sensor principal
    if (rearCameras.length === 0) {
        return undefined;
    }

    if (rearCameras.length === 1) {
        return rearCameras[0].deviceId;
    }

    // Inspecciona cada cámara trasera para encontrar la que tiene autoenfoque real (focusMode: 'continuous')
    for (const camera of rearCameras) {
        let tempStream = null;
        try {
            tempStream = await navigator.mediaDevices.getUserMedia({
                audio: false,
                video: { deviceId: { exact: camera.deviceId } },
            });
            const track = tempStream.getVideoTracks()[0];
            const caps = typeof track.getCapabilities === 'function' ? track.getCapabilities() : {};
            const hasContinuousFocus = Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous');

            if (hasContinuousFocus) {
                return camera.deviceId;
            }
        } catch {
            // Si un lente físico está restringido por el sistema, pasamos al siguiente
        } finally {
            if (tempStream) {
                tempStream.getTracks().forEach((t) => t.stop());
            }
        }
    }

    // Fallback: en Samsung Galaxy con 3 cámaras, el lente principal suele ser el primero o el segundo
    return rearCameras[0].deviceId;
}

/**
 * Crea un controlador de escáner por cámara inyectando el lector de ZXing.
 *
 * @param {Object} options
 * @param {Function} options.ReaderClass - Clase BrowserMultiFormatReader de @zxing/browser.
 * @param {HTMLVideoElement} options.videoElement - Elemento <video> donde se proyecta la cámara.
 * @param {number} [options.cooldownMs=1500] - Tiempo mínimo entre lecturas idénticas consecutivas.
 * @returns {{ start: Function, stop: Function, isActive: Function }}
 */
export function createCameraScanner({ ReaderClass, videoElement, cooldownMs = 1500 }) {
    if (typeof ReaderClass !== 'function') {
        throw new Error('createCameraScanner requires a valid ZXing ReaderClass.');
    }

    if (!videoElement) {
        throw new Error('createCameraScanner requires a valid videoElement.');
    }

    const codeReader = new ReaderClass();
    let controls = null;
    let active = false;
    let lastCode = '';
    let lastScanTimestamp = 0;

    /**
     * Inicia la lectura continua desde la cámara trasera principal del dispositivo.
     * @param {Object} callbacks
     * @param {Function} callbacks.onDetected - Se ejecuta al leer un código válido.
     * @param {Function} [callbacks.onError] - Se ejecuta si falla el acceso a la cámara.
     */
    async function start({ onDetected, onError }) {
        if (active) {
            return;
        }

        try {
            active = true;
            const preferredDeviceId = await selectAutofocusRearCameraId(ReaderClass);

            const videoConstraints = preferredDeviceId
                ? {
                      deviceId: { exact: preferredDeviceId },
                      width: { ideal: 1920 },
                      height: { ideal: 1080 },
                  }
                : {
                      facingMode: { ideal: 'environment' },
                      width: { ideal: 1920 },
                      height: { ideal: 1080 },
                  };

            controls = await codeReader.decodeFromConstraints(
                {
                    audio: false,
                    video: videoConstraints,
                },
                videoElement,
                (result, error) => {
                    if (result) {
                        const code = String(result.getText() ?? '').trim();
                        const now = Date.now();

                        if (!code) {
                            return;
                        }

                        if (code === lastCode && now - lastScanTimestamp < cooldownMs) {
                            return;
                        }

                        lastCode = code;
                        lastScanTimestamp = now;
                        onDetected(code);
                    } else if (error && error.name !== 'NotFoundException') {
                        if (typeof onError === 'function') {
                            onError(error);
                        }
                    }
                }
            );

            // Fuerza autoenfoque continuo sobre el track activo si el sensor lo soporta
            const stream = videoElement.srcObject;
            const videoTrack = stream?.getVideoTracks?.()[0];
            if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
                const capabilities = videoTrack.getCapabilities();
                const advancedConstraints = {};

                if (Array.isArray(capabilities.focusMode) && capabilities.focusMode.includes('continuous')) {
                    advancedConstraints.focusMode = 'continuous';
                }

                if (capabilities.zoom && capabilities.zoom.max >= 1.5) {
                    advancedConstraints.zoom = 1.5;
                }

                if (Object.keys(advancedConstraints).length > 0) {
                    await videoTrack.applyConstraints({
                        advanced: [advancedConstraints],
                    });
                }
            }
        } catch (err) {
            active = false;
            controls = null;
            throw err;
        }
    }

    /**
     * Detiene la captura de video y libera la cámara.
     */
    function stop() {
        if (controls && typeof controls.stop === 'function') {
            controls.stop();
        }
        controls = null;
        active = false;
        lastCode = '';
    }

    return {
        start,
        stop,
        isActive: () => active,
    };
}