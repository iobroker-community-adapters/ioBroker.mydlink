import { Device, processNetworkError, WrongMacError, WrongModelError } from './Device';
import { Suffixes } from './suffixes';
import type { Mydlink } from './mydlink';
import { default as axios } from 'axios';
import WebSocketClient from 'dlink_websocketclient';
import { format } from 'node:util';

/**
 * Invalid device tokens in a row before login is paused. Device locks itself after 10 within 10 minutes.
 */
const MAX_INVALID_TOKENS = 3;

/**
 * Model that is assumed, if a device does not tell its model.
 */
export const GUESSED_MODEL = 'DSP-W118';

/**
 * Class for WebSocket based devices, i.e. newer ones.
 */
export class WebSocketDevice extends Device {
    client: WebSocketClient;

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
    constructor(adapter: Mydlink, ip: string, pin: string) {
        super(adapter, ip, pin);
        this.isWebsocket = true;

        this.client = new WebSocketClient({
            ip: this.ip,
            pin: this.pin,
            keepAlive: 5,
            useTelnetForToken: this.pin.toUpperCase() === 'TELNET',
            //library logs every message; console would write to stdout of the adapter process.
            log: (...args: any[]) => this.adapter.log.silly(`${this.ip}: ${format(...args)}`),
        });
    }

    /**
     * Creates objects for the device.
     */
    async createObjects(): Promise<void> {
        await super.createObjects();
        if (this.numSockets > 1) {
            //create state for each socket.
            for (let index = 1; index <= this.numSockets; index += 1) {
                const id = `${this.id + Suffixes.state}_${index}`;
                await this.adapter.setObjectNotExistsAsync(id, {
                    type: 'state',
                    common: {
                        name: `Socket ${index}`,
                        type: 'boolean',
                        role: 'switch',
                        read: true,
                        write: true,
                    },
                    native: { index: index },
                });
                await this.adapter.subscribeStatesAsync(id);
            }
        } else {
            //create state object, for plug this is writable for sensor not.
            await this.adapter.setObjectNotExistsAsync(this.id + Suffixes.state, {
                type: 'state',
                common: {
                    name: 'state of plug',
                    type: 'boolean',
                    role: 'switch',
                    read: true,
                    write: true,
                },
                native: {},
            });
            await this.adapter.subscribeStatesAsync(this.id + Suffixes.state);
        }
    }

    /**
     * Stop communication and clean up.
     */
    stop(): void {
        super.stop();
        if (this.client && typeof this.client.removeAllListeners === 'function') {
            this.client.removeAllListeners('switch');
            this.client.removeAllListeners('error');
            this.client.removeAllListeners('close');
            this.client.removeAllListeners('message');
        }
    }

