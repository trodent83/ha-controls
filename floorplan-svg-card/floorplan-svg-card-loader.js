import { HAControlLoader } from "../ha-control-loader.js?v=0.6.0";

const VERSION = "1.0.10";
const SCRIPT_NAME = "floorplan-svg-card-loader.js";

const loader = new HAControlLoader(SCRIPT_NAME, VERSION);
loader.loadModules(
  [],
  ["floorplan-svg-card.js"]
);
