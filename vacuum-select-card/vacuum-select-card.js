import { HAControlBase, html } from "../ha-control-base.js?v=0.8.0";

/**
 * Cache-busting version parameter for dynamic asset loading, parsed from module import query string.
 * @type {string}
 */
const VERSION = new URL(import.meta.url).searchParams.get('v') || '1.1.2';

/**
 * VacuumSelectCard
 * A custom Home Assistant Lovelace card that displays a grid of selectable rooms for vacuuming.
 * Integrates with Home Assistant vacuum and input select/text helpers to sequence cleaning zones.
 * 
 * @extends HAControlBase
 */
class VacuumSelectCard extends HAControlBase {
  /**
   * Defines the reactive properties tracked by LitElement.
   * Inherits properties from HAControlBase and adds the local configuration object.
   * 
   * @static
   * @returns {Object} LitElement properties definition
   */
  static get properties() {
    return { ...super.properties, config: {} };
  }

  /**
   * Resolves the directory path hosting the translation localizations.
   * 
   * @type {string}
   */
  get translationPath() { return "/local/ha-controls/vacuum-select-card/translations"; }

  /**
   * Version parameter for translation cache-busting.
   * 
   * @type {string}
   */
  get translationVersion() { return VERSION; }

  /**
   * Creates and returns the configuration editor element for this card.
   * Home Assistant Lovelace visual editor links to this method.
   * 
   * @static
   * @returns {HTMLElement} The vacuum-select-card-editor configuration element
   */
  static async getConfigElement() {
    if (!customElements.get("vacuum-select-card-editor")) {
      await import(`./vacuum-select-card-editor.js?v=${VERSION}`);
    }
    return document.createElement("vacuum-select-card-editor");
  }



