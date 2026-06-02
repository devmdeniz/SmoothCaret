/**
 * @name SmoothCaret
 * @author DevMDeniz
 * @description Adds a macOS-like smooth caret to Discord's message input and provides settings.
 * @version 1.2.0 BETA
 */

'use strict';

const DEFAULT_SETTINGS = {
    blink: false,
    width: 2,
    height: 20,
    color: 'var(--text-normal)'
};

function buildCss(settings = {}) {
    const { blink = false, width = 2, height = 20, color = 'var(--text-normal)' } = settings;
    return `
    .smooth-caret {
        position: absolute;
        width: ${width}px;
        height: ${height}px;
        background-color: ${color};
        transition: transform 0.08s ease-out;
        pointer-events: none;
        z-index: 9999;
        transform-origin: left top;
        will-change: transform;
        opacity: 1;
        ${blink ? 'animation: smoothCaretBlink 1s step-end infinite;' : ''}
    }
    @keyframes smoothCaretBlink {
        0%, 100% { opacity: 1; }
        50% { opacity: 0; }
    }
    [data-slate-editor="true"] {
        caret-color: transparent !important;
    }
`;
}

class StyleManager {
    constructor(api = BdApi, id = 'SmoothCaretCSS', css = buildCss()) {
        this.api = api;
        this.id = id;
        this.css = css;
    }

    inject() {
        if (this.api && this.api.DOM && typeof this.api.DOM.addStyle === 'function') {
            this.api.DOM.addStyle(this.id, this.css);
        } else {
            let style = document.getElementById(this.id);
            if (!style) {
                style = document.createElement('style');
                style.id = this.id;
                document.head.appendChild(style);
            }
            style.textContent = this.css;
        }
    }

    update(newCss) {
        this.css = newCss;
        if (this.api && this.api.DOM && typeof this.api.DOM.addStyle === 'function') {
            this.api.DOM.addStyle(this.id, this.css);
        } else {
            let el = document.getElementById(this.id);
            if (!el) {
                el = document.createElement('style');
                el.id = this.id;
                document.head.appendChild(el);
            }
            el.textContent = this.css;
        }
    }

    remove() {
        if (this.api && this.api.DOM && typeof this.api.DOM.removeStyle === 'function') {
            this.api.DOM.removeStyle(this.id);
        } else {
            const el = document.getElementById(this.id);
            if (el) el.remove();
        }
    }
}

class CaretElement {
    constructor(className = 'smooth-caret') {
        this.className = className;
        this.el = document.createElement('div');
        this.el.className = className;
        this.el.style.display = 'none';
        document.body.appendChild(this.el);
    }

    setPosition(x, y, height) {
        this.el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
        if (height) this.el.style.height = `${Math.round(height)}px`;
    }

    applySettings({ width, height, color } = {}) {
        if (width != null) this.el.style.width = typeof width === 'number' ? `${width}px` : width;
        if (height != null) this.el.style.height = typeof height === 'number' ? `${height}px` : height;
        if (color != null) this.el.style.backgroundColor = color;
    }

    show() {
        this.el.style.display = 'block';
    }

    hide() {
        this.el.style.display = 'none';
    }

    destroy() {
        if (this.el) this.el.remove();
    }
}

class SelectionObserver {
    constructor(onChange) {
        this.onChange = onChange;
        this._bound = this._notify.bind(this);
    }

    start() {
        document.addEventListener('selectionchange', this._bound);
        document.addEventListener('keyup', this._bound);
        document.addEventListener('click', this._bound);
        document.addEventListener('input', this._bound, true);
    }

    stop() {
        document.removeEventListener('selectionchange', this._bound);
        document.removeEventListener('keyup', this._bound);
        document.removeEventListener('click', this._bound);
        document.removeEventListener('input', this._bound, true);
    }

    _notify() {
        if (typeof this.onChange === 'function') this.onChange();
    }
}

class StorageManager {
    constructor(pluginName = 'SmoothCaret') {
        this.pluginName = pluginName;
    }

    load(key, defaultValue) {
        try {
            if (typeof BdApi !== 'undefined') {
                if (typeof BdApi.loadData === 'function') {
                    const d = BdApi.loadData(this.pluginName, key);
                    if (d !== undefined && d !== null) return d;
                }
                if (typeof BdApi.getData === 'function') {
                    const d = BdApi.getData(this.pluginName, key);
                    if (d !== undefined && d !== null) return d;
                }
            }
            const raw = localStorage.getItem(`${this.pluginName}.${key}`);
            return raw ? JSON.parse(raw) : defaultValue;
        } catch (e) {
            return defaultValue;
        }
    }

    save(key, value) {
        try {
            if (typeof BdApi !== 'undefined') {
                if (typeof BdApi.saveData === 'function') {
                    BdApi.saveData(this.pluginName, key, value);
                    return;
                }
                if (typeof BdApi.setData === 'function') {
                    BdApi.setData(this.pluginName, key, value);
                    return;
                }
            }
            localStorage.setItem(`${this.pluginName}.${key}`, JSON.stringify(value));
        } catch (e) {
            // swallow
        }
    }
}

/**
 * SmoothCaret plugin
 * - Single responsibility: coordinates style, caret element, and selection observation.
 * - Provides a settings panel for runtime configuration and persistence.
 */
