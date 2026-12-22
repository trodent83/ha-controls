/**
 * Fit Grid Layout Loader Module
 * Handles dynamic cache-busted loading of JS modules and CSS stylesheets.
 */

import { HAControlLoader } from "../ha-control-loader.js?v=0.6.0";

// Cache-busting version parameter for script loading
const VERSION = "1.1.21";

// Name of this loader module script
const SCRIPT_NAME = "fit-grid-layout-loader.js";

// Initialize unified control loader
const loader = new HAControlLoader(SCRIPT_NAME, VERSION);

// Dynamically load runtime stylesheets and scripts (editor is lazy-loaded in getConfigElement)
loader.loadModules(
  [],
  ["fit-grid-layout.js"]
);
