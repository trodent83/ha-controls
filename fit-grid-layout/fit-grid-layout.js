import { HAControlBase, html } from "../ha-control-base.js?v=0.8.1";

const VERSION = new URL(import.meta.url).searchParams.get('v') || '1.1.29';

const _rootStyleCache = new WeakMap();

function setRootStyleProperty(prop, val) {
  const rootStyle = typeof document !== "undefined" ? document.documentElement?.style : null;
  if (!rootStyle || typeof rootStyle.setProperty !== "function") return;
  let cache = _rootStyleCache.get(rootStyle);
  if (!cache) {
    cache = new Map();
    _rootStyleCache.set(rootStyle, cache);
  }
  const strVal = String(val);
  if (cache.get(prop) === strVal) return;
  cache.set(prop, strVal);
  rootStyle.setProperty(prop, strVal);
}

/**
 * Evaluates standard Home Assistant Lovelace `visibility:` condition arrays against `hass`.
 * Implicitly ANDs top-level conditions, matching Home Assistant's `<hui-card>` behavior.
 */
export function evaluateLovelaceVisibility(visibility, hass) {
  if (!Array.isArray(visibility) || visibility.length === 0) return true;
  if (!hass || !hass.states) return true;

  const evalCond = (cond) => {
    if (!cond || typeof cond !== "object") return true;
    const type = cond.condition;
    if (type === "state") {
      const stateObj = hass.states[cond.entity];
      const current = stateObj ? String(stateObj.state) : "unavailable";
      if (cond.state !== undefined) {
        const allowed = Array.isArray(cond.state) ? cond.state.map(String) : [String(cond.state)];
        if (!allowed.includes(current)) return false;
      }
      if (cond.state_not !== undefined) {
        const forbidden = Array.isArray(cond.state_not) ? cond.state_not.map(String) : [String(cond.state_not)];
        if (forbidden.includes(current)) return false;
      }
      return true;
    }
    if (type === "numeric_state") {
      const stateObj = hass.states[cond.entity];
      if (!stateObj) return false;
      const raw = cond.attribute ? stateObj.attributes?.[cond.attribute] : stateObj.state;
      if (raw === undefined || raw === null || raw === "" || raw === "unavailable" || raw === "unknown") return false;
      const num = Number(raw);
      if (!Number.isFinite(num)) return false;
      if (cond.above !== undefined && !(num > Number(cond.above))) return false;
      if (cond.below !== undefined && !(num < Number(cond.below))) return false;
      return true;
    }
    if (type === "and") {
      return Array.isArray(cond.conditions) ? cond.conditions.every(evalCond) : true;
    }
    if (type === "or") {
      return Array.isArray(cond.conditions) ? cond.conditions.some(evalCond) : false;
    }
    if (type === "not") {
      return Array.isArray(cond.conditions) ? !cond.conditions.some(evalCond) : true;
    }
    if (type === "screen") {
      if (!cond.media_query || typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
      return Boolean(window.matchMedia(cond.media_query)?.matches);
    }
    if (type === "user") {
      if (!Array.isArray(cond.users) || !hass.user?.id) return true;
      return cond.users.includes(hass.user.id);
    }
    return true;
  };

  return visibility.every(evalCond);
}

/**
 * FitGridLayout
 * A custom Home Assistant view layout card that renders child cards inside a CSS Grid container.
 * Automatically monitors available screen space using ResizeObserver and MutationObserver,
 * and dynamically scales down the content (maintaining layout proportions) via CSS transform scale
 * so that it fits the screen exactly without overflowing or requiring vertical scrolling.
 *
 * @extends HAControlBase
 */
export class FitGridLayout extends HAControlBase {
  static async getConfigElement() {
    if (!customElements.get("fit-grid-layout-editor")) {
      await import(`./fit-grid-layout-editor.js?v=${VERSION}`);
    }
    return document.createElement("fit-grid-layout-editor");
  }

  get translationPath() {
    return "/local/ha-controls/fit-grid-layout/translations";
  }

  get translationVersion() {
    return VERSION;
  }

  _isCardVisible(card, index, hassObj = this.hass) {
    if (!card || card.hidden === true) return false;
    const cardCfg = card.config || card._config || this.config?.cards?.[index];
    if (cardCfg?.visibility && !evaluateLovelaceVisibility(cardCfg.visibility, hassObj)) {
      return false;
    }
    return true;
  }

  _computeCardsVisibilityMask(hassObj = this.hass) {
    if (!Array.isArray(this.cards) || this.cards.length === 0) return "";
    return this.cards.map((card, idx) => (this._isCardVisible(card, idx, hassObj) ? "1" : "0")).join("");
  }

  /**
   * Selective update filter: propagate `hass` directly to visible child cards and active popup
   * without re-rendering the entire grid container DOM on unrelated state ticks,
   * while re-rendering and marking layout dirty when card visibility changes.
   */
  shouldUpdate(changedProperties) {
    if (changedProperties.has("cards") || changedProperties.has("config")) {
      this._lastCardsVisibleMask = null;
    }

    const keys = Array.from(changedProperties.keys());
    const hasNonHass = keys.some((k) => k !== "hass");
    if (hasNonHass) {
      return true;
    }

    if (changedProperties.has("hass") && this.hass) {
      const oldHass = changedProperties.get("hass");
      let mask = "";
      if (Array.isArray(this.cards)) {
        mask = this.cards.map((card, idx) => {
          const visible = this._isCardVisible(card, idx, this.hass);
          if (visible && card) {
            card.hass = this.hass;
          }
          return visible ? "1" : "0";
        }).join("");
      }
      if (this._popupEl) {
        this._popupEl.hass = this.hass;
      }

      const prevMask = this._lastCardsVisibleMask !== null
        ? this._lastCardsVisibleMask
        : (oldHass ? this._computeCardsVisibilityMask(oldHass) : mask);
      this._lastCardsVisibleMask = mask;

      if (mask !== prevMask) {
        this._contentDirty = true;
        this._visibilityChanged = true;
        return true;
      }

      if (!oldHass || oldHass.language !== this.hass.language) {
        return true;
      }
    }

    return !this.hasUpdated;
  }

  static get properties() {
    return {
      ...super.properties,
      config: {},
      cards: { type: Array },
      _activePopup: { type: Boolean, state: true },
      _popupEl: { type: Object, state: true },
      _popupHeading: { type: String, state: true }
    };
  }

  constructor() {
    super();
    this.cards = [];
    this._activePopup = false;
    this._popupEl = null;
    this._popupHeading = "";
    this._popupStack = [];
    this._lastCardsVisibleMask = null;
    this._visibilityChanged = false;
    this._resizeObserver = null;
    this._mutationObserver = null;
    this._lastWidth = null;
    this._lastHeight = null;
    this._lastContentWidth = null;
    this._lastContentHeight = null;
    this._lastScale = null;
    this._contentDirty = true;
    this._observersAttached = false;
    this._hostListenersAttached = false;
    this._debounceTimer = null;
    this._postUpdateTimers = [];

    this._onScaleTrigger = () => {
      this._contentDirty = true;
      this._calculateScaleDebounced();
    };
    this._onViewportResize = () => {
      this._calculateScaleDebounced();
    };
    this._onShowPopup = (e) => this._handleShowPopup(e);
    this._onClosePopup = (e) => this._handleClosePopup(e);
    this._onLLCustom = (e) => this._handleLLCustom(e);

    // Document visibility change listener to clear cached dimensions and recalculate on wakeup
    this._handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        this._invalidateScaleCache();
        if (typeof requestAnimationFrame === "function") {
          requestAnimationFrame(() => this._calculateScaleDebounced());
        } else {
          this._calculateScaleDebounced();
        }
      }
    };
  }

  _invalidateScaleCache() {
    this._lastWidth = null;
    this._lastHeight = null;
    this._lastContentWidth = null;
    this._lastContentHeight = null;
    this._lastScale = null;
    this._contentDirty = true;
  }

  _debounce(func, wait) {
    return (...args) => {
      if (this._debounceTimer !== null) {
        clearTimeout(this._debounceTimer);
      }
      this._debounceTimer = setTimeout(() => {
        this._debounceTimer = null;
        func.apply(this, args);
      }, wait);
    };
  }

  _attachHostListeners() {
    if (this._hostListenersAttached) return;
    this._hostListenersAttached = true;

    this.addEventListener("show-grid-popup", this._onShowPopup);
    this.addEventListener("close-grid-popup", this._onClosePopup);
    this.addEventListener("ll-custom", this._onLLCustom);

    // Listen only for structural/resize events (excludes high-frequency animationend/transitionend)
    this._layoutEventTypes = [
      "iron-resize",
      "card-resized",
      "ll-rebuild",
      "location-changed",
      "load"
    ];
    this._layoutEventTypes.forEach((evt) => {
      this.addEventListener(evt, this._onScaleTrigger, { capture: true, passive: true });
    });
  }

  _attachObservers() {
    if (this._observersAttached) return;
    this._observersAttached = true;

    if (!this._calculateScaleDebounced) {
      this._calculateScaleDebounced = this._debounce(() => this._calculateScale(), 30);
    }

    if (typeof ResizeObserver !== "undefined") {
      if (!this._resizeObserver) {
        this._resizeObserver = new ResizeObserver((entries) => {
          // Only mark content dirty when a child wrapper/card resizes or container changes size
          if (entries && entries.length > 0) {
            this._contentDirty = true;
          }
          this._calculateScaleDebounced();
        });
      }
      this._observeElements();
    }

    this._setupMutationObserver();

    if (typeof window !== "undefined") {
      window.addEventListener("resize", this._onViewportResize);
      window.addEventListener("orientationchange", this._onViewportResize);
    }
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this._handleVisibilityChange);
    }
  }

  _detachObservers() {
    this._observersAttached = false;
    if (this._debounceTimer !== null) {
      clearTimeout(this._debounceTimer);
      this._debounceTimer = null;
    }
    this._clearPostUpdateCalculations();
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
    }
    if (this._mutationObserver) {
      this._mutationObserver.disconnect();
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("resize", this._onViewportResize);
      window.removeEventListener("orientationchange", this._onViewportResize);
    }
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this._handleVisibilityChange);
    }
  }

  connectedCallback() {
    super.connectedCallback();
    if (!this._calculateScaleDebounced) {
      this._calculateScaleDebounced = this._debounce(() => this._calculateScale(), 30);
    }
    this._attachHostListeners();
    if (this.hasUpdated) {
      this._invalidateScaleCache();
      this._attachObservers();
      this._schedulePostUpdateCalculations();
    }
  }

  firstUpdated() {
    if (!this._calculateScaleDebounced) {
      this._calculateScaleDebounced = this._debounce(() => this._calculateScale(), 30);
    }
    this._attachHostListeners();
    this._attachObservers();
    // Staggered initial scale computations to catch async card loads
    this._schedulePostUpdateCalculations();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._detachObservers();
  }

  updated(changedProperties) {
    super.updated(changedProperties);
    const hasCardsOrConfig = changedProperties.has("cards") || changedProperties.has("config");
    const hasHass = changedProperties.has("hass");

    if (hasCardsOrConfig || hasHass) {
      const cfgH = String(this.config?.layout?.height || "");
      if (cfgH && !cfgH.includes("100vh")) {
        this.style.height = cfgH;
      } else if (!cfgH) {
        this.style.height = "";
      }

      if (this.cards && Array.isArray(this.cards)) {
        this.cards.forEach((card, idx) => {
          if (card && this._isCardVisible(card, idx, this.hass)) {
            card.hass = this.hass;
          }
        });
        this._lastCardsVisibleMask = this._computeCardsVisibilityMask(this.hass);
      }
    }

    if (hasCardsOrConfig || this._visibilityChanged) {
      this._visibilityChanged = false;
      this._invalidateScaleCache();
      this._observeElements();
      this._setupMutationObserver();
      this._schedulePostUpdateCalculations();
    }

    if (hasHass && this._popupEl) {
      this._popupEl.hass = this.hass;
    }
  }

  _clearPostUpdateCalculations() {
    if (this._postUpdateTimers && this._postUpdateTimers.length > 0) {
      this._postUpdateTimers.forEach((id) => clearTimeout(id));
      this._postUpdateTimers = [];
    }
  }

  /**
   * Schedules post-update recalculations to catch async network responses and card renders.
   */
  _schedulePostUpdateCalculations() {
    this._clearPostUpdateCalculations();
    this._calculateScaleDebounced();
    const delays = [50, 200, 600, 1200];
    this._postUpdateTimers = delays.map((delay) =>
      setTimeout(() => {
        if (this.isConnected) {
          this._calculateScaleDebounced();
        }
      }, delay)
    );
  }

  /**
   * Attaches ResizeObserver to host, container, and card item wrappers.
   */
  _observeElements() {
    if (!this._resizeObserver) return;
    this._resizeObserver.disconnect();

    this._resizeObserver.observe(this);
    const container = this.shadowRoot?.getElementById("grid-container");
    if (container) {
      this._resizeObserver.observe(container);
    }

    const wrappers = this.shadowRoot?.querySelectorAll(".grid-item-wrapper") || [];
    wrappers.forEach((wrapper) => {
      this._resizeObserver.observe(wrapper);
      const card = wrapper.firstElementChild;
      if (card) {
        this._resizeObserver.observe(card);
      }
    });
  }

  /**
   * Observes direct structural additions/removals on the grid container without deep subtree thrashing.
   */
  _setupMutationObserver() {
    if (typeof MutationObserver === "undefined") return;
    if (!this._mutationObserver) {
      this._mutationObserver = new MutationObserver(() => {
        this._contentDirty = true;
        this._calculateScaleDebounced();
      });
    } else {
      this._mutationObserver.disconnect();
    }

    const container = this.shadowRoot?.getElementById("grid-container");
    if (container) {
      try {
        this._mutationObserver.observe(container, {
          childList: true
        });
      } catch (e) { }
    }
  }

  get _debugEnabled() {
    return window.haControlsDebug || window.location?.search?.includes('ha_debug') || this.config?.debug;
  }

  _handleShowPopup(e) {
    const detail = e.detail;
    if (!detail) return;
    this._showPopup(detail);
  }

  _handleLLCustom(e) {
    const detail = e.detail;
    if (this._debugEnabled) {
      console.log("[FitGridLayout] RECEIVED ll-custom event! detail:", JSON.stringify(detail));
    }
    if (!detail) return;

    if (detail.grid_popup_close) {
      e.stopPropagation();
      const service = detail.perform_action || detail.service;
      if (service) {
        const [domain, serviceName] = service.split('.');
        this.hass.callService(domain, serviceName, detail.data, detail.target);
      }
      this._handleClosePopup();
      return;
    }

    const popupDetail = detail.grid_popup || detail.group_popup;
    if (popupDetail) {
      e.stopPropagation();
      this._showPopup(popupDetail);
    }
  }

  async _showPopup(popupDetail) {
    if (this._debugEnabled) {
      console.log("[FitGridLayout] _showPopup triggered! popupDetail:", JSON.stringify(popupDetail));
    }
    let heading = "";
    let cardConfig = null;

    if (popupDetail.body) {
      heading = popupDetail.heading || "";
      cardConfig = popupDetail.body;
    } else {
      cardConfig = popupDetail;
    }

    if (popupDetail.popup_id && this.config.popups && this.config.popups[popupDetail.popup_id]) {
      const staticPopup = this.config.popups[popupDetail.popup_id];
      if (staticPopup.body) {
        heading = staticPopup.heading || heading;
        cardConfig = staticPopup.body;
      } else {
        cardConfig = staticPopup;
      }
    }

    if (this._debugEnabled) {
      console.log("[FitGridLayout] Resolved popup cardConfig:", JSON.stringify(cardConfig), "heading:", heading);
    }

    if (!cardConfig || !cardConfig.type) {
      console.warn("[FitGridLayout] Missing cardConfig or cardConfig.type in popup!");
      return;
    }

    try {
      let el;
      if (window.loadCardHelpers) {
        if (this._debugEnabled) {
          console.log("[FitGridLayout] Creating card element via window.loadCardHelpers");
        }
        const helpers = await window.loadCardHelpers();
        el = helpers.createCardElement(cardConfig);
      } else {
        if (this._debugEnabled) {
          console.log("[FitGridLayout] loadCardHelpers unavailable, falling back to manual creation");
        }
        let tag = cardConfig.type;
        if (tag.startsWith("custom:")) {
          tag = tag.slice(7);
        } else if (!tag.startsWith("hui-")) {
          tag = `hui-${tag}-card`;
        }
        el = document.createElement(tag);
        el.setConfig(cardConfig);
      }

      el.hass = this.hass;
      if (this._activePopup && this._popupEl) {
        this._popupStack.push({ el: this._popupEl, heading: this._popupHeading });
      }
      this._popupEl = el;
      this._popupHeading = heading;
      this._activePopup = true;
      this.requestUpdate();
    } catch (err) {
      console.error(`[FitGridLayout] Failed to create popup card:`, err);
    }
  }

  _handleClosePopup(ev) {
    const closeAll = Boolean(ev?.detail?.closeAll || ev?.closeAll);
    if (!closeAll && Array.isArray(this._popupStack) && this._popupStack.length > 0) {
      const prev = this._popupStack.pop();
      if (prev.el && this.hass) {
        prev.el.hass = this.hass;
      }
      this._popupEl = prev.el;
      this._popupHeading = prev.heading || "";
      this._activePopup = true;
      this.requestUpdate();
      return;
    }
    this._popupStack = [];
    this._activePopup = false;
    this._popupEl = null;
    this._popupHeading = "";
  }

  /**
   * Measures unscaled grid content size vs available host size and applies zero-scroll scale transformation.
   * Skips redundant layout reflows and CSS property writes when dimensions and scale are unchanged.
   */
  _calculateScale() {
    const container = this.shadowRoot?.getElementById("grid-container");
    if (!container) return;

    // 1. Get host's actual available dimensions
    const rect = this.getBoundingClientRect();
    const availableWidth = this.clientWidth || (rect.width > 0 ? rect.width : window.innerWidth);

    const topOffset = rect.top > 0 ? rect.top : 0;
    const viewportRemaining = Math.max(100, window.innerHeight - topOffset);
    const cfgHeight = String(this.config?.layout?.height || "");
    const isDynamicViewportHeight = cfgHeight.includes("100vh");
    if (isDynamicViewportHeight && window.innerHeight > 0) {
      this.style.height = `${viewportRemaining}px`;
    }

    // Available height capped strictly at viewport remaining space to guarantee zero vertical scrolling
    const availableHeight = isDynamicViewportHeight
      ? viewportRemaining
      : (this.clientHeight > 0 ? Math.min(this.clientHeight, viewportRemaining) : viewportRemaining);

    if (availableWidth <= 0 || availableHeight <= 0) return;

    // On narrow portrait smartphones (<= 680px wide), multi-column desktop/tablet views switch to 1-col scrollable mobile stack
    const rawCols = String(this.config?.layout?.['grid-template-columns'] || '1fr').trim();
    const isMultiColGrid = rawCols.split(/\s+/).length > 1;
    const isNarrowPortrait = availableWidth <= 680 && availableHeight > availableWidth;
    if (isMultiColGrid && isNarrowPortrait) {
      if (container.classList) container.classList.add("is-mobile-stack");
      container.style.transform = "none";
      container.style.width = "100%";
      container.style.height = "100%";
      container.style.overflowX = "hidden";
      container.style.overflowY = "auto";
      this._lastWidth = availableWidth;
      this._lastHeight = availableHeight;
      this._lastScale = 1;
      this._contentDirty = false;
      this.style.setProperty('--fit-layout-scale', '1');
      setRootStyleProperty('--fit-layout-scale', '1');
      return;
    }
    if (!isNarrowPortrait && container.classList) {
      container.classList.remove("is-mobile-stack");
    }
    container.style.overflowY = "";
    container.style.overflowX = "";

    const viewportUnchanged =
      this._lastWidth !== null &&
      this._lastHeight !== null &&
      Math.abs(availableWidth - this._lastWidth) < 0.5 &&
      Math.abs(availableHeight - this._lastHeight) < 0.5;

    // Fast cache hit: if viewport is unchanged, content isn't dirty, and we already have a scale, skip reflow!
    if (viewportUnchanged && !this._contentDirty && this._lastScale !== null) {
      return;
    }

    if (!viewportUnchanged) {
      this.style.setProperty('--fit-available-width', `${availableWidth}px`);
      this.style.setProperty('--fit-available-height', `${availableHeight}px`);
      setRootStyleProperty('--fit-available-width', `${availableWidth}px`);
      setRootStyleProperty('--fit-available-height', `${availableHeight}px`);
    }

    // Save previous applied transform styles so cache-hit exit can restore without churn
    const prevTransform = container.style.transform;
    const prevTransformOrigin = container.style.transformOrigin;
    const prevWidth = container.style.width;
    const prevHeight = container.style.height;
    const originalTransition = container.style.transition;
    const originalOverflow = container.style.overflow;

    // 2. Temporarily render at scale 1.0 with auto height to measure natural dimensions
    container.style.transition = "none";
    container.style.overflow = "hidden";
    container.style.transform = "none";
    container.style.width = `${availableWidth}px`;
    container.style.height = "auto";

    // Single synchronous layout read
    let contentWidth = container.scrollWidth;
    let contentHeight = Math.max(container.scrollHeight, container.offsetHeight);

    const containerPaddingBottom = parseInt(getComputedStyle(container).paddingBottom) || 8;
    const containerPaddingRight = parseInt(getComputedStyle(container).paddingRight) || 8;
    let maxChildBottom = 0;
    let maxChildRight = 0;
    const wrappers = container.querySelectorAll(".grid-item-wrapper");

    wrappers.forEach((w) => {
      const wTop = w.offsetTop || 0;
      const wLeft = w.offsetLeft || 0;
      const isScrollable = Boolean(w.classList && w.classList.contains("is-scrollable"));
      let maxCardHeight = 0;
      let maxCardWidth = Math.max(w.offsetWidth || 0, w.scrollWidth || 0);

      if (isScrollable) {
        maxCardHeight = w.offsetHeight || 0;
      } else {
        maxCardHeight = Math.max(w.offsetHeight || 0, w.scrollHeight || 0);

        const card = w.firstElementChild;
        if (card) {
          const cHeight = Math.max(card.offsetHeight || 0, card.scrollHeight || 0);
          const cWidth = Math.max(card.offsetWidth || 0, card.scrollWidth || 0);
          maxCardHeight = Math.max(maxCardHeight, cHeight);
          maxCardWidth = Math.max(maxCardWidth, cWidth);

          if (card.shadowRoot) {
            Array.from(card.shadowRoot.children).forEach((sChild) => {
              const pos = (typeof getComputedStyle === "function" && sChild.nodeType === 1)
                ? getComputedStyle(sChild)?.position
                : "";
              if (pos === "fixed") return;
              const sHeight = Math.max(sChild.offsetHeight || 0, sChild.scrollHeight || 0);
              const sWidth = Math.max(sChild.offsetWidth || 0, sChild.scrollWidth || 0);
              maxCardHeight = Math.max(maxCardHeight, sHeight);
              maxCardWidth = Math.max(maxCardWidth, sWidth);
            });
          }
        }
      }

      const itemBottom = wTop + maxCardHeight;
      if (itemBottom > maxChildBottom) {
        maxChildBottom = itemBottom;
      }
      const itemRight = wLeft + maxCardWidth;
      if (itemRight > maxChildRight) {
        maxChildRight = itemRight;
      }
    });

    if (maxChildBottom > 0) {
      contentHeight = Math.max(contentHeight, maxChildBottom + containerPaddingBottom);
    }
    if (maxChildRight > 0) {
      contentWidth = Math.max(contentWidth, maxChildRight + containerPaddingRight);
    }

    // If a 1-column hub view (e.g. Tasks, Bus, Safety) stacks vertically > 1.12x screen height on a narrow portrait phone, switch to 1:1 mobile scroll
    if (isNarrowPortrait && contentHeight > availableHeight * 1.12) {
      if (container.classList) container.classList.add("is-mobile-stack");
      container.style.transform = "none";
      container.style.width = "100%";
      container.style.height = "100%";
      container.style.transition = originalTransition;
      container.style.overflowX = "hidden";
      container.style.overflowY = "auto";
      this._lastWidth = availableWidth;
      this._lastHeight = availableHeight;
      this._lastContentWidth = contentWidth;
      this._lastContentHeight = contentHeight;
      this._lastScale = 1;
      this._contentDirty = false;
      this.style.setProperty('--fit-layout-scale', '1');
      setRootStyleProperty('--fit-layout-scale', '1');
      return;
    } else if (isNarrowPortrait && container.classList) {
      container.classList.remove("is-mobile-stack");
    }

    const contentUnchanged =
      this._lastContentWidth !== null &&
      this._lastContentHeight !== null &&
      Math.abs(contentWidth - this._lastContentWidth) < 0.5 &&
      Math.abs(contentHeight - this._lastContentHeight) < 0.5;

    if (viewportUnchanged && contentUnchanged && this._lastScale !== null) {
      container.style.transform = prevTransform;
      container.style.transformOrigin = prevTransformOrigin;
      container.style.width = prevWidth;
      container.style.height = prevHeight;
      container.style.transition = originalTransition;
      container.style.overflow = originalOverflow;
      this._contentDirty = false;
      return;
    }

    // 3. Compute optimal zero-scroll scale factor
    const scaleX = contentWidth > 0 ? (availableWidth / contentWidth) : 1.0;
    const scaleY = contentHeight > 0 ? (availableHeight / contentHeight) : 1.0;

    let scale = Math.min(scaleX, scaleY);
    if (scale > 1.0) scale = 1.0;
    if (scale < 0.2) scale = 0.2;

    const roundedScale = Math.round(scale * 1000) / 1000;

    // 4. Apply scale transforms and container sizing
    if (roundedScale < 1.0) {
      container.style.width = `${availableWidth / roundedScale}px`;
      container.style.height = `${availableHeight / roundedScale}px`;
      container.style.transform = `scale(${roundedScale})`;
      container.style.transformOrigin = "top left";
    } else {
      container.style.width = "100%";
      container.style.height = "100%";
      container.style.transform = "none";
    }

    container.style.transition = originalTransition;
    container.style.overflow = originalOverflow;

    const scaleChanged = this._lastScale === null || Math.abs(roundedScale - this._lastScale) > 0.001;

    // Cache latest measured dimensions & mark clean
    this._lastWidth = availableWidth;
    this._lastHeight = availableHeight;
    this._lastContentWidth = contentWidth;
    this._lastContentHeight = contentHeight;
    this._lastScale = roundedScale;
    this._contentDirty = false;

    if (scaleChanged || !viewportUnchanged) {
      this.style.setProperty('--fit-layout-scale', `${roundedScale}`);
      setRootStyleProperty('--fit-layout-scale', `${roundedScale}`);

      const popupMaxWidth = `${Math.min(920, availableWidth * 0.92 / roundedScale)}px`;
      const popupMaxHeight = `${Math.min(800, availableHeight * 0.92 / roundedScale)}px`;
      const overlayWidth = `${100 / roundedScale}vw`;
      const overlayHeight = `${100 / roundedScale}vh`;

      this.style.setProperty('--fit-popup-max-width', popupMaxWidth);
      this.style.setProperty('--fit-popup-max-height', popupMaxHeight);
      this.style.setProperty('--fit-popup-overlay-width', overlayWidth);
      this.style.setProperty('--fit-popup-overlay-height', overlayHeight);

      setRootStyleProperty('--fit-popup-max-width', popupMaxWidth);
      setRootStyleProperty('--fit-popup-max-height', popupMaxHeight);
      setRootStyleProperty('--fit-popup-overlay-width', overlayWidth);
      setRootStyleProperty('--fit-popup-overlay-height', overlayHeight);
    }
  }

  _isConfigMatch(c1, c2) {
    if (!c1 || !c2) return false;
    if (c1.type !== c2.type) return false;
    if (c1.entity !== c2.entity) return false;
    if (c1.name !== c2.name) return false;
    if (c1.title !== c2.title) return false;

    if (c1.cards && c2.cards) {
      if (c1.cards.length !== c2.cards.length) return false;
      for (let i = 0; i < c1.cards.length; i++) {
        const type1 = c1.cards[i] ? c1.cards[i].type : undefined;
        const type2 = c2.cards[i] ? c2.cards[i].type : undefined;
        if (type1 !== type2) return false;
      }
    }

    return true;
  }

  _getViewLayout(card, index) {
    if (!card) return {};

    const cardConfig = card.config || card._config || (card.host && (card.host.config || card.host._config));

    if (cardConfig) {
      if (cardConfig.view_layout) {
        return cardConfig.view_layout;
      }

      if (this.config && this.config.cards) {
        const matched = this.config.cards.find((c) => this._isConfigMatch(c, cardConfig));
        if (matched && matched.view_layout) {
          return matched.view_layout;
        }
      }
    }

    if (this.config && this.config.cards && this.config.cards[index]) {
      return this.config.cards[index].view_layout || {};
    }

    return {};
  }

  setConfig(config) {
    this.config = config;
  }

  render() {
    if (!this.config || !this.hass) return html``;

    const layout = this.config.layout || {};

    let areas = "none";
    if (layout['grid-template-areas']) {
      areas = layout['grid-template-areas'].replace(/\r?\n/g, ' ').trim();
    }

    const gridStyle = `
      display: grid;
      grid-template-columns: ${layout['grid-template-columns'] || '1fr'};
      grid-template-rows: ${layout['grid-template-rows'] || 'auto'};
      grid-template-areas: ${areas};
      gap: ${layout.gap || '8px'};
      box-sizing: border-box;
      padding: ${layout.padding || '8px'};
    `;

    const renderItemWrapper = (card, index, inStack = false) => {
      const viewLayout = this._getViewLayout(card, index);
      const gridArea = viewLayout['grid-area'] || viewLayout.grid_area || viewLayout.gridArea || '';
      const placeSelf = viewLayout['place-self'] || viewLayout.place_self || viewLayout.placeSelf || '';
      const alignSelf = viewLayout['align-self'] || viewLayout.align_self || viewLayout.alignSelf || '';
      const justifySelf = viewLayout['justify-self'] || viewLayout.justify_self || viewLayout.justifySelf || '';
      const isScrollable = viewLayout.scrollable === true;
      const maxHeight = viewLayout['max-height'] || viewLayout.max_height || viewLayout.maxHeight || '';
      const isPanel = viewLayout.panel === true;
      const isGrow = viewLayout.grow === true;
      const rawAccent = String(viewLayout.accent || '').toLowerCase();
      const validAccents = new Set(['sky', 'teal', 'purple', 'ok', 'amber', 'orange', 'danger']);
      const accentClass = validAccents.has(rawAccent) ? `ss-accent-${rawAccent}` : '';

      const style = `
            ${!inStack && gridArea ? `grid-area: ${gridArea};` : ''}
            ${!inStack && placeSelf ? `place-self: ${placeSelf};` : ''}
            ${!inStack && alignSelf ? `align-self: ${alignSelf};` : ''}
            ${!inStack && justifySelf ? `justify-self: ${justifySelf};` : ''}
            ${maxHeight ? `max-height: ${maxHeight};` : ''}
            ${isScrollable ? 'overflow-y: auto; overflow-x: hidden; min-height: 0;' : ''}
            width: 100%;
            height: ${inStack ? 'auto' : '100%'};
            ${inStack ? (isGrow ? 'flex: 1 1 0%; min-height: 0;' : 'flex: 0 0 auto;') : ''}
            box-sizing: border-box;
          `;
      return html`
            <div class="grid-item-wrapper ${isScrollable ? 'is-scrollable' : ''} ${isPanel ? 'ss-panel' : ''} ${isGrow ? 'is-grow' : ''} ${accentClass}" style="${style}">
              ${card}
            </div>
          `;
    };

    const rawCardList = this.cards || [];
    const visibleEntries = [];
    rawCardList.forEach((card, index) => {
      if (!card || card.hidden === true) return;
      const cardCfg = card.config || card._config || this.config?.cards?.[index];
      if (cardCfg?.visibility && !evaluateLovelaceVisibility(cardCfg.visibility, this.hass)) return;
      visibleEntries.push({ card, index });
    });

    const areaBuckets = new Map();
    visibleEntries.forEach(({ card, index }) => {
      const vl = this._getViewLayout(card, index);
      const area = vl['grid-area'] || vl.grid_area || vl.gridArea || '';
      if (area) {
        if (!areaBuckets.has(area)) areaBuckets.set(area, []);
        areaBuckets.get(area).push({ card, index });
      }
    });
    const renderedAreas = new Set();
    const gridChildren = [];
    visibleEntries.forEach(({ card, index }) => {
      const vl = this._getViewLayout(card, index);
      const area = vl['grid-area'] || vl.grid_area || vl.gridArea || '';
      if (area && (areaBuckets.get(area)?.length || 0) > 1) {
        if (renderedAreas.has(area)) return;
        renderedAreas.add(area);
        const group = areaBuckets.get(area);
        gridChildren.push(html`
          <div class="grid-area-stack" style="grid-area: ${area};">
            ${group.map(entry => renderItemWrapper(entry.card, entry.index, true))}
          </div>
        `);
      } else {
        gridChildren.push(renderItemWrapper(card, index, false));
      }
    });

    return html`
      ${this.renderStyle("fit-grid-layout.css")}
      <div id="grid-container" class="${this._activePopup ? 'popup-active' : ''}" style="${gridStyle}">
        ${gridChildren}
      </div>

      ${this._activePopup && this._popupEl ? html`
        <div class="popup-scrim" @click="${() => this._handleClosePopup({ detail: { closeAll: true } })}"></div>
        <div class="popup-window-container">
          <div class="popup-card-wrapper">
            ${this._popupHeading ? html`
              <div class="popup-header">
                <h3>${this._popupHeading}</h3>
              </div>
            ` : html``}
            <div class="popup-body">
              ${this._popupEl}
            </div>
            <button class="popup-close-btn" @click="${(e) => this._handleClosePopup(e)}">×</button>
          </div>
        </div>
      ` : html``}
    `;
  }
}

