import { createApp } from 'vue';
import SymbolManager from './components/SymbolManager.vue';

const translations = JSON.parse(document.body.dataset.translations);
const formatMessage = (message, replacements = {}) => Object.entries(replacements)
    .reduce((formatted, [key, value]) => formatted.replaceAll(`:${key}`, String(value)), message);

const orderSelect = document.querySelector('[data-order-select]');
const cardCountInput = document.querySelector('[data-card-count]');
const orderSummary = document.querySelector('[data-order-summary]');

if (orderSelect && cardCountInput && orderSummary) {
    const updateOrderSummary = () => {
        const selectedOption = orderSelect.selectedOptions[0];
        const totalCards = selectedOption.dataset.total;

        orderSummary.textContent = formatMessage(
            translations.configuration.full_construction,
            { count: totalCards },
        );
        cardCountInput.max = totalCards;
    };

    orderSelect.addEventListener('change', updateOrderSummary);
    updateOrderSummary();
}

const symbolCropSelect = document.querySelector('[data-symbol-crop-select]');
if (symbolCropSelect instanceof HTMLSelectElement) {
    const updateSymbolCrop = () => {
        document.querySelectorAll('[data-card-preview]').forEach((preview) => {
            preview.dataset.symbolCrop = symbolCropSelect.value;
        });
    };
    symbolCropSelect.addEventListener('change', updateSymbolCrop);
    updateSymbolCrop();
}

const backgroundModeInputs = document.querySelectorAll('[data-background-mode]');
const backgroundColorField = document.querySelector('[data-background-color-field]');
const backgroundImageField = document.querySelector('[data-background-image-field]');
const backgroundImageInput = document.querySelector('[data-background-image-input]');
const backgroundImagePreview = document.querySelector('[data-background-image-preview]');
const backgroundImageStatus = document.querySelector('[data-background-image-status]');
const backgroundColorInput = document.querySelector('#background_color');
const cardBackgroundPreviews = document.querySelectorAll('[data-card-background-preview]');
let backgroundPreviewUrl = null;

const updateCardBackgroundPreviews = () => {
    const selectedMode = document.querySelector('[data-background-mode]:checked')?.value;
    const savedImageUrl = backgroundImageInput instanceof HTMLInputElement
        ? backgroundImageInput.dataset.savedUrl
        : '';
    const imageUrl = backgroundPreviewUrl || savedImageUrl;
    const backgroundColor = backgroundColorInput instanceof HTMLInputElement
        ? backgroundColorInput.value
        : '';

    if (backgroundImagePreview instanceof HTMLImageElement) {
        if (imageUrl) {
            backgroundImagePreview.src = imageUrl;
        } else {
            backgroundImagePreview.removeAttribute('src');
        }
        backgroundImagePreview.hidden = !imageUrl;
    }

    cardBackgroundPreviews.forEach((preview) => {
        if (!(preview instanceof HTMLImageElement)) {
            return;
        }

        if (imageUrl) {
            preview.src = imageUrl;
        } else {
            preview.removeAttribute('src');
        }
        preview.hidden = selectedMode !== 'image' || !imageUrl;

        const card = preview.closest('[data-card-preview]');
        if (card instanceof HTMLElement && backgroundColor) {
            card.style.backgroundColor = backgroundColor;
        }
    });
};

const updateBackgroundFields = () => {
    const selectedMode = document.querySelector('[data-background-mode]:checked')?.value;

    if (backgroundColorField instanceof HTMLElement) {
        backgroundColorField.hidden = selectedMode !== 'color';
    }

    if (backgroundImageField instanceof HTMLElement) {
        backgroundImageField.hidden = selectedMode !== 'image';
    }

    updateCardBackgroundPreviews();
};

