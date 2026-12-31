import { expect } from 'chai';
import { AutoDetector } from './autoDetect';
import type { Mydlink } from './mydlink';

/**
 * Creates an auto detector without mDNS socket and an adapter mock, that records debug messages.
 */
function createDetector(): { detector: AutoDetector; debug: string[] } {
    const debug: string[] = [];
    const adapter = {
        devices: [],
        log: {
            silly: () => {},
            debug: (message: string) => debug.push(message),
            info: () => {},
            warn: () => {},
            error: () => {},
        },
    } as unknown as Mydlink;
    const detector = Object.create(AutoDetector.prototype) as AutoDetector;
    detector.adapter = adapter;
    detector.detectedDevices = {};
    detector.ipChecksInProgress = new Set();
    return { detector, debug };
}

describe('AutoDetector', () => {
    it('takes MAC and model of websocket devices from the TXT record without login', async () => {
        const { detector, debug } = createDetector();
        await detector.onDetection({
            ip: '192.0.2.189',
            name: '_dcp._tcp.local',
            ptrData: 'DSP-W115-6C09._dcp._tcp.local',
            txt: ['mac=180F76CC6C09', 'model=DSP-W115', 'hw_ver=A1', 'fw_ver=1.02', 'version=2.0'],
        });
        expect(detector.detectedDevices['192.0.2.189']).to.include({
            mac: '18:0F:76:CC:6C:09',
            type: 'DSP-W115',
            mydlink: true,
            useWebSocket: true,
        });
        expect(debug.some(message => message.startsWith('Maybe detected websocket device'))).to.equal(false);
    });

    it('corrects a guessed model of a configured websocket device in the configuration', async () => {
        const { detector } = createDetector();
        const updates: string[][] = [];
        const device = { mac: '74:DA:DA:5F:A8:E7', ip: '192.0.2.187', model: 'DSP-W118', isWebsocket: true };
        detector.adapter.devices = [device as any];
        detector.adapter.updateDeviceModel = (...args) => {
            updates.push(args);
            return Promise.resolve();
        };
        const entry = {
            ip: '192.0.2.187',
            name: '_dcp._tcp.local',
            ptrData: 'DSP-W245-A8E7._dcp._tcp.local',
            txt: ['mac=74DADA5FA8E7', 'model=DSP-W245'],
        };
        await detector.onDetection(entry);
        await detector.onDetection(entry);
        expect(updates).to.deep.equal([['74:DA:DA:5F:A8:E7', 'DSP-W245']]);
    });

    it('detects HNAP devices that announce mydlink=true', async () => {
        const { detector } = createDetector();
        await detector.onDetection({
            ip: '192.0.2.191',
            name: '_dhnap._tcp.local',
            ptrData: 'D-Link HNAP Service._dhnap._tcp.local',
            txt: ['mac=80:26:89:F0:53:E8', 'model_number=DSP-W215', 'mydlink=true'],
        });
        expect(detector.detectedDevices['192.0.2.191']).to.include({
            mac: '80:26:89:F0:53:E8',
            type: 'DSP-W215',
            mydlink: true,
        });
        expect(detector.detectedDevices['192.0.2.191'].useWebSocket).to.equal(undefined);
    });
});
