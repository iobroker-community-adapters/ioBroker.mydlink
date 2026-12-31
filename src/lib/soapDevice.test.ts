import { expect } from 'chai';
import { SoapMotionDetector, SoapSwitch } from './soapDevice';
import { SoapSiren } from './SoapSierene';
import type { Mydlink } from './mydlink';

const ID = 'C412F5000000';
const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;
/**
 * Time of the detection the motion detector reports after every start.
 */
const BOOT_TIME = Date.parse('2023-01-06T17:52:27Z');

type DeviceClass = new (adapter: Mydlink, ip: string, pin: string) => SoapMotionDetector | SoapSwitch | SoapSiren;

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

    /**
     * Lets the time pass until the only timer is due and runs it.
     */
    async function runTimer(): Promise<void> {
        expect(timers).to.have.length(1);
        const [timer] = timers;
        timers = [];
        now += timer.delay;
        await timer.callback();
    }

    describe('regular restart', () => {
        it('does nothing without interval', async () => {
            await createDevice(SoapMotionDetector).planReboot();

            expect(timers).to.have.length(0);
            expect(objects).to.deep.equal([]);
        });

        it('never restarts a plug, because it would switch off', async () => {
            const plug = createDevice(SoapSwitch);
            plug.rebootInterval = 24;
            await plug.planReboot();

            expect(timers).to.have.length(0);
            expect(objects).to.deep.equal([]);
        });

        it('restarts the device after the interval and plans the next restart', async () => {
            const device = createDevice(SoapMotionDetector);
            device.rebootInterval = 24;
            await device.planReboot();
            expect(objects).to.deep.equal([`${ID}.nextReboot`]);
            expect(states[`${ID}.nextReboot`]).to.equal(now + 24 * HOUR);

            await runTimer();

            expect(calls).to.deep.equal(['reboot']);
            expect(states[`${ID}.nextReboot`]).to.equal(now + 24 * HOUR);
            expect(states[`${ID}.reachable`]).to.equal(false);
            expect(timers.map(t => t.delay)).to.deep.equal([24 * HOUR]);
        });

        it('keeps the planned time when the adapter restarts', async () => {
            states[`${ID}.nextReboot`] = now + 5 * HOUR;
            const device = createDevice(SoapMotionDetector);
            device.rebootInterval = 24;
            await device.planReboot();

            expect(timers.map(t => t.delay)).to.deep.equal([5 * HOUR]);
        });

        it('uses a shortened interval right away', async () => {
            states[`${ID}.nextReboot`] = now + 40 * HOUR;
            const device = createDevice(SoapMotionDetector);
            device.rebootInterval = 12;
            await device.planReboot();

            expect(timers.map(t => t.delay)).to.deep.equal([12 * HOUR]);
        });

        it('restarts soon if the time passed while the adapter was stopped', async () => {
            states[`${ID}.nextReboot`] = now - 3 * HOUR;
            const device = createDevice(SoapMotionDetector);
            device.rebootInterval = 24;
            await device.planReboot();

            expect(timers.map(t => t.delay)).to.deep.equal([MINUTE]);
        });

        it('supports intervals longer than the maximum of a timer', async () => {
            const device = createDevice(SoapMotionDetector);
            device.rebootInterval = 1000;
            await device.planReboot();
            await runTimer();
            expect(calls).to.deep.equal([]);
            await runTimer();
            expect(calls).to.deep.equal(['reboot']);
        });

        it('tries again later if the device is offline', async () => {
            let online = false;
            const device = createDevice(SoapMotionDetector, {
                isDeviceReady: () =>
                    online
                        ? Promise.resolve(true)
                        : Promise.reject(Object.assign(new Error('offline'), { code: 'EHOSTUNREACH' })),
            });
            device.rebootInterval = 24;
            await device.planReboot();
            await runTimer();
            expect(calls).to.deep.equal([]);
            expect(timers.map(t => t.delay)).to.deep.equal([10 * MINUTE]);

            online = true;
            await runTimer();
            expect(calls).to.deep.equal(['reboot']);
        });

        it('does not restart again and again if the answer gets lost', async () => {
            const device = createDevice(SoapMotionDetector, {
                reboot: () => {
                    calls.push('reboot');
                    return Promise.reject(Object.assign(new Error('timeout'), { code: 'ECONNABORTED' }));
                },
            });
            device.rebootInterval = 24;
            await device.planReboot();
            await runTimer();

            expect(calls).to.deep.equal(['reboot']);
            expect(timers.map(t => t.delay)).to.deep.equal([24 * HOUR]);
        });

        it('does not interrupt the siren', async () => {
            let playing = true;
            const siren = createDevice(SoapSiren, { getSoundPlay: () => Promise.resolve(playing) });
            siren.rebootInterval = 24;
            await siren.planReboot();
            await runTimer();
            expect(calls).to.deep.equal([]);

            playing = false;
            await runTimer();
            expect(calls).to.deep.equal(['reboot']);
        });

        it('counts a manual restart', async () => {
            const device = createDevice(SoapMotionDetector);
            device.rebootInterval = 24;
            await device.planReboot();
            now += 10 * HOUR;
            await device.handleStateChange(`mydlink.0.${ID}.reboot`, { val: true, ack: false });

            expect(calls).to.deep.equal(['reboot']);
            expect(states[`${ID}.nextReboot`]).to.equal(now + 24 * HOUR);
            expect(timers.map(t => t.delay)).to.deep.equal([24 * HOUR]);
        });

        it('stops the timer with the device', async () => {
            const device = createDevice(SoapMotionDetector);
            device.rebootInterval = 24;
            await device.planReboot();
            device.stop();

            expect(timers).to.have.length(0);
        });
    });

    it('does not log in while the device restarts', async () => {
        let logins = 0;
        const device = createDevice(SoapMotionDetector, {
            login: () => {
                logins += 1;
                return Promise.resolve(true);
            },
            lastDetection: () => Promise.resolve(BOOT_TIME),
        });
        await device.handleStateChange(`mydlink.0.${ID}.reboot`, { val: true, ack: false });
        now += 30000;
        await device.onInterval();
        expect(logins).to.equal(0);
        expect(states[`${ID}.reachable`]).to.equal(false);

        now += 31000;
        await device.onInterval();
        expect(logins).to.equal(1);
        expect(states[`${ID}.reachable`]).to.equal(true);
    });

    it('starts devices without polling again after a restart', async () => {
        const device = createDevice(SoapSiren);
        device.model = 'DCH-S220';
        device.pollInterval = 0;
        await device.handleStateChange(`mydlink.0.${ID}.reboot`, { val: true, ack: false });

        expect(timers.map(t => t.delay)).to.deep.equal([MINUTE]);
    });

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