if (!customElements.get("fit-grid-layout")) {
  customElements.define("fit-grid-layout", FitGridLayout);
}

/**
 * FitStackCard (custom:fit-stack-card)
 * Full-height vertical flex stack container for Studio Slate panels so child cards
 * with `grow: true` expand vertically and `align_bottom: true` / `compact: true`
 * anchor cleanly to the bottom of a panel (unlike HA's CSS-grid hui-grid-card).
 */
export class FitStackCard extends HAControlBase {
  static get properties() {
    return {
      ...super.properties,
      config: {},
      _cards: { state: true }
    };
  }

  get translationPath() { return "/local/ha-controls/fit-grid-layout/translations"; }
  get translationVersion() { return VERSION; }

  constructor() {
    super();
    this._cards = [];
    this._lastVisibleMask = "";
  }

  _isItemVisible(item) {
    if (!item) return false;
    if (item.el?.hidden === true) return false;
    if (item.cfg?.visibility) {
      return evaluateLovelaceVisibility(item.cfg.visibility, this.hass);
    }
    return true;
  }

  shouldUpdate(changedProps) {
    const hasNonHass = Array.from(changedProps.keys()).some((k) => k !== "hass");
    let mask = this._lastVisibleMask;

    if (Array.isArray(this._cards) && this.hass) {
      mask = this._cards.map((it) => {
        const visible = this._isItemVisible(it);
        if (visible && it?.el && changedProps.has("hass")) {
          it.el.hass = this.hass;
        }
        return visible ? "1" : "0";
      }).join("");
    }

    if (hasNonHass || !this.hasUpdated) {
      return true;
    }

    if (changedProps.has("hass")) {
      const oldHass = changedProps.get("hass");
      if (!oldHass || !this.hass || oldHass.language !== this.hass.language) {
        return true;
      }
      return mask !== this._lastVisibleMask;
    }

    return true;
  }

