import { expect } from 'chai';
import { join } from 'node:path';
import * as I18n from '@iobroker/adapter-core/i18n';
import { getHealthFindings } from './health';
import { SoapDevice } from './soapDevice';
import type { Device } from './Device';
import type { Mydlink } from './mydlink';

/**
 * Creates a HNAP device with an adapter mock.
 *
 * @param props properties of the device
 * @param pin PIN of the device
 */
function createDevice(props: Partial<Device> = {}, pin = '123456'): SoapDevice {
    const adapter = {
        log: { silly: () => {}, debug: () => {}, info: () => {}, warn: () => {}, error: () => {} },
        setTimeout: () => undefined,
        clearTimeout: () => {},
    } as unknown as Mydlink;
    const device = new SoapDevice(adapter, '192.0.2.191', pin);
    return Object.assign(device, { id: '802689F053E8', name: 'Plug', model: 'DSP-W215', ...props });
}

describe('getHealthFindings', () => {
    before(async () => {
        await I18n.init(join(__dirname, '..', '..', 'admin'), 'en');
    });

    it('reports nothing for working devices', () => {
        expect(getHealthFindings([createDevice()], 'mydlink.0')).to.deep.equal([]);
    });

    it('reports a PIN rejected by a HNAP device until the login works', async () => {
        const device = createDevice();
        device.client.login = () => Promise.resolve(false);
        await device.login();

        const findings = getHealthFindings([device], 'mydlink.0');
        expect(findings).to.have.length(1);
        expect(findings[0]).to.include({
            check: 'pinRejected',
            severity: 'error',
            subject: 'mydlink.0.802689F053E8',
        });
        expect((findings[0].message as ioBroker.Translated).en).to.match(/^Plug does not accept the PIN/);
        expect((findings[0].message as ioBroker.Translated).de).to.match(/^Plug akzeptiert die PIN nicht/);
        expect(JSON.stringify(findings)).to.not.include('123456');

        device.client.login = () => Promise.resolve(true);
        await device.login();
        expect(getHealthFindings([device], 'mydlink.0')).to.deep.equal([]);
    });

    it('does not report unreachable devices, admin sees them itself', async () => {
        const device = createDevice();
        device.client.login = () => Promise.reject(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }));
        await device.login();
        expect(getHealthFindings([device], 'mydlink.0')).to.deep.equal([]);
    });

    it('reports a missing PIN and a locked device', () => {
        const findings = getHealthFindings(
            [createDevice({ id: '' }, ''), createDevice({ loginProblem: 'loginRefused' })],
            'mydlink.0',
        );
        expect(findings.map(f => [f.check, f.severity, f.subject])).to.deep.equal([
            ['pinMissing', 'error', '192.0.2.191'],
            ['loginRefused', 'warning', 'mydlink.0.802689F053E8'],
        ]);
    });

    it('does not report disabled devices', () => {
        const device = createDevice({ enabled: false, loginProblem: 'pinRejected' });
        expect(getHealthFindings([device], 'mydlink.0')).to.deep.equal([]);
    });
});
