/**
 * Tasks Hub Card Loader Module
 * Unified Studio Slate Tasks & Calendar Schedule Hub (Top Control Bar, 7-Day Schedule & Due Window Rail,
 * Agenda 2-Column Split with UP NEXT & 4-Tier Urgency ToDo Cards, Week/Month Grids, and Replan/Day Modals).
 */

import { HAControlLoader } from "../ha-control-loader.js?v=0.6.0";

const VERSION = "1.0.1";
const SCRIPT_NAME = "tasks-hub-card-loader.js";

const loader = new HAControlLoader(SCRIPT_NAME, VERSION);
loader.loadModules(
  [],
  ["tasks-hub-card.js"]
);