  async setConfig(config) {
    if (!config || !Array.isArray(config.cards)) {
      throw new Error("fit-stack-card requires a 'cards' array");
    }
    this.config = config;
    this._lastVisibleMask = "";
    const helpers = (typeof window !== "undefined" && window.loadCardHelpers)
      ? await window.loadCardHelpers()
      : null;
    this._cards = config.cards.map((c) => {
      let el;
      if (helpers) {
        el = helpers.createCardElement(c);
      } else {
        let tag = String(c.type || "div");
        if (tag.startsWith("custom:")) tag = tag.slice(7);
        else if (!tag.startsWith("hui-")) tag = `hui-${tag}-card`;
        el = document.createElement(tag);
        if (typeof el.setConfig === "function") el.setConfig(c);
      }
      const item = { el, cfg: c };
      if (this.hass && this._isItemVisible(item)) {
        el.hass = this.hass;
      }
      return item;
    });
  }

  updated(changedProps) {
    super.updated(changedProps);
    if (Array.isArray(this._cards)) {
      if (changedProps.has("hass") || changedProps.has("_cards")) {
        for (const item of this._cards) {
          if (item?.el && this._isItemVisible(item) && item.el.hass !== this.hass) {
            item.el.hass = this.hass;
          }
        }
      }
      const mask = this._cards.map((it) => (this._isItemVisible(it) ? "1" : "0")).join("");
      if (this._lastVisibleMask !== "" && mask !== this._lastVisibleMask) {
        this.dispatchEvent(new CustomEvent("card-resized", { bubbles: true, composed: true }));
      }
      this._lastVisibleMask = mask;
    }
  }

