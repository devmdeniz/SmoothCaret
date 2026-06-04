/**
 * @name SmoothCaret
 * @author DevMDeniz
 * @description Adds a macOS-like smooth caret to Discord's message input and provides settings.
 * @version 1.2.0 BETA
 */

'use strict';

const DEFAULT_SETTINGS = Object.freeze({
    blink: false,
    width: 2,
    height: 20,
    color: '#ffffff',
    transitionMs: 80,
    blinkInterval: 1000
});

// ─── Contracts ───────────────────────────────────────────────────────────────

class StyleBuilder {
    build(settings) {
        throw new Error('StyleBuilder#build must be implemented');
    }
}

class StyleSheet {
    add(css) { throw new Error('StyleSheet#add must be implemented'); }
    refresh(css) { throw new Error('StyleSheet#refresh must be implemented'); }
    clear() { throw new Error('StyleSheet#clear must be implemented'); }
}

class CaretView {
    moveTo(x, y, height) { throw new Error('CaretView#moveTo must be implemented'); }
    updateStyle(settings) { throw new Error('CaretView#updateStyle must be implemented'); }
    show() { throw new Error('CaretView#show must be implemented'); }
    hide() { throw new Error('CaretView#hide must be implemented'); }
    destroy() { throw new Error('CaretView#destroy must be implemented'); }
}

class InputWatcher {
    start() { throw new Error('InputWatcher#start must be implemented'); }
    stop() { throw new Error('InputWatcher#stop must be implemented'); }
}

class SettingsStore {
    load(key, defaultValue) { throw new Error('SettingsStore#load must be implemented'); }
    save(key, value) { throw new Error('SettingsStore#save must be implemented'); }
}

// ─── Implementations ─────────────────────────────────────────────────────────

