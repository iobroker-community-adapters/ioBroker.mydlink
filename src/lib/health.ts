import * as I18n from '@iobroker/adapter-core/i18n';
import type { Device } from './Device';
import { MISSING_PIN } from './DeviceInfo';

/**
 * Creates the findings for the message `getHealth`, which admin shows on its page "System health". Only reports what
 * admin can not see itself: it already reports unreachable devices because of their states.
 *
 * @param devices devices of the adapter
 * @param namespace namespace of the adapter instance
 * @returns one finding for each enabled device that has a problem with the login
 */
export function getHealthFindings(devices: Device[], namespace: string): ioBroker.HealthFinding[] {
    const findings: ioBroker.HealthFinding[] = [];
    for (const device of devices) {
        if (!device.enabled) {
            continue;
        }
        const name = device.name || device.model || device.ip;
        const subject = device.id ? `${namespace}.${device.id}` : device.ip;
        if (device.pin === MISSING_PIN) {
            findings.push({
                check: 'pinMissing',
                severity: 'error',
                lens: 'config',
                subject,
                title: I18n.getTranslatedObject('healthPinMissingTitle'),
                message: I18n.getTranslatedObject('healthPinMissing', name),
            });
        } else if (device.loginProblem === 'pinRejected') {
            findings.push({
                check: 'pinRejected',
                severity: 'error',
                lens: 'config',
                subject,
                title: I18n.getTranslatedObject('healthPinRejectedTitle'),
                message: I18n.getTranslatedObject('healthPinRejected', name),
            });
        } else if (device.loginProblem === 'loginRefused') {
            findings.push({
                check: 'loginRefused',
                severity: 'warning',
                lens: 'devices',
                subject,
                title: I18n.getTranslatedObject('healthLoginRefusedTitle'),
                message: I18n.getTranslatedObject('healthLoginRefused', name),
            });
        }
    }
    return findings;
}
