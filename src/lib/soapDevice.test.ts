import { expect } from 'chai';
import { SoapMotionDetector } from './soapDevice';
import type { Mydlink } from './mydlink';

const ID = 'C412F5000000';
const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;
/**
 * Time of the detection the motion detector reports after every start.
 */
const BOOT_TIME = Date.parse('2023-01-06T17:52:27Z');

type DeviceClass = new (adapter: Mydlink, ip: string, pin: string) => SoapMotionDetector;

describe('SoapDevice', () => {
    const realNow = Date.now;
    let now: number;
    let states: Record<string, any>;
    let objects: string[];
    let timers: { callback: () => Promise<void>; delay: number }[];
    let calls: string[];

    beforeEach(() => {
        now = Date.parse('2026-12-31T12:00:00Z');
        Date.now = () => now;
        states = {};
        objects = [];
        timers = [];
        calls = [];
    });

    afterEach(() => {
        Date.now = realNow;
    });

    /**
     * Creates a device with a fake client. Timers are only recorded.
     *
     * @param DeviceType class of the device
     * @param client fake client methods
     */
    function createDevice(DeviceType: DeviceClass, client: Record<string, any> = {}): any {
        const setState = (id: string, val: any): Promise<void> => {
            states[id] = val;
            return Promise.resolve();
        };
        const adapter = {
            unloading: false,
            namespace: 'mydlink.0',
            log: { silly: () => {}, debug: () => {}, info: () => {}, warn: () => {}, error: () => {} },
            setObjectNotExistsAsync: (id: string) => {
                objects.push(id);
                return Promise.resolve();
            },
            subscribeStatesAsync: () => Promise.resolve(),
            getStateAsync: (id: string) => Promise.resolve(id in states ? { val: states[id] } : null),
            setState,
            setStateChangedAsync: setState,
            setTimeout: (callback: () => Promise<void>, delay: number) => {
                const timer = { callback, delay };
                timers.push(timer);
                return timer;
            },
            clearTimeout: (timer: any) => {
                timers = timers.filter(t => t !== timer);
            },
        } as unknown as Mydlink;
        const device: any = new DeviceType(adapter, '192.168.0.190', '123456');
        device.client = {
            login: () => Promise.resolve(true),
            disconnect: () => {},
            isDeviceReady: () => Promise.resolve(true),
            reboot: () => {
                calls.push('reboot');
                return Promise.resolve('OK');
            },
            ...client,
        };
        device.id = ID;
        device.name = 'Device';
        device.loggedIn = true;
        device.ready = true;
        device.identified = true;
        return device;
    }

    describe('motion detection', () => {
        let reported: number;
        let device: any;

        beforeEach(() => {
            reported = now - HOUR;
            states[`${ID}.lastDetected`] = reported;
            device = createDevice(SoapMotionDetector, { lastDetection: () => Promise.resolve(reported) });
            device.pollInterval = 0;
        });

        it('reports a new detection once', async () => {
            await device.onInterval();
            expect(states[`${ID}.state`]).to.equal(false);

            reported = now - 5000;
            await device.onInterval();
            expect(states[`${ID}.state`]).to.equal(true);
            expect(states[`${ID}.lastDetected`]).to.equal(reported);
            expect(states[`${ID}.no_motion`]).to.equal(5);

            await device.onInterval();
            expect(states[`${ID}.state`]).to.equal(false);
        });

        it('does not report the detection after a restart of the device', async () => {
            await device.onInterval();
            const last = reported;

            reported = BOOT_TIME;
            await device.onInterval();
            await device.onInterval();
            expect(states[`${ID}.state`]).to.equal(false);
            expect(states[`${ID}.lastDetected`]).to.equal(last);
            expect(states[`${ID}.no_motion`]).to.equal(3600);
        });

        it('reports motion after a restart, even if the clock of the device is wrong', async () => {
            await device.onInterval();
            reported = BOOT_TIME;
            await device.onInterval();

            reported = BOOT_TIME + 10 * MINUTE;
            await device.onInterval();
            expect(states[`${ID}.state`]).to.equal(true);
            expect(states[`${ID}.lastDetected`]).to.equal(reported);
        });

        it('ignores invalid times', async () => {
            await device.onInterval();
            const last = reported;
            reported = NaN;
            await device.onInterval();
            expect(states[`${ID}.state`]).to.equal(false);
            expect(states[`${ID}.lastDetected`]).to.equal(last);

            reported = now;
            await device.onInterval();
            expect(states[`${ID}.state`]).to.equal(true);
        });
    });
});
