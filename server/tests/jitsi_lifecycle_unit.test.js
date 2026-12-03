import { jest } from '@jest/globals';
import crypto from 'node:crypto';
import { MEETING_PHASE, createJitsiLifecycleController } from '../../client/src/utils/jitsiLifecycle.js';
import { jaasRoomName, jaasMeetingUrl, jaasScriptUrl, signJaasJwt } from '../services/jaas.js';
import { config } from '../config/env.js';

function createMockJitsiApi() {
  const listeners = [];
  return {
    addEventListener: jest.fn((ev, fn) => listeners.push([ev, fn])),
    removeEventListener: jest.fn(),
    executeCommand: jest.fn(),
    dispose: jest.fn(),
    listeners,
  };
}

describe('Jitsi Lifecycle Manager & Production Config (Unit)', () => {
  test('1. Meeting initialization transitions IDLE -> INITIALIZING -> READY -> JOINED', () => {
    const phases = [];
    const ctrl = createJitsiLifecycleController((p) => phases.push(p));
    expect(ctrl.getPhase()).toBe(MEETING_PHASE.IDLE);

    ctrl.setPhase(MEETING_PHASE.INITIALIZING);
    const gen = ctrl.beginAttempt();
    const api = createMockJitsiApi();
    const session = ctrl.attachSession(gen, api);
    session.listeners.push(['videoConferenceJoined', jest.fn()]);
    ctrl.setPhase(MEETING_PHASE.READY);
    ctrl.setPhase(MEETING_PHASE.JOINED);

    expect(phases).toEqual([
      MEETING_PHASE.INITIALIZING,
      MEETING_PHASE.READY,
      MEETING_PHASE.JOINED,
    ]);
    expect(ctrl.getSession().api).toBe(api);
  });

  test('2. Double initialization prevention invalidates older generation tokens', () => {
    const ctrl = createJitsiLifecycleController();
    const gen1 = ctrl.beginAttempt();
    const gen2 = ctrl.beginAttempt();

    expect(gen2).toBeGreaterThan(gen1);
    expect(ctrl.isStale(gen1)).toBe(true);
    expect(ctrl.isStale(gen2)).toBe(false);
  });

  test('3. Cleanup is idempotent: dispose() and removeEventListener() run at most once', async () => {
    const ctrl = createJitsiLifecycleController();
    const gen = ctrl.beginAttempt();
    const api = createMockJitsiApi();
    const handler = jest.fn();
    const session = ctrl.attachSession(gen, api);
    session.listeners.push(['videoConferenceLeft', handler]);

    await ctrl.disposeSession(session);
    await ctrl.disposeSession(session);
    await ctrl.disposeSession();

    expect(api.removeEventListener).toHaveBeenCalledTimes(1);
    expect(api.removeEventListener).toHaveBeenCalledWith('videoConferenceLeft', handler);
    expect(api.dispose).toHaveBeenCalledTimes(1);
    expect(ctrl.getSession()).toBeNull();
  });

  test('4. Rejoin after disposal works cleanly across 5 consecutive cycles', async () => {
    const ctrl = createJitsiLifecycleController();
    const instances = [];

    for (let i = 0; i < 5; i++) {
      ctrl.setPhase(i === 0 ? MEETING_PHASE.INITIALIZING : MEETING_PHASE.REINITIALIZING);
      const gen = ctrl.beginAttempt();
      const api = createMockJitsiApi();
      instances.push(api);
      const session = ctrl.attachSession(gen, api);
      session.listeners.push(['videoConferenceJoined', jest.fn()]);
      ctrl.setPhase(MEETING_PHASE.READY);
      ctrl.setPhase(MEETING_PHASE.JOINED);

      ctrl.setPhase(MEETING_PHASE.LEAVING);
      ctrl.setPhase(MEETING_PHASE.DISPOSING);
      await ctrl.disposeSession(session);
      ctrl.setPhase(MEETING_PHASE.DISPOSED);

      expect(api.dispose).toHaveBeenCalledTimes(1);
      expect(ctrl.getSession()).toBeNull();
    }

    expect(instances).toHaveLength(5);
  });

  test('5 & 6. Unmount or delayed script load during initialization rejects stale callbacks', async () => {
    const ctrl = createJitsiLifecycleController();
    const gen = ctrl.beginAttempt();

    // Simulate delayed script loading while component unmounts before resolution
    const delayedScriptLoad = new Promise((resolve) => setTimeout(resolve, 20));
    ctrl.beginAttempt(); // Unmount / newer attempt bumps generation
    await delayedScriptLoad;

    expect(ctrl.isStale(gen)).toBe(true);
  });

  test('7 & 8. Production JaaS room, script URL, and Trainer vs Student JWT permissions', () => {
    const { privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });

    const orig = { ...config.jaas };
    try {
      config.jaas.domain = '8x8.vc';
      config.jaas.appId = 'vpaas-magic-cookie-testapp';
      config.jaas.apiKeyId = 'vpaas-magic-cookie-testapp/testkid';
      config.jaas.privateKey = privateKey;

      expect(jaasRoomName('lms-da-123')).toBe('vpaas-magic-cookie-testapp/lms-da-123');
      expect(jaasMeetingUrl('lms-da-123')).toBe('https://8x8.vc/vpaas-magic-cookie-testapp/lms-da-123');
      expect(jaasScriptUrl()).toBe('https://8x8.vc/vpaas-magic-cookie-testapp/external_api.js');

      const trainerJwt = signJaasJwt({
        user: { _id: 't1', name: 'Trainer One', email: 'trainer@test.com' },
        roomName: 'lms-da-123',
        isModerator: true,
      });
      const studentJwt = signJaasJwt({
        user: { _id: 's1', name: 'Student One', email: 'student@test.com' },
        roomName: 'lms-da-123',
        isModerator: false,
      });

      const decodePayload = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8'));
      const trainerClaims = decodePayload(trainerJwt);
      const studentClaims = decodePayload(studentJwt);

      expect(trainerClaims.context.user.moderator).toBe(true);
      expect(studentClaims.context.user.moderator).toBe(false);
      expect(trainerClaims.room).toBe('lms-da-123');
      expect(trainerClaims.sub).toBe('vpaas-magic-cookie-testapp');
    } finally {
      Object.assign(config.jaas, orig);
    }
  });
});
