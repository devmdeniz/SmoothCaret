/**
 * @name SmoothCaret
 * @author DevMDeniz
 * @description Adds a macOS-like smooth caret to Discord's message input and provides settings.
 * @version 1.2.0 BETA
 */

'use strict';

// ─── Domain / Settings ───────────────────────────────────────────────────────
const DEFAULT_SETTINGS = Object.freeze({
    blink: false,
    width: 2,
    height: 20,
    color: '#ffffff'
});

// ─── Contracts (Abstractions) ─────────────────────────────────────────────────
// SRP: each contract defines one responsibility.
// DIP: high-level modules depend on these abstractions, not concretions.

/**
 * Contract for building CSS strings from settings.
 * @abstract
 */
class ICssBuilder {
    build(settings) {
        throw new Error('ICssBuilder#build must be implemented');
    }
}

/**
 * Contract for injecting / updating / removing stylesheet blocks.
 * @abstract
 */
class IStyleManager {
    inject(css) { throw new Error('IStyleManager#inject must be implemented'); }
    update(css)  { throw new Error('IStyleManager#update must be implemented'); }
    remove()     { throw new Error('IStyleManager#remove must be implemented'); }
}

/**
 * Contract for the visual caret element.
 * @abstract
 */
class ICaret {
    setPosition(x, y, height) { throw new Error('ICaret#setPosition must be implemented'); }
    applySettings(settings)   { throw new Error('ICaret#applySettings must be implemented'); }
    show()                    { throw new Error('ICaret#show must be implemented'); }
    hide()                    { throw new Error('ICaret#hide must be implemented'); }
    destroy()                 { throw new Error('ICaret#destroy must be implemented'); }
}

/**
 * Contract for observing selection / input changes.
 * @abstract
 */
class ISelectionObserver {
    start() { throw new Error('ISelectionObserver#start must be implemented'); }
    stop()  { throw new Error('ISelectionObserver#stop must be implemented'); }
}

/**
 * Contract for persistent key-value storage.
 * @abstract
 */
class IStorage {
    load(key, defaultValue) { throw new Error('IStorage#load must be implemented'); }
    save(key, value)          { throw new Error('IStorage#save must be implemented'); }
}

// ─── Concrete Implementations ────────────────────────────────────────────────
// Each class has a single responsibility (SRP) and implements one contract.

