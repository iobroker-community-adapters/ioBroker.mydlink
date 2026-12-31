"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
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
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var health_exports = {};
__export(health_exports, {
  getHealthFindings: () => getHealthFindings
});
module.exports = __toCommonJS(health_exports);
var I18n = __toESM(require("@iobroker/adapter-core/i18n"));
var import_DeviceInfo = require("./DeviceInfo");
function getHealthFindings(devices, namespace) {
  const findings = [];
  for (const device of devices) {
    if (!device.enabled) {
      continue;
    }
    const name = device.name || device.model || device.ip;
    const subject = device.id ? `${namespace}.${device.id}` : device.ip;
    if (device.pin === import_DeviceInfo.MISSING_PIN) {
      findings.push({
        check: "pinMissing",
        severity: "error",
        lens: "config",
        subject,
        title: I18n.getTranslatedObject("healthPinMissingTitle"),
        message: I18n.getTranslatedObject("healthPinMissing", name)
      });
    } else if (device.loginProblem === "pinRejected") {
      findings.push({
        check: "pinRejected",
        severity: "error",
        lens: "config",
        subject,
        title: I18n.getTranslatedObject("healthPinRejectedTitle"),
        message: I18n.getTranslatedObject("healthPinRejected", name)
      });
    } else if (device.loginProblem === "loginRefused") {
      findings.push({
        check: "loginRefused",
        severity: "warning",
        lens: "devices",
        subject,
        title: I18n.getTranslatedObject("healthLoginRefusedTitle"),
        message: I18n.getTranslatedObject("healthLoginRefused", name)
      });
    }
  }
  return findings;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  getHealthFindings
});
//# sourceMappingURL=health.js.map
