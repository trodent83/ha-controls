import { HAControlLoader } from "../ha-control-loader.js?v=0.6.0";

const VERSION = "1.0.1";
const SCRIPT_NAME = "appliance-activity-card-loader.js";

const loader = new HAControlLoader(SCRIPT_NAME, VERSION);
loader.loadModules(
  [],
  ["appliance-activity-card.js"]
);
