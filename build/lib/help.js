"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var help_exports = {};
__export(help_exports, {
  COMMANDS: () => COMMANDS,
  HELP: () => HELP
});
module.exports = __toCommonJS(help_exports);
const COMMANDS = [
  { command: "help", write: false },
  { command: "getHealth", write: false },
  { command: "dm:instanceInfo", write: false },
  { command: "dm:loadDevices", write: false },
  { command: "dm:deviceInfo", write: false },
  { command: "dm:deviceStatus", write: false },
  { command: "dm:deviceDetails", write: false },
  { command: "dm:instanceAction", write: true },
  { command: "dm:deviceAction", write: true },
  { command: "dm:deviceControl", write: true },
  { command: "dm:deviceControlState", write: false },
  { command: "dm:deviceLoadProgress", write: false },
  { command: "dm:actionProgress", write: true }
];
const HELP = `ioBroker.mydlink: controls D-Link smart plugs (DSP-W115, DSP-W215, power strip DSP-W245), motion detectors
(DCH-S150) and sirens (DCH-S220) in the local network. Devices are controlled and read with states, there is no
command to switch them.

Commands (sendTo mydlink.0):
- help {}: this text; answer {help, commands}
- getHealth {lang?}: problems with the login to the devices, e.g. a wrong PIN, for the system health of admin;
  answer [{check, severity, lens, subject, title, message}], an empty list if there are none
- dm:instanceInfo, dm:loadDevices, dm:deviceInfo, dm:deviceStatus, dm:deviceDetails, dm:deviceControlState,
  dm:deviceLoadProgress (read) and dm:instanceAction, dm:deviceAction, dm:deviceControl, dm:actionProgress (write):
  for the device manager of admin, not for agents

States (mydlink.0.<id>.*), <id> = MAC address of the device without colons; the name of the device object is the
name the user gave the device. Write with ack=false; the adapter sets ack=true when the device accepted the value.
- all devices: reachable (true = online), enabled (read only; false = the user disabled the device, it is not
  contacted)
- plugs: state (boolean, switches the plug); DSP-W245 has state_1 to state_4 instead, one per socket
- DSP-W215 only: currentPower (W), totalPower (kWh, counter of the device), temperature (\xB0C, inside the plug)
- motion detector: state (true = new motion since the last poll), lastDetected (time of the last motion, ms since
  1970), no_motion (seconds since the last motion); settings: sensitivity (0-100), backoff (seconds without a new
  detection after a detection), detectionEnabled (boolean)
- siren: first write sound (1-6), volume (1-100) and duration (seconds, 1-88888, 88888 = endless), then state = true
  to play it; state = false stops it. The values are kept for the next time.
- DSP-W215, DCH-S150 and DCH-S220: reboot (write true to restart the device; a DSP-W215 switches its socket off
  until it is running again)
- DCH-S150 and DCH-S220: nextReboot (read only, ms since 1970) exists only if the user set a regular restart in the
  device manager
The devices are polled, by default every 30 seconds: measured values, motion and switching with the button of the
device arrive with that delay.

How to talk to the user:
- Name devices by the name of their object, not by the ID.
- Play the siren, reboot a device or change settings of the motion detector only on the user's explicit request.
- Before switching a plug off, ask if it is not clear which plug is meant: anything can be plugged in.
- Devices are added, edited and deleted by the user in the device manager of admin. If the PIN is wrong, ask the
  user to enter it there. Never ask for the PIN in the chat.
- DSP-W118 is not supported: it can not be switched locally.`;
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  COMMANDS,
  HELP
});
//# sourceMappingURL=help.js.map
