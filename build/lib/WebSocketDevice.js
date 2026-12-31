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
var WebSocketDevice_exports = {};
__export(WebSocketDevice_exports, {
  GUESSED_MODEL: () => GUESSED_MODEL,
  WebSocketDevice: () => WebSocketDevice
});
module.exports = __toCommonJS(WebSocketDevice_exports);
var import_Device = require("./Device");
var import_suffixes = require("./suffixes");
var import_axios = __toESM(require("axios"));
var import_dlink_websocketclient = __toESM(require("dlink_websocketclient"));
var import_node_util = require("node:util");
const MAX_INVALID_TOKENS = 3;
const GUESSED_MODEL = "DSP-W118";
class WebSocketDevice extends import_Device.Device {
  client;
  numSockets = 1;
  /**
   * Requests rejected because of an invalid device token in a row.
   */
  invalidTokens = 0;
  /**
   * Creates an instance of WebSocketDevice.
   *
   * @param adapter reference to adapter
   * @param ip ip of device
   * @param pin pin of device
   */
  constructor(adapter, ip, pin) {
    super(adapter, ip, pin);
    this.isWebsocket = true;
    this.client = new import_dlink_websocketclient.default({
      ip: this.ip,
      pin: this.pin,
      keepAlive: 5,
      useTelnetForToken: this.pin.toUpperCase() === "TELNET",
      //library logs every message; console would write to stdout of the adapter process.
      log: (...args) => this.adapter.log.silly(`${this.ip}: ${(0, import_node_util.format)(...args)}`)
    });
  }
  /**
   * Creates objects for the device.
   */
  async createObjects() {
    await super.createObjects();
    if (this.numSockets > 1) {
      for (let index = 1; index <= this.numSockets; index += 1) {
        const id = `${this.id + import_suffixes.Suffixes.state}_${index}`;
        await this.adapter.setObjectNotExistsAsync(id, {
          type: "state",
          common: {
            name: `Socket ${index}`,
            type: "boolean",
            role: "switch",
            read: true,
            write: true
          },
          native: { index }
        });
        await this.adapter.subscribeStatesAsync(id);
      }
    } else {
      await this.adapter.setObjectNotExistsAsync(this.id + import_suffixes.Suffixes.state, {
        type: "state",
        common: {
          name: "state of plug",
          type: "boolean",
          role: "switch",
          read: true,
          write: true
        },
        native: {}
      });
      await this.adapter.subscribeStatesAsync(this.id + import_suffixes.Suffixes.state);
    }
  }
  /**
   * Stop communication and clean up.
   */
  stop() {
    super.stop();
    if (this.client && typeof this.client.removeAllListeners === "function") {
      this.client.removeAllListeners("switch");
      this.client.removeAllListeners("error");
      this.client.removeAllListeners("close");
      this.client.removeAllListeners("message");
    }
  }
  /**
   * Do polling here.
   *
   * @returns void
   */
  async onInterval() {
    await super.onInterval();
    if (this.ready) {
      try {
        if (this.numSockets > 1) {
          const states = await this.client.state(-1);
          for (let index = 1; index <= this.numSockets; index += 1) {
            const id = `${this.id + import_suffixes.Suffixes.state}_${index}`;
            const val = states[index - 1];
            await this.adapter.setStateChangedAsync(id, val, true);
          }
        } else {
          const val = await this.client.state(0);
          await this.adapter.setStateChangedAsync(this.id + import_suffixes.Suffixes.state, val, true);
        }
        this.onTokenAccepted();
      } catch (e) {
        await this.handleNetworkError(e);
      }
    }
  }
  /**
   * Device answered an authenticated request, so the PIN is right.
   */
  onTokenAccepted() {
    this.invalidTokens = 0;
    this.loginProblem = "";
  }
  /**
   * Counts invalid device tokens. The device locks itself after 10 invalid tokens within 10 minutes, so stop before
   * that happens, if the PIN is probably wrong. A token that got invalid, because the device rebooted, is only
   * rejected once (client uses the new salt sent with the rejection).
   */
  onInvalidToken() {
    this.invalidTokens += 1;
    if (this.invalidTokens >= MAX_INVALID_TOKENS) {
      this.invalidTokens = 0;
      this.loginProblem = "pinRejected";
      this.blockLogin(
        `${this.name} rejected the device token ${MAX_INVALID_TOKENS} times in a row, probably the PIN is wrong. Will try again in 10 minutes, so the device does not lock itself.`
      );
    }
  }
  /**
   * Handle network error during communication.
   *
   * @param e error object
   * @returns code as number or string
   */
  async handleNetworkError(e) {
    const code = await super.handleNetworkError(e);
    if (code === 403) {
      this.onInvalidToken();
    }
    return code;
  }
  /**
   * Error and close handler for event based client. Client emits 'error' with the error and 'close' with code and
   * reason of the socket.
   *
   * @param err error object, if called because of an error
   * @param closeCode close code of the socket, if called because socket was closed
   * @param reason close reason of the socket
   */
  async onError(err, closeCode, reason) {
    if (this.id) {
      await this.adapter.setStateChangedAsync(this.id + import_suffixes.Suffixes.unreachable, true, true);
      await this.adapter.setStateChangedAsync(this.id + import_suffixes.Suffixes.reachable, false, true);
    }
    if (err) {
      this.adapter.log.debug(`${this.name}: Socket error: ${err.code ?? ""} - ${err.stack}`);
    } else {
      this.adapter.log.debug(`${this.name}: Socket closed: ${closeCode} ${reason?.toString() ?? ""}`);
    }
    this.stop();
    this.ready = false;
    this.schedule(() => this.start(), 1e4);
  }
  /**
   * starting communication with device from config.
   *
   * @returns void
   */
  async start() {
    await super.start();
    this.client.on("switched", async (val, socket) => {
      this.adapter.log.debug(`Event from device ${socket} now ${val}`);
      if (this.numSockets > 1) {
        await this.adapter.setState(`${this.id + import_suffixes.Suffixes.state}_${socket + 1}`, val, true);
      } else {
        await this.adapter.setState(this.id + import_suffixes.Suffixes.state, val, true);
      }
    });
    this.client.on("error", (error) => this.onError(error));
    this.client.on("close", (code, reason) => this.onError(void 0, code, reason));
    this.client.on("message", (message) => this.adapter.log.debug(`${this.name} got message: ${message}`));
    if (this.id) {
      await this.adapter.setStateChangedAsync(this.id + import_suffixes.Suffixes.unreachable, !this.ready, true);
      await this.adapter.setStateChangedAsync(this.id + import_suffixes.Suffixes.reachable, this.ready, true);
    }
    this.adapter.log.debug("Setup device event listener.");
  }
  /**
   * process a state change. Device will just try to switch plug. Children will have to overwrite this behaviour.
   *
   * @param id of state that changed
   * @param state new state
   */
  async handleStateChange(id, state) {
    if (typeof state.val === "boolean") {
      if (!this.loggedIn) {
        await this.login();
      }
      let socket = 0;
      if (this.numSockets > 1) {
        socket = Number(id.substring(id.lastIndexOf("_") + 1)) - 1;
      }
      try {
        const newVal = await this.client.switch(state.val, socket);
        this.onTokenAccepted();
        this.adapter.log.debug(`Switched Socket ${socket} of ${this.name} ${state.val ? "on" : "off"}.`);
        await this.adapter.setState(id, newVal, true);
      } catch (e) {
        const code = (0, import_Device.processNetworkError)(e);
        if (code === 403) {
          this.loggedIn = false;
          this.onInvalidToken();
        }
        this.adapter.log.error(`Error while switching device ${this.name}: ${code} - ${e.stack}`);
      }
    } else {
      this.adapter.log.warn("Wrong state type. Only boolean accepted for switch.");
    }
  }
  /**
   * Get model info of unknown devices for Sentry logging.
   */
  async getModelInfoForSentry() {
    const url = `http://${this.ip}/login?username=Admin&password=${this.pin}`;
    const result = await import_axios.default.get(url);
    return result.data;
  }
  /**
   * Identify device, i.e. check mac and get model.
   */
  async identify() {
    const id = this.client.getDeviceId();
    const mac = id.match(/.{2}/g).join(":").toUpperCase();
    if (this.mac && this.mac !== mac) {
      const expectedMac = this.mac;
      this.mac = mac;
      this.id = id;
      throw new import_Device.WrongMacError(
        `${this.name} reported mac ${mac}, expected ${expectedMac}, probably ip ${this.ip} wrong and talking to wrong device?`
      );
    }
    this.mac = mac;
    this.id = id;
    const url = `http://${this.ip}/login?username=Admin&password=${this.pin}`;
    let recievedModel = "";
    try {
      const result = await import_axios.default.get(url);
      if (result.status === 200) {
        const startPos = result.data.indexOf("SSID: ") + 6;
        const model = result.data.substring(startPos, startPos + 8);
        if (!model) {
          this.adapter.log.warn(
            `${this.name} identify responded with unknown result, please report: ${result.data}`
          );
        }
        this.adapter.log.debug(`Got model ${model} during identification of ${this.name}`);
        recievedModel = model;
      } else {
        this.adapter.log.warn(`${this.name} could not be identified: ${result.data}`);
      }
    } catch (e) {
      const code = await this.handleNetworkError(e);
      console.log(`Got code: ${code}`);
      if (code === "ECONNREFUSED") {
        recievedModel = this.model || this.adapter.autoDetector?.detectedDevices[this.ip]?.type || GUESSED_MODEL;
        this.adapter.log.debug(`${this.name} has no web server, assuming model ${recievedModel}.`);
      }
    }
    if (recievedModel && recievedModel !== this.model) {
      const oldModel = this.model;
      this.model = recievedModel;
      this.adapter.log.info(`Model updated from ${oldModel || "unknown"} to ${recievedModel}`);
      throw new import_Device.WrongModelError(`${this.name} model changed from ${oldModel} to ${recievedModel}`);
    }
    const superResult = await super.identify();
    if (this.numSockets > 1) {
      const states = await this.client.state(-1);
      for (let index = 1; index <= this.numSockets; index += 1) {
        await this.adapter.setStateChangedAsync(
          `${this.id + import_suffixes.Suffixes.state}_${index}`,
          states[index - 1],
          true
        );
      }
    } else {
      const state = await this.client.state();
      await this.adapter.setStateChangedAsync(this.id + import_suffixes.Suffixes.state, state, true);
    }
    this.onTokenAccepted();
    return superResult;
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  GUESSED_MODEL,
  WebSocketDevice
});
//# sourceMappingURL=WebSocketDevice.js.map