  /**
   * Renders the custom card's HTML template.
   * Displays room grids with animation effects and selection highlights based on state values.
   * 
   * @protected
   * @returns {import('lit-html').TemplateResult} The rendered template output
   */
  render() {
    if (!this.hass || !this.config) return html``;
    const vacuum = this.hass.states[this.config.vacuum_entity];
    const output = this.hass.states[this.config.output_entity];

    // Fetch the entity tracking the active room
    const cleaningStatusEntity = this.config.currently_cleaning_entity ? this.hass.states[this.config.currently_cleaning_entity] : null;

    // Convert state like "4.0" to integer 4 (ignore 0 / "0.0" / NaN)
    const parsedActive = cleaningStatusEntity && !['unknown', 'unavailable', 'none'].includes(cleaningStatusEntity.state)
      ? Math.floor(parseFloat(cleaningStatusEntity.state))
      : NaN;
    const currentRoomBeingCleaned = !isNaN(parsedActive) && parsedActive > 0 ? parsedActive : null;

    if (!vacuum || !output) return this.renderError(this._localize('missing_entities'));

    const currentMap = vacuum.attributes.selected_map;
    const allRooms = vacuum.attributes.rooms?.[currentMap] || [];
    let rooms = allRooms.filter(room => !this.config.rooms?.[room.id]?.disabled);

    const isReadonly = this.config.readonly_entity && this.hass.states[this.config.readonly_entity]?.state === 'on';

    const cleanSequence = (vacuum.attributes.cleaning_sequence || "").toString().split(",").map(id => id.trim());

    const sortBySequence = this.config.sort_by_sequence !== false;
    if (sortBySequence && cleanSequence.length > 0 && cleanSequence[0] !== "") {
      rooms = [...rooms].sort((a, b) => {
        const idxA = cleanSequence.indexOf(a.id.toString());
        const idxB = cleanSequence.indexOf(b.id.toString());
        return (idxA === -1 ? 999 : idxA) - (idxB === -1 ? 999 : idxB);
      });
    }

    let selectedRooms = [];
    try { selectedRooms = JSON.parse(output.state || "[]"); } catch (e) { selectedRooms = []; }
    const selectedSet = new Set((Array.isArray(selectedRooms) ? selectedRooms : []).map(x => String(x)));

    const allVisibleSelected = rooms.length > 0 && rooms.every(r => selectedSet.has(String(r.id)));

    const isMarkingEnabled = this.config.mark_active_room && this.hass.states[this.config.mark_active_room]?.state === 'on';

    return html`
      ${this.renderStyle('vacuum-select-card.css')}
      <div class="container ${isReadonly ? 'readonly' : ''} ${this.config.vacuum_only ? 'vacuum-only' : ''}" 
          style="--grid-columns: ${this.config.columns || 4}; 
                  --selection-color: ${this.config.selection_color || 'var(--primary-color)'}; 
                  --selection-foreground: ${this.config.selection_foreground || 'white'};
                  --cleaning-blink-color: ${this.config.mark_animation_background || '#4CAF50'};"
          data-vacuum-only="${this.config.vacuum_only ? 'true' : 'false'}">
        ${this.config.vacuum_only ? html`<div class="vacuum-only-pill">Vacuum Only</div>` : ''}
        <div class="room-grid">
          ${rooms.map(room => {
      const isSelected = selectedSet.has(String(room.id));
      const customConfig = this.config.rooms?.[room.id] || {};

      const roomIdInt = Math.floor(parseFloat(room.id));
      const showActiveCleaning = isMarkingEnabled && currentRoomBeingCleaned !== null && currentRoomBeingCleaned === roomIdInt;

      let animationClass = '';
      let animationStyle = '';
      if (showActiveCleaning) {
        const markingAnimation = customConfig.animation || this.config.mark_animation || 'none';
        animationClass = markingAnimation.toLowerCase() === 'none' ? '' : markingAnimation;
        const bgColor = this.config.mark_animation_background;
        const fgColor = this.config.mark_animation_foreground;
        if (bgColor || fgColor) {
          animationStyle = `${bgColor ? `background-color: ${bgColor} !important;` : ''} ${fgColor ? `color: ${fgColor} !important;` : ''}`;
        }
      }

      return html`
              <div class="room-button ${isSelected ? 'active' : ''} ${showActiveCleaning ? 'cleaning' : ''}" 
                   style="${animationStyle}"
                   @click="${() => !isReadonly && this._toggleRoom(room.id, selectedRooms, cleanSequence)}">
                <ha-icon 
                  class="${animationClass}" 
                  .icon="${customConfig.icon || room.icon || 'mdi:door'}">
                </ha-icon>
                <div class="name">${customConfig.label || room.name}</div>
              </div>
            `;
    })}
        </div>

        <!-- Toggle All Button - Defaults to Visible -->
        ${this.config.show_toggle !== false ? html`
          <div class="tile-button"
               @click="${() => !isReadonly && this._toggleAll(rooms, selectedRooms, cleanSequence)}">
            <div class="tile-icon-container">
              <ha-icon .icon="${allVisibleSelected ? 'mdi:toggle-switch' : 'mdi:toggle-switch-off-outline'}"></ha-icon>
            </div>
            <div class="tile-info">
            <span class="tile-name">${allVisibleSelected ? this._localize('deselect_all') : this._localize('select_all')}</span>
            <span class="tile-state">${this._localize('rooms_selected', { count: selectedRooms.length })}</span>
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }

