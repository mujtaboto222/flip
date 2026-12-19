import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { createVault, unlockWithRecovery } from './vault';
import { forgetDevice, loadDeviceKey, rememberDevice } from './device';
import { newContentKey, wrap, unwrapContent } from './keys';

describe('device key', () => {
  it('remembers the master key without storing it extractable, and forgets it', async () => {
    const idb = new IDBFactory();
    const { record, masterKey } = await createVault();
    await rememberDevice('u1', record.keyCheck, masterKey, idb);

    const loaded = await loadDeviceKey('u1', record.keyCheck, idb);
    expect(loaded).not.toBeNull();
    expect(loaded!.extractable).toBe(false);

    // The remembered key opens content wrapped by the original master key.
    const ck = await newContentKey();
    const blob = await wrap(ck, masterKey, 'case|c1');
    await expect(unwrapContent(blob, loaded!, 'case|c1')).resolves.toBeTruthy();

    expect(await loadDeviceKey('u2', record.keyCheck, idb)).toBeNull();
    await forgetDevice('u1', idb);
    expect(await loadDeviceKey('u1', record.keyCheck, idb)).toBeNull();
  });

  it('drops a remembered key that belongs to a replaced vault', async () => {
    const idb = new IDBFactory();
    const a = await createVault();
    await rememberDevice('u1', a.record.keyCheck, a.masterKey, idb);
    const b = await createVault();
    expect(await loadDeviceKey('u1', b.record.keyCheck, idb)).toBeNull();
    expect(await loadDeviceKey('u1', a.record.keyCheck, idb)).toBeNull();
  });

  it('refuses a non-extractable master key (unlock with extractable=true to remember)', async () => {
    const idb = new IDBFactory();
    const { record, recoveryKey } = await createVault();
    const locked = await unlockWithRecovery(record, recoveryKey, false);
    await expect(rememberDevice('u1', record.keyCheck, locked, idb)).rejects.toThrow();
  });
});