module.exports = class SmoothCaret {
    constructor({ styleManager, caretElement, observer, storage } = {}) {
        this.defaultSettings = DEFAULT_SETTINGS;
        this.storage = storage || new StorageManager('SmoothCaret');
        this.settings = Object.assign({}, this.defaultSettings, this.storage.load('settings', {}));

        this.injected = { styleManager, caretElement, observer };

        this.updateCaretPosition = this.updateCaretPosition.bind(this);
    }

    start() {
        this.styleManager = this.injected.styleManager || new StyleManager(BdApi, 'SmoothCaretCSS', buildCss(this.settings));
        this.caret = this.injected.caretElement || new CaretElement();
        this.observer = this.injected.observer || new SelectionObserver(this.updateCaretPosition);

        this.styleManager.css = buildCss(this.settings);
        this.styleManager.inject();
        this.caret.applySettings(this.settings);
        this.observer.start();
        this.updateCaretPosition();
    }

    stop() {
        if (this.observer) this.observer.stop();
        if (this.caret) this.caret.destroy();
        if (this.styleManager) this.styleManager.remove();
    }

    getSettingsPanel() {
        const panel = document.createElement('div');
        panel.style.padding = '10px';

        const title = document.createElement('h3');
        title.textContent = 'SmoothCaret Settings';
        panel.appendChild(title);

        // Blink toggle
        const blinkRow = document.createElement('div');
        blinkRow.style.marginBottom = '8px';
        const blinkLabel = document.createElement('label');
        blinkLabel.style.marginRight = '8px';
        blinkLabel.textContent = 'Enable caret blink';
        const blinkInput = document.createElement('input');
        blinkInput.type = 'checkbox';
        blinkInput.checked = !!this.settings.blink;
        blinkInput.addEventListener('change', () => {
            this.settings.blink = blinkInput.checked;
            this.saveSettings();
            this.applySettings();
        });
        blinkRow.appendChild(blinkLabel);
        blinkRow.appendChild(blinkInput);
        panel.appendChild(blinkRow);

        // Width input
        const widthRow = document.createElement('div');
        widthRow.style.marginBottom = '8px';
        const widthLabel = document.createElement('label');
        widthLabel.style.marginRight = '8px';
        widthLabel.textContent = 'Width (px):';
        const widthInput = document.createElement('input');
        widthInput.type = 'number';
        widthInput.min = '1';
        widthInput.value = this.settings.width;
        widthInput.addEventListener('change', () => {
            this.settings.width = parseInt(widthInput.value, 10) || this.defaultSettings.width;
            this.saveSettings();
            this.applySettings();
        });
        widthRow.appendChild(widthLabel);
        widthRow.appendChild(widthInput);
        panel.appendChild(widthRow);

        // Height input
        const heightRow = document.createElement('div');
        heightRow.style.marginBottom = '8px';
        const heightLabel = document.createElement('label');
        heightLabel.style.marginRight = '8px';
        heightLabel.textContent = 'Height (px):';
        const heightInput = document.createElement('input');
        heightInput.type = 'number';
        heightInput.min = '4';
        heightInput.value = this.settings.height;
        heightInput.addEventListener('change', () => {
            this.settings.height = parseInt(heightInput.value, 10) || this.defaultSettings.height;
            this.saveSettings();
            this.applySettings();
        });
        heightRow.appendChild(heightLabel);
        heightRow.appendChild(heightInput);
        panel.appendChild(heightRow);

        // Color input
        const colorRow = document.createElement('div');
        colorRow.style.marginBottom = '8px';
        const colorLabel = document.createElement('label');
        colorLabel.style.marginRight = '8px';
        colorLabel.textContent = 'Color:';
        const colorInput = document.createElement('input');
        colorInput.type = 'text';
        colorInput.value = this.settings.color;
        colorInput.placeholder = 'CSS color or var(...)';
        colorInput.addEventListener('change', () => {
            this.settings.color = colorInput.value || this.defaultSettings.color;
            this.saveSettings();
            this.applySettings();
        });
        colorRow.appendChild(colorLabel);
        colorRow.appendChild(colorInput);
        panel.appendChild(colorRow);

        // Reset button
        const resetBtn = document.createElement('button');
        resetBtn.textContent = 'Reset to defaults';
        resetBtn.style.marginTop = '8px';
        resetBtn.addEventListener('click', () => {
            this.settings = Object.assign({}, this.defaultSettings);
            this.saveSettings();
            blinkInput.checked = this.settings.blink;
            widthInput.value = this.settings.width;
            heightInput.value = this.settings.height;
            colorInput.value = this.settings.color;
            this.applySettings();
        });
        panel.appendChild(resetBtn);

        return panel;
    }

    saveSettings() {
        try {
            this.storage.save('settings', this.settings);
        } catch (e) {}
    }

    applySettings() {
        if (!this.styleManager) return;
        const css = buildCss(this.settings);
        if (typeof this.styleManager.update === 'function') {
            this.styleManager.update(css);
        } else {
            this.styleManager.css = css;
            this.styleManager.inject();
        }
        if (this.caret) this.caret.applySettings(this.settings);
    }

    updateCaretPosition() {
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) {
            if (this.caret) this.caret.hide();
            return;
        }

        const range = selection.getRangeAt(0);
        const editor = document.querySelector('[data-slate-editor="true"]');

        if (!editor || !editor.contains(range.commonAncestorContainer)) {
            if (this.caret) this.caret.hide();
            return;
        }

        let rect;
        const clientRects = range.getClientRects();
        if (clientRects && clientRects.length > 0) {
            rect = clientRects[clientRects.length - 1];
        } else {
            rect = range.getBoundingClientRect();
        }

        if (!rect) {
            if (this.caret) this.caret.hide();
            return;
        }

        const x = rect.left + window.scrollX;
        const y = rect.top + window.scrollY;
        const height = rect.height || parseInt(window.getComputedStyle(editor).lineHeight, 10) || this.settings.height || 20;

        if (this.caret) {
            this.caret.setPosition(x, y, height);
            this.caret.show();
        }
    }
};