backgroundModeInputs.forEach((input) => input.addEventListener('change', updateBackgroundFields));
if (backgroundImageInput instanceof HTMLInputElement) {
    backgroundImageInput.addEventListener('change', () => {
        if (backgroundPreviewUrl) {
            URL.revokeObjectURL(backgroundPreviewUrl);
            backgroundPreviewUrl = null;
        }

        const file = backgroundImageInput.files?.[0];
        if (file) {
            backgroundPreviewUrl = URL.createObjectURL(file);
            const imageModeInput = document.querySelector('[data-background-mode][value="image"]');
            if (imageModeInput instanceof HTMLInputElement) {
                imageModeInput.checked = true;
            }
        }

        if (backgroundImageStatus instanceof HTMLElement) {
            backgroundImageStatus.textContent = file
                ? translations.javascript.background_new
                : backgroundImageInput.dataset.savedUrl
                    ? translations.javascript.background_saved
                    : translations.javascript.background_choose;
        }

        updateBackgroundFields();
    });
}
backgroundColorInput?.addEventListener('input', updateCardBackgroundPreviews);
updateBackgroundFields();

const setUploadStatus = (status, message, isError = false) => {
    status.textContent = message;
    status.setAttribute('role', isError ? 'alert' : 'status');
    status.classList.toggle('text-rose-700', isError);
    status.classList.toggle('text-slate-600', !isError);
};

let layoutQueue = Promise.resolve();
const queueLayoutRequest = (operation) => {
    const request = layoutQueue.then(operation);
    layoutQueue = request.catch(() => {});
    return request;
};
const cardLayouts = [];