/** OCP: new CSS builders can be added without changing consumers. */
class CaretCssBuilder extends ICssBuilder {
    build(settings) {
        const { blink = false, width = 2, height = 20, color = '#ffffff' } = settings;
        return `
        .smooth-caret {
            position: fixed;
            width: ${width}px;
            height: ${height}px;
            background-color: ${color};
            transition: left 0.08s ease-out, top 0.08s ease-out;
            pointer-events: none;
            z-index: 999999;
            will-change: left, top;
            opacity: 1;
            visibility: visible;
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
}

/** Manages a <style> tag in the DOM. */
class DomStyleManager extends IStyleManager {
    constructor(api = BdApi, id = 'SmoothCaretCSS') {
        super();
        this.api = api;
        this.id = id;
    }

    inject(css) {
        this._setContent(css);
    }

    update(css) {
        this._setContent(css);
    }

    remove() {
        if (this.api?.DOM?.removeStyle) {
            this.api.DOM.removeStyle(this.id);
            return;
        }
        const el = document.getElementById(this.id);
        if (el) el.remove();
    }

    _setContent(css) {
        if (this.api?.DOM?.addStyle) {
            this.api.DOM.addStyle(this.id, css);
            return;
        }
        let el = document.getElementById(this.id);
        if (!el) {
            el = document.createElement('style');
            el.id = this.id;
            document.head.appendChild(el);
        }
        el.textContent = css;
    }
}

/** Renders a fixed-position caret <div> on the viewport. */
class FixedPositionCaret extends ICaret {
    constructor(className = 'smooth-caret') {
        super();
        this._el = document.createElement('div');
        this._el.className = className;
        this._el.style.display = 'none';
        document.body.appendChild(this._el);
    }

    setPosition(x, y, height) {
        const rx = Math.round(x);
        const ry = Math.round(y);
        const rh = Math.round(height);
        if (this._lastX !== rx || this._lastY !== ry || this._lastH !== rh) {
            this._lastX = rx;
            this._lastY = ry;
            this._lastH = rh;
            this._el.style.left = `${rx}px`;
            this._el.style.top = `${ry}px`;
            this._el.style.height = `${rh}px`;
        }
    }

    applySettings({ width, height, color } = {}) {
        if (width != null) this._el.style.width = typeof width === 'number' ? `${width}px` : width;
        if (height != null) this._el.style.height = typeof height === 'number' ? `${height}px` : height;
        if (color != null) this._el.style.backgroundColor = color;
    }

    show() {
        this._el.style.display = 'block';
    }

    hide() {
        this._el.style.display = 'none';
    }

    destroy() {
        if (this._el) this._el.remove();
    }
}

/** Observes user interactions that may move the caret. */
class SelectionChangeObserver extends ISelectionObserver {
    constructor(callback) {
        super();
        this._callback = callback;
        this._bound = this._onEvent.bind(this);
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

    _onEvent() {
        if (typeof this._callback === 'function') this._callback();
    }
}

/** Stores settings via BetterDiscord API with localStorage fallback. */
class BetterDiscordStorage extends IStorage {
    constructor(pluginName = 'SmoothCaret') {
        super();
        this._pluginName = pluginName;
    }

    load(key, defaultValue) {
        try {
            if (typeof BdApi !== 'undefined') {
                if (BdApi.loadData) {
                    const d = BdApi.loadData(this._pluginName, key);
                    if (d !== undefined && d !== null) return d;
                }
                if (BdApi.getData) {
                    const d = BdApi.getData(this._pluginName, key);
                    if (d !== undefined && d !== null) return d;
                }
            }
            const raw = localStorage.getItem(`${this._pluginName}.${key}`);
            return raw ? JSON.parse(raw) : defaultValue;
        } catch {
            return defaultValue;
        }
    }

    save(key, value) {
        try {
            if (typeof BdApi !== 'undefined') {
                if (BdApi.saveData) {
                    BdApi.saveData(this._pluginName, key, value);
                    return;
                }
                if (BdApi.setData) {
                    BdApi.setData(this._pluginName, key, value);
                    return;
                }
            }
            localStorage.setItem(`${this._pluginName}.${key}`, JSON.stringify(value));
        } catch {
            /* swallow */
        }
    }
}

// ─── Factory ─────────────────────────────────────────────────────────────────
// DIP: consumers ask the factory for defaults instead of hard-coding new X().

function createDefaultDependencies(settings) {
    return {
        cssBuilder: new CaretCssBuilder(),
        styleManager: new DomStyleManager(),
        caret: new FixedPositionCaret(),
        observerFactory: (cb) => new SelectionChangeObserver(cb),
        storage: new BetterDiscordStorage()
    };
}

// ─── High-Level Module ──────────────────────────────────────────────────────
// Depends ONLY on abstractions (DIP). Coordinates them without knowing internals.

class SmoothCaret {
    constructor({
        cssBuilder,
        styleManager,
        caret,
        observerFactory,
        storage,
        defaultSettings = DEFAULT_SETTINGS
    } = {}) {
        this._defaultSettings = defaultSettings;
        this._storage = storage || new BetterDiscordStorage();
        this._settings = Object.assign({}, this._defaultSettings, this._storage.load('settings', {}));

        this._cssBuilder = cssBuilder || new CaretCssBuilder();
        this._styleManager = styleManager || new DomStyleManager();
        this._caret = caret || new FixedPositionCaret();
        this._observerFactory = observerFactory || ((cb) => new SelectionChangeObserver(cb));

        this._pollId = null;
        this._onFocus = null;

        this._updateCaret = this._updateCaret.bind(this);
    }

    // ─── Lifecycle ───

    start() {
        const css = this._cssBuilder.build(this._settings);
        this._styleManager.inject(css);
        this._caret.applySettings(this._settings);

        this._observer = this._observerFactory(this._updateCaret);
        this._observer.start();

        this._pollCaret = () => {
            this._updateCaret();
            this._pollId = requestAnimationFrame(this._pollCaret);
        };
        this._pollId = requestAnimationFrame(this._pollCaret);

        this._onFocus = () => this._updateCaret();
        document.addEventListener('focusin', this._onFocus);

        this._updateCaret();
    }

    stop() {
        if (this._pollId) cancelAnimationFrame(this._pollId);
        if (this._onFocus) document.removeEventListener('focusin', this._onFocus);
        if (this._observer) this._observer.stop();
        if (this._caret) this._caret.destroy();
        if (this._styleManager) this._styleManager.remove();
    }

    // ─── Settings Panel ───

    getSettingsPanel() {
        const panel = document.createElement('div');
        panel.style.padding = '10px';

        const title = document.createElement('h3');
        title.textContent = 'SmoothCaret Settings';
        panel.appendChild(title);

        // Blink
        panel.appendChild(this._createToggle('Enable caret blink', this._settings.blink, (v) => {
            this._settings.blink = v;
            this._persistAndApply();
        }));

        // Width
        panel.appendChild(this._createNumberInput('Width (px):', this._settings.width, 1, (v) => {
            this._settings.width = v || this._defaultSettings.width;
            this._persistAndApply();
        }));

        // Height
        panel.appendChild(this._createNumberInput('Height (px):', this._settings.height, 4, (v) => {
            this._settings.height = v || this._defaultSettings.height;
            this._persistAndApply();
        }));

        // Color
        panel.appendChild(this._createTextInput('Color:', this._settings.color, 'CSS color or var(...)', (v) => {
            this._settings.color = v || this._defaultSettings.color;
            this._persistAndApply();
        }));

        // Reset
        const resetBtn = document.createElement('button');
        resetBtn.textContent = 'Reset to defaults';
        resetBtn.style.marginTop = '8px';
        resetBtn.addEventListener('click', () => {
            this._settings = Object.assign({}, this._defaultSettings);
            this._persistAndApply();
            // Refresh panel (re-open to see changes)
        });
        panel.appendChild(resetBtn);

        return panel;
    }

    _createToggle(labelText, checked, onChange) {
        const row = document.createElement('div');
        row.style.marginBottom = '8px';
        const label = document.createElement('label');
        label.style.marginRight = '8px';
        label.textContent = labelText;
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = !!checked;
        input.addEventListener('change', () => onChange(input.checked));
        row.appendChild(label);
        row.appendChild(input);
        return row;
    }

    _createNumberInput(labelText, value, min, onChange) {
        const row = document.createElement('div');
        row.style.marginBottom = '8px';
        const label = document.createElement('label');
        label.style.marginRight = '8px';
        label.textContent = labelText;
        const input = document.createElement('input');
        input.type = 'number';
        input.min = String(min);
        input.value = value;
        input.addEventListener('change', () => onChange(parseInt(input.value, 10)));
        row.appendChild(label);
        row.appendChild(input);
        return row;
    }

    _createTextInput(labelText, value, placeholder, onChange) {
        const row = document.createElement('div');
        row.style.marginBottom = '8px';
        const label = document.createElement('label');
        label.style.marginRight = '8px';
        label.textContent = labelText;
        const input = document.createElement('input');
        input.type = 'text';
        input.value = value;
        input.placeholder = placeholder;
        input.addEventListener('change', () => onChange(input.value));
        row.appendChild(label);
        row.appendChild(input);
        return row;
    }

    _persistAndApply() {
        this._saveSettings();
        this._applySettings();
    }

    _saveSettings() {
        try {
            this._storage.save('settings', this._settings);
        } catch {
            /* swallow */
        }
    }

    _applySettings() {
        if (!this._styleManager) return;
        const css = this._cssBuilder.build(this._settings);
        this._styleManager.update(css);
        if (this._caret) this._caret.applySettings(this._settings);
    }

    // ─── Caret Positioning ───

    _updateCaret() {
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) {
            this._caret.hide();
            return;
        }

        const range = selection.getRangeAt(0);
        const editor = this._findEditor(range.commonAncestorContainer);
        if (!editor) {
            this._caret.hide();
            return;
        }

        if (!selection.isCollapsed) {
            this._caret.hide();
            return;
        }

        const rect = range.getBoundingClientRect();
        if (!rect) {
            this._caret.hide();
            return;
        }

        const height = rect.height || parseInt(window.getComputedStyle(editor).lineHeight, 10) || this._settings.height || 20;
        this._caret.setPosition(rect.left, rect.top, height);
        this._caret.show();
    }

    _findEditor(node) {
        while (node) {
            if (node.nodeType === 1) {
                const el = node;
                if (
                    el.getAttribute('data-slate-editor') === 'true' ||
                    el.getAttribute('contenteditable') === 'true' ||
                    el.getAttribute('role') === 'textbox'
                ) {
                    return el;
                }
            }
            node = node.parentNode || node.parentElement;
        }
        return null;
    }
}

module.exports = SmoothCaret;
