import config from '@iobroker/ox-config';

export default {
    ...config,
    ignorePatterns: ['.dev-server/', 'admin/', 'build/', '/lib/', 'test/', '*.config.mts', '**/adapter-config.d.ts'],
};