document.querySelectorAll('[data-card-preview]').forEach((preview) => {
    const article = preview.closest('article');
    const manual = article.querySelector('[data-manual-layout]');
    const controls = article.querySelector('[data-manual-controls]');
    const scaleInput = article.querySelector('[data-symbol-scale]');
    const scaleLabel = article.querySelector('[data-scale-label]');
    const status = article.querySelector('[data-card-layout-status]');
    let selectedId = null;
    let saveTimer = null;
    let revision = 0;
    let unsaved = false;
    let dragging = null;

    const symbols = () => Array.from(preview.querySelectorAll('[data-symbol-image-id]'));
    const selectedSymbol = () => symbols().find((symbol) => symbol.dataset.symbolImageId === selectedId);
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    const updateSelection = () => {
        symbols().forEach((symbol) => {
            if (manual.checked) {
                symbol.tabIndex = 0;
                symbol.setAttribute('role', 'button');
                symbol.setAttribute('aria-label', symbol.title);
                symbol.dataset.selected = String(symbol.dataset.symbolImageId === selectedId);
                symbol.setAttribute('aria-pressed', symbol.dataset.selected);
            } else {
                symbol.removeAttribute('tabindex');
                symbol.removeAttribute('role');
                symbol.removeAttribute('aria-label');
                symbol.removeAttribute('aria-pressed');
                delete symbol.dataset.selected;
            }
        });
        const selected = selectedSymbol();
        scaleInput.disabled = !selected || !manual.checked;
        if (selected && manual.checked) {
            scaleInput.value = String(Math.round(Number(selected.style.getPropertyValue('--symbol-scale')) * 100));
            scaleLabel.textContent = formatMessage(translations.preview.scale_symbol, {
                name: selected.title,
                scale: scaleInput.value,
            });
        } else {
            scaleLabel.textContent = translations.preview.select_symbol;
        }
    };
    const saveLayout = () => {
        clearTimeout(saveTimer);
        saveTimer = null;
        if (!unsaved) {
            return;
        }
        const currentRevision = revision;
        const placements = symbols().map((symbol) => ({
            symbol_id: Number(symbol.dataset.symbolImageId),
            left: parseFloat(symbol.style.getPropertyValue('--symbol-left')),
            top: parseFloat(symbol.style.getPropertyValue('--symbol-top')),
            scale: Number(symbol.style.getPropertyValue('--symbol-scale')),
        }));
        setUploadStatus(status, translations.preview.saving);
        queueLayoutRequest(async () => {
            const response = await fetch(preview.dataset.layoutUrl, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                    'X-CSRF-TOKEN': document.querySelector('meta[name="csrf-token"]')?.content ?? '',
                },
                body: JSON.stringify({ placements }),
            });
            if (!response.ok) {
                throw new Error(translations.preview.save_failed);
            }
        }).then(() => {
            if (revision === currentRevision) {
                unsaved = false;
                setUploadStatus(status, translations.preview.saved);
            }
        }).catch((error) => {
            console.error('Die Kartenanordnung konnte nicht gespeichert werden.', error);
            if (revision === currentRevision) {
                setUploadStatus(status, translations.preview.save_failed, true);
            }
        });
    };
    const scheduleSave = () => {
        revision += 1;
        unsaved = true;
        clearTimeout(saveTimer);
        saveTimer = setTimeout(saveLayout, 300);
    };
    cardLayouts.push({ flush: () => { if (saveTimer) saveLayout(); }, isUnsaved: () => unsaved, status });

    manual.addEventListener('change', () => {
        preview.dataset.manual = String(manual.checked);
        controls.hidden = !manual.checked;
        preview.classList.toggle('cursor-pointer', !manual.checked);
        if (manual.checked) {
            preview.removeAttribute('role');
            preview.removeAttribute('tabindex');
            preview.removeAttribute('aria-label');
        } else {
            preview.setAttribute('role', 'button');
            preview.tabIndex = 0;
            preview.setAttribute('aria-label', preview.dataset.randomizeLabel);
            selectedId = null;
        }
        updateSelection();
    });
    preview.dataset.randomizeLabel = preview.getAttribute('aria-label');
    new MutationObserver(updateSelection).observe(preview, { childList: true });

    preview.addEventListener('dragstart', (event) => event.preventDefault());
    preview.addEventListener('pointerdown', (event) => {
        if (!manual.checked || event.button !== 0) return;
        const symbol = event.target.closest('[data-symbol-image-id]');
        if (!symbol || !preview.contains(symbol)) return;
        event.preventDefault();
        selectedId = symbol.dataset.symbolImageId;
        updateSelection();
        symbol.focus();
        dragging = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            left: parseFloat(symbol.style.getPropertyValue('--symbol-left')),
            top: parseFloat(symbol.style.getPropertyValue('--symbol-top')),
            moved: false,
        };
        preview.setPointerCapture(event.pointerId);
    });
    preview.addEventListener('pointermove', (event) => {
        if (!dragging || dragging.pointerId !== event.pointerId) return;
        const symbol = selectedSymbol();
        if (!symbol) return;
        const bounds = preview.getBoundingClientRect();
        const left = clamp(dragging.left + (event.clientX - dragging.startX) / bounds.width * 100, 0, 100);
        const top = clamp(dragging.top + (event.clientY - dragging.startY) / bounds.height * 100, 0, 100);
        symbol.style.setProperty('--symbol-left', `${left}%`);
        symbol.style.setProperty('--symbol-top', `${top}%`);
        dragging.moved ||= left !== dragging.left || top !== dragging.top;
    });
    const finishDrag = (event) => {
        if (!dragging || dragging.pointerId !== event.pointerId) return;
        if (dragging.moved) scheduleSave();
        dragging = null;
    };
    preview.addEventListener('pointerup', finishDrag);
    preview.addEventListener('pointercancel', finishDrag);
    preview.addEventListener('lostpointercapture', finishDrag);
    preview.addEventListener('focusin', (event) => {
        if (!manual.checked) return;
        const symbol = event.target.closest('[data-symbol-image-id]');
        if (symbol) {
            selectedId = symbol.dataset.symbolImageId;
            updateSelection();
        }
    });
    scaleInput.addEventListener('input', () => {
        const symbol = selectedSymbol();
        if (!symbol) return;
        symbol.style.setProperty('--symbol-scale', String(Number(scaleInput.value) / 100));
        updateSelection();
        scheduleSave();
    });

    const randomizeCard = async () => {
        if (manual.checked || preview.getAttribute('aria-busy') === 'true') {
            return;
        }

        if (saveTimer) saveLayout();
        preview.setAttribute('aria-busy', 'true');
        manual.disabled = true;
        setUploadStatus(status, translations.preview.randomizing);

        try {
            const response = await queueLayoutRequest(() => fetch(preview.dataset.randomizeUrl, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                    'X-CSRF-TOKEN': document.querySelector('meta[name="csrf-token"]')?.content ?? '',
                },
            }));
            const result = await response.json();

            if (!response.ok) {
                const errors = Object.values(result.errors ?? {}).flat();
                throw new Error(errors.join(' ') || translations.preview.randomize_failed);
            }

            const symbols = Array.from(preview.querySelectorAll('[data-symbol-image-id]'));
            const placementsBySymbol = new Map(
                result.placements.map((placement) => [placement.symbol_id, placement]),
            );
            const updatedSymbols = symbols.map((symbol) => {
                const placement = placementsBySymbol.get(Number(symbol.dataset.symbolImageId));
                if (!placement) {
                    throw new Error(translations.preview.invalid_layout);
                }

                return { symbol, placement };
            });

            if (updatedSymbols.length !== result.placements.length) {
                throw new Error(translations.preview.invalid_placements);
            }

            updatedSymbols.forEach(({ symbol, placement }) => {
                symbol.style.setProperty('--symbol-left', `${placement.left}%`);
                symbol.style.setProperty('--symbol-top', `${placement.top}%`);
                symbol.style.setProperty('--symbol-rotation', `${placement.rotation}deg`);
                symbol.style.setProperty('--symbol-scale', String(placement.scale));
            });
            unsaved = false;
            setUploadStatus(status, translations.preview.randomized);
        } catch (error) {
            console.error('Die Karte konnte nicht neu angeordnet werden.', error);
            setUploadStatus(
                status,
                error instanceof Error ? error.message : translations.preview.randomize_failed,
                true,
            );
        } finally {
            preview.removeAttribute('aria-busy');
            manual.disabled = false;
        }
    };

    preview.addEventListener('click', randomizeCard);
    preview.addEventListener('keydown', (event) => {
        if (manual.checked) {
            const symbol = event.target.closest('[data-symbol-image-id]');
            const movement = {
                ArrowLeft: ['--symbol-left', -1],
                ArrowRight: ['--symbol-left', 1],
                ArrowUp: ['--symbol-top', -1],
                ArrowDown: ['--symbol-top', 1],
            }[event.key];
            if (symbol && movement) {
                event.preventDefault();
                const [property, delta] = movement;
                symbol.style.setProperty(property, `${clamp(parseFloat(symbol.style.getPropertyValue(property)) + delta, 0, 100)}%`);
                scheduleSave();
            }
            return;
        }
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            randomizeCard();
        }
    });
});

document.querySelector('[data-print-link]')?.addEventListener('click', async (event) => {
    event.preventDefault();
    const printUrl = event.currentTarget.href;
    cardLayouts.forEach((card) => card.flush());
    await layoutQueue;
    const unsavedCard = cardLayouts.find((card) => card.isUnsaved());
    if (unsavedCard) {
        setUploadStatus(unsavedCard.status, translations.preview.print_unsaved, true);
        unsavedCard.status.scrollIntoView({ block: 'center' });
        return;
    }
    window.location.assign(printUrl);
});

const symbolManager = document.querySelector('[data-symbol-manager]');
if (symbolManager instanceof HTMLElement) {
    createApp(SymbolManager, {
        symbols: JSON.parse(symbolManager.dataset.symbols),
        uploadUrl: symbolManager.dataset.uploadUrl,
        removeUrl: symbolManager.dataset.removeUrl,
        moveUrl: symbolManager.dataset.moveUrl,
        csrfToken: document.querySelector('meta[name="csrf-token"]').content,
        translations,
    }).mount(symbolManager);
}
