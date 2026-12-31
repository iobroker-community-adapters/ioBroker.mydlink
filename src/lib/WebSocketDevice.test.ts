import { expect } from 'chai';
import { WebSocketDevice } from './WebSocketDevice';
import type { Mydlink } from './mydlink';

/**
 * Creates an adapter mock, that records warnings.
 */
function createAdapter(): { adapter: Mydlink; warnings: string[] } {
    const warnings: string[] = [];
    const adapter = {
        unloading: false,
        log: {
            silly: () => {},
            debug: () => {},
            info: () => {},
            warn: (message: string) => warnings.push(message),
            error: () => {},
        },
        setStateChangedAsync: async () => {},
        setStateAsync: async () => {},
        setState: async () => {},
        setTimeout: () => undefined,
        clearTimeout: () => {},
    } as unknown as Mydlink;
    return { adapter, warnings };
}

/**
 * Creates a websocket device with a fake client.
 *
 * @param client fake client methods
 */
function createDevice(client: Record<string, any>): { device: WebSocketDevice; warnings: string[] } {
    const { adapter, warnings } = createAdapter();
    const device = new WebSocketDevice(adapter, '192.168.0.189', '123456');
    device.client = { disconnect: () => {}, removeAllListeners: () => {}, ...client } as any;
    device.name = 'W115';
    device.id = '180F76CC6C09';
    device.model = 'DSP-W115';
    return { device, warnings };
}

/**
 * Error like the client reports it.
 *
 * @param code code of the error
 */
function apiError(code: number): Error {
    return Object.assign(new Error(`API Error ${code}`), { code });
}

describe('WebSocketDevice => login lock', () => {
    it('pauses login if device refuses sign in with code 34', async () => {
        let logins = 0;
        const { device, warnings } = createDevice({
            login: () => {
                logins += 1;
                return Promise.reject(apiError(34));
            },
        });

        expect(await device.login()).to.equal(false);
        expect(warnings).to.have.length(1);
        expect(device.loginBlockedUntil).to.be.greaterThan(Date.now());

        expect(await device.login()).to.equal(false);
        expect(logins).to.equal(1);
    });

    it('pauses login after 3 invalid device tokens in a row', async () => {
        let logins = 0;
        const { device, warnings } = createDevice({
            login: () => {
                logins += 1;
                return Promise.resolve(true);
            },
            isDeviceReady: () => true,
            state: () => Promise.reject(apiError(403)),
        });
        device.identified = true;

        for (let i = 0; i < 3; i += 1) {
            device.ready = true;
            await device.onInterval();
        }
        expect(warnings).to.have.length(1);
        expect(device.loginBlockedUntil).to.be.greaterThan(Date.now());

        const loginsBefore = logins;
        await device.onInterval();
        expect(logins).to.equal(loginsBefore);
    });

    it('resets invalid device token count after successful request', async () => {
        let fail = true;
        const { device, warnings } = createDevice({
            login: () => Promise.resolve(true),
            isDeviceReady: () => true,
            state: () => (fail ? Promise.reject(apiError(403)) : Promise.resolve(true)),
        });
        device.identified = true;

        for (const result of [true, true, false, true, true]) {
            fail = result;
            device.ready = true;
            await device.onInterval();
        }
        expect(device.invalidTokens).to.equal(2);
        expect(warnings).to.have.length(0);
        expect(device.loginBlockedUntil).to.equal(0);
    });
});

describe('WebSocketDevice => problems for the system health', () => {
    /**
     * Creates a device that is identified without network.
     *
     * @param client fake client methods
     */
    function createIdentifiedDevice(client: Record<string, any>): WebSocketDevice {
        const { device } = createDevice({ on: () => {}, isDeviceReady: () => true, ...client });
        device.pollInterval = 0;
        return device;
    }

    it('reports a rejected PIN, if the first request after login is refused', async () => {
        const device = createIdentifiedDevice({ login: () => Promise.resolve(true) });
        device.identify = () => Promise.reject(apiError(403));
        await device.start();
        expect(device.loginProblem).to.equal('pinRejected');

        //login alone proves nothing, these devices accept every login.
        await device.login();
        expect(device.loginProblem).to.equal('pinRejected');
    });

    it('reports no rejected PIN for other errors', async () => {
        const device = createIdentifiedDevice({ login: () => Promise.resolve(true) });
        device.identify = () => Promise.reject(apiError(500));
        await device.start();
        expect(device.loginProblem).to.equal('');
    });

    it('clears the rejected PIN after a successful request', async () => {
        const device = createIdentifiedDevice({
            login: () => Promise.resolve(true),
            state: () => Promise.resolve(true),
        });
        device.identified = true;
        device.loginProblem = 'pinRejected';
        await device.onInterval();
        expect(device.loginProblem).to.equal('');
    });

    it('reports a locked device until it accepts logins again', async () => {
        let locked = true;
        const device = createIdentifiedDevice({
            login: () => (locked ? Promise.reject(apiError(34)) : Promise.resolve(true)),
        });
        await device.login();
        expect(device.loginProblem).to.equal('loginRefused');
        locked = false;
        device.loginBlockedUntil = 0;
        await device.login();
        expect(device.loginProblem).to.equal('');
    });
});