    /**
     * Do polling here.
     *
     * @returns void
     */
    async onInterval(): Promise<void> {
        await super.onInterval();
        // if not ready -> communication did fail, will be retried on next poll.
        if (this.ready) {
            try {
                if (this.numSockets > 1) {
                    const states = (await this.client.state(-1)) as Array<boolean>; //get all socket states.
                    for (let index = 1; index <= this.numSockets; index += 1) {
                        const id = `${this.id + Suffixes.state}_${index}`;
                        const val = states[index - 1];
                        await this.adapter.setStateChangedAsync(id, val, true);
                    }
                } else {
                    const val = (await this.client.state(0)) as boolean;
                    await this.adapter.setStateChangedAsync(this.id + Suffixes.state, val, true);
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
    private onTokenAccepted(): void {
        this.invalidTokens = 0;
        this.loginProblem = '';
    }

    /**
     * Counts invalid device tokens. The device locks itself after 10 invalid tokens within 10 minutes, so stop before
     * that happens, if the PIN is probably wrong. A token that got invalid, because the device rebooted, is only
     * rejected once (client uses the new salt sent with the rejection).
     */
    private onInvalidToken(): void {
        this.invalidTokens += 1;
        if (this.invalidTokens >= MAX_INVALID_TOKENS) {
            this.invalidTokens = 0;
            this.loginProblem = 'pinRejected';
            this.blockLogin(
                `${this.name} rejected the device token ${MAX_INVALID_TOKENS} times in a row, probably the PIN is wrong. Will try again in 10 minutes, so the device does not lock itself.`,
            );
        }
    }

    /**
     * Handle network error during communication.
     *
     * @param e error object
     * @returns code as number or string
     */
    async handleNetworkError(e: any): Promise<number | string> {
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
    async onError(err?: Error & { code?: string }, closeCode?: number, reason?: Buffer | string): Promise<void> {
        if (this.id) {
            await this.adapter.setStateChangedAsync(this.id + Suffixes.unreachable, true, true);
            await this.adapter.setStateChangedAsync(this.id + Suffixes.reachable, false, true);
        }
        if (err) {
            this.adapter.log.debug(`${this.name}: Socket error: ${err.code ?? ''} - ${err.stack}`);
        } else {
            this.adapter.log.debug(`${this.name}: Socket closed: ${closeCode} ${reason?.toString() ?? ''}`);
        }
        this.stop();
        this.ready = false;
        //reconnect, uses same timer as polling.
        this.schedule(() => this.start(), 10000);
    }

    /**
     * starting communication with device from config.
     *
     * @returns void
     */
    async start(): Promise<void> {
        await super.start();

        //event listener:
        this.client.on('switched', async (val: boolean, socket: number) => {
            this.adapter.log.debug(`Event from device ${socket} now ${val}`);
            if (this.numSockets > 1) {
                await this.adapter.setState(`${this.id + Suffixes.state}_${socket + 1}`, val, true);
            } else {
                await this.adapter.setState(this.id + Suffixes.state, val, true);
            }
        });
        //error handling:
        this.client.on('error', (error: Error) => this.onError(error));
        this.client.on('close', (code: number, reason: Buffer) => this.onError(undefined, code, reason));
        this.client.on('message', (message: string) => this.adapter.log.debug(`${this.name} got message: ${message}`));
        //ready is set by super.start() only if login worked, i.e. the socket is connected.
        if (this.id) {
            await this.adapter.setStateChangedAsync(this.id + Suffixes.unreachable, !this.ready, true);
            await this.adapter.setStateChangedAsync(this.id + Suffixes.reachable, this.ready, true);
        }
        this.adapter.log.debug('Setup device event listener.');
    }

    /**
     * process a state change. Device will just try to switch plug. Children will have to overwrite this behaviour.
     *
     * @param id of state that changed
     * @param state new state
     */
    async handleStateChange(id: string, state: ioBroker.State): Promise<void> {
        if (typeof state.val === 'boolean') {
            if (!this.loggedIn) {
                await this.login();
            }

            let socket = 0;
            if (this.numSockets > 1) {
                socket = Number(id.substring(id.lastIndexOf('_') + 1)) - 1; //convert to 0 based index here.
            }
            try {
                const newVal = await this.client.switch(state.val, socket);
                this.onTokenAccepted();
                this.adapter.log.debug(`Switched Socket ${socket} of ${this.name} ${state.val ? 'on' : 'off'}.`);
                await this.adapter.setState(id, newVal, true);
            } catch (e: any) {
                const code = processNetworkError(e);
                if (code === 403) {
                    this.loggedIn = false; //login next polling.
                    this.onInvalidToken();
                }
                this.adapter.log.error(`Error while switching device ${this.name}: ${code} - ${e.stack}`);
            }
        } else {
            this.adapter.log.warn('Wrong state type. Only boolean accepted for switch.');
        }
    }

    /**
     * Get model info of unknown devices for Sentry logging.
     */
    async getModelInfoForSentry(): Promise<any> {
        const url = `http://${this.ip}/login?username=Admin&password=${this.pin}`;
        const result = await axios.get(url);
        return result.data;
    }

    /**
     * Identify device, i.e. check mac and get model.
     */
    async identify(): Promise<boolean> {
        const id = this.client.getDeviceId();
        const mac = id.match(/.{2}/g)!.join(':').toUpperCase(); //add back the :.

        if (this.mac && this.mac !== mac) {
            const expectedMac = this.mac;
            //store reported mac, so a device object for the device that actually answered can be created.
            this.mac = mac;
            this.id = id;
            throw new WrongMacError(
                `${this.name} reported mac ${mac}, expected ${expectedMac}, probably ip ${this.ip} wrong and talking to wrong device?`,
            );
        }
        this.mac = mac;
        this.id = id;

        //get model from webserver / wifi-ssid:
        const url = `http://${this.ip}/login?username=Admin&password=${this.pin}`;
        let recievedModel = '';
        try {
            const result = await axios.get(url);
            if (result.status === 200) {
                const startPos = result.data.indexOf('SSID: ') + 6;
                const model = result.data.substring(startPos, startPos + 8);
                if (!model) {
                    this.adapter.log.warn(
                        `${this.name} identify responded with unknown result, please report: ${result.data}`,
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
            if (code === 'ECONNREFUSED') {
                //DSP-W118 has no web server, but DSP-W115 and DSP-W245 do not always run it, either. So only guess, if
                //the model is not known from the configuration or the auto detection.
                recievedModel =
                    this.model || this.adapter.autoDetector?.detectedDevices[this.ip]?.type || GUESSED_MODEL;
                this.adapter.log.debug(`${this.name} has no web server, assuming model ${recievedModel}.`);
            }
        }

        if (recievedModel && recievedModel !== this.model) {
            const oldModel = this.model;
            this.model = recievedModel;
            this.adapter.log.info(`Model updated from ${oldModel || 'unknown'} to ${recievedModel}`);
            throw new WrongModelError(`${this.name} model changed from ${oldModel} to ${recievedModel}`);
        }

        //make sure objects are created.
        const superResult = await super.identify();

        //get current state:
        if (this.numSockets > 1) {
            const states = (await this.client.state(-1)) as Array<boolean>; //get all states.
            for (let index = 1; index <= this.numSockets; index += 1) {
                await this.adapter.setStateChangedAsync(
                    `${this.id + Suffixes.state}_${index}`,
                    states[index - 1],
                    true,
                );
            }
        } else {
            const state = (await this.client.state()) as boolean;
            await this.adapter.setStateChangedAsync(this.id + Suffixes.state, state, true);
        }
        this.onTokenAccepted();

        return superResult;
    }
}