  /**
   * Toggles the selection state of all visible rooms.
   * If not all are selected, it selects all of them and sorts the selection matching the vacuum's cleaning sequence attributes.
   * If all are selected, it deselects them completely.
   * 
   * @param {Array<Object>} rooms - List of visible room configurations from attributes
   * @param {Array<string|number>} selectedRooms - List of currently selected room IDs
   * @param {Array<string>} cleanSequence - Vacuum's pre-configured cleaning sequence priority list
   * @protected
   */
  _toggleAll(rooms, selectedRooms, cleanSequence) {
    const selectedSet = new Set((Array.isArray(selectedRooms) ? selectedRooms : []).map(x => String(x)));
    const allVisibleSelected = rooms.length > 0 && rooms.every(r => selectedSet.has(String(r.id)));

    let newSelection = [];

    if (!allVisibleSelected) {
      newSelection = rooms.map(r => r.id);
      newSelection.sort((a, b) => {
        const indexA = cleanSequence.indexOf(a.toString());
        const indexB = cleanSequence.indexOf(b.toString());
        return (indexA === -1 ? 99 : indexA) - (indexB === -1 ? 99 : indexB);
      });
    }

    const entityId = this.config.output_entity;
    const [domain] = entityId.split(".");
    const service = domain === "input_text" ? "set_value" : "select_option";
    const dataField = domain === "input_text" ? "value" : "option";

    this.hass.callService(domain, service, {
      entity_id: entityId,
      [dataField]: JSON.stringify(newSelection)
    });
  }

  /**
   * Toggles a single room selection and updates the output entity.
   * Sorts the selection according to the vacuum's active_segments order.
   * 
   * @param {string|number} roomId - Identifier of the clicked room to toggle
   * @param {Array<string|number>} selectedRooms - List of currently selected room IDs
   * @param {Array<string>} cleanSequence - Vacuum's pre-configured cleaning sequence priority list
   * @protected
   */
  _toggleRoom(roomId, selectedRooms, cleanSequence) {
    const hasRoom = selectedRooms.some(id => String(id) === String(roomId));
    let newSelection = hasRoom
      ? selectedRooms.filter(id => String(id) !== String(roomId))
      : [...selectedRooms, roomId];

    // Sort selection according to the custom active_segments sequence
    newSelection.sort((a, b) => {
      const indexA = cleanSequence.indexOf(a.toString());
      const indexB = cleanSequence.indexOf(b.toString());
      // If an ID is not in the sequence, put it at the end
      return (indexA === -1 ? 99 : indexA) - (indexB === -1 ? 99 : indexB);
    });

    const entityId = this.config.output_entity;
    const [domain] = entityId.split(".");

    // Select service based on entity domain
    const service = domain === "input_text" ? "set_value" : "select_option";
    const dataField = domain === "input_text" ? "value" : "option";

    this.hass.callService(domain, service, {
      entity_id: entityId,
      [dataField]: JSON.stringify(newSelection)
    });
  }

  /**
   * Returns default stub configuration details for this custom card.
   * Used when users click to add this card to their dashboards.
   * 
   * @static
   * @returns {Object} Stub configuration details
   */
  static getStubConfig() {
    return {
      vacuum_entity: "vacuum.robot",
      output_entity: "input_text.vacuum_rooms",
      currently_cleaning_entity: "sensor.vacuum_active_room",
      columns: 4,
      show_toggle: true,
      sort_by_sequence: true,
      vacuum_only: false
    };
  }

  /**
   * Sets the user configuration object for the card, validating required parameters.
   * Throws validation errors if essential fields like vacuum_entity or output_entity are omitted.
   * 
   * @param {Object} config - The raw configuration schema from Lovelace dashboard
   * @throws {Error} If vacuum_entity or output_entity is missing in dashboard config
   */
  setConfig(config) {
    if (!config.vacuum_entity) {
      throw new Error("You must configure vacuum_entity");
    }
    if (!config.output_entity) {
      throw new Error("You must configure output_entity");
    }
    this.config = {
      columns: 4,
      show_toggle: true,
      sort_by_sequence: true,
      vacuum_only: false,
      ...config
    };
  }
}

// Register custom element
if (!customElements.get("vacuum-select-card")) {
  customElements.define("vacuum-select-card", VacuumSelectCard);
}
window.customCards = window.customCards || [];
window.customCards.push({
  type: "vacuum-select-card",
  name: "Vacuum Select Card",
  description: "Creates a display grid for all the selectable rooms",
  preview: true
});