  render() {
    const gap = this.config?.gap || "8px";
    return html`
      <style>
        :host {
          display: flex;
          flex-direction: column;
          flex: 1 1 auto;
          width: 100%;
          height: 100%;
          min-width: 0;
          min-height: 0;
        }
        .fit-stack-root {
          display: flex;
          flex-direction: column;
          flex: 1 1 auto;
          width: 100%;
          height: 100%;
          min-width: 0;
          min-height: 0;
          gap: var(--fit-stack-gap, 8px);
          box-sizing: border-box;
        }
        .fit-stack-item {
          display: flex;
          flex-direction: column;
          min-width: 0;
          flex: 0 0 auto;
        }
        .fit-stack-item > * {
          width: 100%;
        }
        .fit-stack-item.is-grow {
          flex: 1 1 0%;
          min-height: 0;
        }
        .fit-stack-item.is-grow > * {
          flex: 1 1 auto;
          height: 100%;
        }
        .fit-stack-item.is-align-bottom {
          margin-top: auto;
        }
        .fit-stack-item.is-center-spacer {
          margin-top: auto;
          margin-bottom: auto;
        }
      </style>
      <div class="fit-stack-root" style="--fit-stack-gap: ${gap};">
        ${(this._cards || []).filter((item) => this._isItemVisible(item)).map(({ el, cfg }) => {
          const isGrow = cfg?.grow === true;
          const isBottom = cfg?.align_bottom === true || cfg?.compact === true;
          const isCenter = cfg?.align_center === true;
          return html`
            <div class="fit-stack-item ${isGrow ? 'is-grow' : ''} ${isBottom ? 'is-align-bottom' : ''} ${isCenter ? 'is-center-spacer' : ''}">
              ${el}
            </div>
          `;
        })}
      </div>
    `;
  }
}

if (!customElements.get("fit-stack-card")) {
  customElements.define("fit-stack-card", FitStackCard);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: "fit-grid-layout",
  name: "Fit Grid Layout",
  description: "A custom view layout engine that automatically scales dashboard grids to fit screen dimensions exactly.",
  preview: false
});