class CaretStyleBuilder extends StyleBuilder {
    build(settings) {
        const {
            blink = false,
            width = 2,
            height = 20,
            color = '#ffffff',
            transitionMs = 80,
            blinkInterval = 1000
        } = settings;

        return `
        .smooth-caret {
            position: fixed;
            width: ${width}px;
            height: ${height}px;
            background-color: ${color};
            transition: left ${transitionMs}ms ease-out, top ${transitionMs}ms ease-out;
            pointer-events: none;
            z-index: 999999;
            will-change: left, top;
            opacity: 1;
            visibility: visible;
            ${blink ? `animation: smoothCaretBlink ${blinkInterval}ms step-end infinite;` : ''}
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

class DomStyleSheet extends StyleSheet {
    constructor(api = BdApi, id = 'SmoothCaretCSS') {
        super();
        this.api = api;
        this.id = id;
    }

    add(css) {
        this._inject(css);
    }

    refresh(css) {
        this._inject(css);
    }

    clear() {
        if (this.api?.DOM?.removeStyle) {
            this.api.DOM.removeStyle(this.id);
            return;
        }
        const el = document.getElementById(this.id);
        if (el) el.remove();
    }

    _inject(css) {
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

class ViewportCaret extends CaretView {
    constructor(className = 'smooth-caret') {
        super();
        this.el = document.createElement('div');
        this.el.className = className;
        this.el.style.display = 'none';
        document.body.appendChild(this.el);
    }

    moveTo(x, y, height) {
        const rx = Math.round(x);
        const ry = Math.round(y);
        const rh = Math.round(height);
        if (this.lastX !== rx || this.lastY !== ry || this.lastH !== rh) {
            this.lastX = rx;
            this.lastY = ry;
            this.lastH = rh;
            this.el.style.left = `${rx}px`;
            this.el.style.top = `${ry}px`;
            this.el.style.height = `${rh}px`;
        }
    }

    updateStyle({ width, height, color } = {}) {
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

class SelectionWatcher extends InputWatcher {
    constructor(callback) {
        super();
        this.callback = callback;
        this.boundHandler = this._handleEvent.bind(this);
    }

    start() {
        document.addEventListener('selectionchange', this.boundHandler);
        document.addEventListener('keyup', this.boundHandler);
        document.addEventListener('click', this.boundHandler);
        document.addEventListener('input', this.boundHandler, true);
    }

    stop() {
        document.removeEventListener('selectionchange', this.boundHandler);
        document.removeEventListener('keyup', this.boundHandler);
        document.removeEventListener('click', this.boundHandler);
        document.removeEventListener('input', this.boundHandler, true);
    }

    _handleEvent() {
        if (typeof this.callback === 'function') this.callback();
    }
}

class BetterDiscordStore extends SettingsStore {
    constructor(pluginName = 'SmoothCaret') {
        super();
        this.pluginName = pluginName;
    }

    load(key, defaultValue) {
        try {
            if (typeof BdApi !== 'undefined') {
                if (BdApi.loadData) {
                    const data = BdApi.loadData(this.pluginName, key);
                    if (data !== undefined && data !== null) return data;
                }
                if (BdApi.getData) {
                    const data = BdApi.getData(this.pluginName, key);
                    if (data !== undefined && data !== null) return data;
                }
            }
            const raw = localStorage.getItem(`${this.pluginName}.${key}`);
            return raw ? JSON.parse(raw) : defaultValue;
        } catch {
            return defaultValue;
        }
    }

    save(key, value) {
        try {
            if (typeof BdApi !== 'undefined') {
                if (BdApi.saveData) {
                    BdApi.saveData(this.pluginName, key, value);
                    return;
                }
                if (BdApi.setData) {
                    BdApi.setData(this.pluginName, key, value);
                    return;
                }
            }
            localStorage.setItem(`${this.pluginName}.${key}`, JSON.stringify(value));
        } catch {
            /* swallow */
        }
    }
}

function createDefaults() {
    return {
        styleBuilder: new CaretStyleBuilder(),
        styleSheet: new DomStyleSheet(),
        caretView: new ViewportCaret(),
        watcherFactory: (cb) => new SelectionWatcher(cb),
        store: new BetterDiscordStore()
    };
}

class SmoothCaret {
    constructor({
        styleBuilder,
        styleSheet,
        caretView,
        watcherFactory,
        store,
        defaultSettings = DEFAULT_SETTINGS
    } = {}) {
        this.defaultSettings = defaultSettings;
        this.store = store || new BetterDiscordStore();
        this.settings = Object.assign({}, this.defaultSettings, this.store.load('settings', {}));

        this.styleBuilder = styleBuilder || new CaretStyleBuilder();
        this.styleSheet = styleSheet || new DomStyleSheet();
        this.caretView = caretView || new ViewportCaret();
        this.watcherFactory = watcherFactory || ((cb) => new SelectionWatcher(cb));

        this.pollId = null;
        this.focusHandler = null;

        this.syncCaretPosition = this.syncCaretPosition.bind(this);
    }

    start() {
        const css = this.styleBuilder.build(this.settings);
        this.styleSheet.add(css);
        this.caretView.updateStyle(this.settings);

        this.watcher = this.watcherFactory(this.syncCaretPosition);
        this.watcher.start();

        this.pollCaret = () => {
            this.syncCaretPosition();
            this.pollId = requestAnimationFrame(this.pollCaret);
        };
        this.pollId = requestAnimationFrame(this.pollCaret);

        this.focusHandler = () => this.syncCaretPosition();
        document.addEventListener('focusin', this.focusHandler);

        this.syncCaretPosition();
    }

    stop() {
        if (this.pollId) cancelAnimationFrame(this.pollId);
        if (this.focusHandler) document.removeEventListener('focusin', this.focusHandler);
        if (this.watcher) this.watcher.stop();
        if (this.caretView) this.caretView.destroy();
        if (this.styleSheet) this.styleSheet.clear();
    }

    getSettingsPanel() {
        const panel = document.createElement('div');
        panel.style.padding = '10px';

        const title = document.createElement('h3');
        title.textContent = 'SmoothCaret Settings';
        panel.appendChild(title);

        panel.appendChild(this.buildToggle('Enable caret blink', this.settings.blink, (v) => {
            this.settings.blink = v;
            this.saveAndRefresh();
        }));

        panel.appendChild(this.buildNumberField('Width (px):', this.settings.width, 1, (v) => {
            this.settings.width = v || this.defaultSettings.width;
            this.saveAndRefresh();
        }));

        panel.appendChild(this.buildNumberField('Height (px):', this.settings.height, 4, (v) => {
            this.settings.height = v || this.defaultSettings.height;
            this.saveAndRefresh();
        }));

        panel.appendChild(this.buildColorField('Color:', this.settings.color, (v) => {
            this.settings.color = v || this.defaultSettings.color;
            this.saveAndRefresh();
        }));

        panel.appendChild(this.buildNumberField('Transition (ms):', this.settings.transitionMs, 0, (v) => {
            this.settings.transitionMs = v ?? this.defaultSettings.transitionMs;
            this.saveAndRefresh();
        }));

        panel.appendChild(this.buildNumberField('Blink interval (ms):', this.settings.blinkInterval, 100, (v) => {
            this.settings.blinkInterval = v ?? this.defaultSettings.blinkInterval;
            this.saveAndRefresh();
        }));

        const resetBtn = document.createElement('button');
        resetBtn.textContent = 'Reset to defaults';
        resetBtn.style.marginTop = '8px';
        resetBtn.addEventListener('click', () => {
            this.settings = Object.assign({}, this.defaultSettings);
            this.saveAndRefresh();
        });
        panel.appendChild(resetBtn);

        return panel;
    }

    buildToggle(labelText, checked, onChange) {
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

    buildNumberField(labelText, value, min, onChange) {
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

    buildColorField(labelText, value, onChange) {
        const row = document.createElement('div');
        row.style.marginBottom = '8px';
        row.style.display = 'flex';
        row.style.alignItems = 'center';
        row.style.gap = '6px';

        const label = document.createElement('label');
        label.style.marginRight = '8px';
        label.textContent = labelText;

        const colorPicker = document.createElement('input');
        colorPicker.type = 'color';
        colorPicker.value = /^#[0-9A-Fa-f]{6}$/.test(value) ? value : '#ffffff';
        colorPicker.style.width = '32px';
        colorPicker.style.height = '24px';
        colorPicker.style.padding = '0';
        colorPicker.style.border = 'none';
        colorPicker.style.cursor = 'pointer';

        const textInput = document.createElement('input');
        textInput.type = 'text';
        textInput.value = value;
        textInput.placeholder = 'CSS color or var(...)';
        textInput.style.flex = '1';

        colorPicker.addEventListener('input', () => {
            textInput.value = colorPicker.value;
            onChange(colorPicker.value);
        });

        textInput.addEventListener('change', () => {
            const v = textInput.value;
            if (/^#[0-9A-Fa-f]{6}$/.test(v)) {
                colorPicker.value = v;
            }
            onChange(v);
        });

        row.appendChild(label);
        row.appendChild(colorPicker);
        row.appendChild(textInput);
        return row;
    }

    saveAndRefresh() {
        this.saveSettings();
        this.refreshStyle();
    }

    saveSettings() {
        try {
            this.store.save('settings', this.settings);
        } catch {
            /* swallow */
        }
    }

    refreshStyle() {
        if (!this.styleSheet) return;
        const css = this.styleBuilder.build(this.settings);
        this.styleSheet.refresh(css);
        if (this.caretView) this.caretView.updateStyle(this.settings);
    }

    syncCaretPosition() {
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) {
            this.caretView.hide();
            return;
        }

        const range = selection.getRangeAt(0);
        const editor = this.findTextEditor(range.commonAncestorContainer);
        if (!editor) {
            this.caretView.hide();
            return;
        }

        if (!selection.isCollapsed) {
            this.caretView.hide();
            return;
        }

        const rect = range.getBoundingClientRect();
        if (!rect) {
            this.caretView.hide();
            return;
        }

        const height = rect.height || parseInt(window.getComputedStyle(editor).lineHeight, 10) || this.settings.height || 20;
        this.caretView.moveTo(rect.left, rect.top, height);
        this.caretView.show();
    }

    findTextEditor(node) {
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
