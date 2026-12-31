import { expect } from 'chai';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COMMANDS, HELP } from './help';

/**
 * Finds the commands of the switch in a message handler.
 *
 * @param file source file
 * @param start start of the handler
 */
function handledCommands(file: string, start: string): string[] {
    const source = readFileSync(file, 'utf8');
    const from = source.indexOf(start);
    expect(from).to.be.greaterThan(-1);
    const end = source.indexOf('\n    }\n', from);
    return [...source.slice(from, end).matchAll(/case '([^']+)'/g)].map(match => match[1]);
}

describe('help', () => {
    it('lists exactly the commands the adapter and dm-utils answer', () => {
        const handled = [
            ...handledCommands(join(__dirname, '..', 'main.ts'), 'private onMessage('),
            ...handledCommands(require.resolve('@iobroker/dm-utils/build/DeviceManagement.js'), 'handleMessage(msg)'),
        ];
        expect(handled).to.include('dm:loadDevices');
        expect(COMMANDS.map(c => c.command)).to.have.members(handled);
    });

    it('names every command', () => {
        for (const { command } of COMMANDS) {
            expect(HELP).to.include(command);
        }
    });

    it('keeps the lines short', () => {
        for (const line of HELP.split('\n')) {
            expect(line.length, line).to.be.at.most(120);
        }
    });
});
