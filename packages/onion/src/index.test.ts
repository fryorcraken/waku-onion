import { describe, it } from 'mocha';
import { strict as assert } from 'assert';
import { WakuOnion, OnionLayer, OnionCrypto } from './index.js';

describe('OnionCrypto', () => {
  it('should generate valid key pairs', () => {
    const keyPair = OnionCrypto.generateKeyPair();

    assert(typeof keyPair.publicKey === 'string');
    assert(typeof keyPair.privateKey === 'string');
    assert(keyPair.publicKey.length > 0);
    assert(keyPair.privateKey.length > 0);
    assert(OnionCrypto.isValidPublicKey(keyPair.publicKey));
    assert(OnionCrypto.isValidPrivateKey(keyPair.privateKey));
  });

  it('should encrypt and decrypt payload with ECIES', async () => {
    const payload = new TextEncoder().encode('Hello, World!');
    const keyPair = OnionCrypto.generateKeyPair();

    const encrypted = await OnionCrypto.encryptLayer(
      payload,
      keyPair.publicKey
    );
    const decrypted = await OnionCrypto.decryptLayer(
      encrypted,
      keyPair.privateKey
    );

    assert.deepEqual(decrypted, payload);
  });

  it('should produce different output when encrypted', async () => {
    const payload = new TextEncoder().encode('Hello, World!');
    const keyPair = OnionCrypto.generateKeyPair();

    const encrypted = await OnionCrypto.encryptLayer(
      payload,
      keyPair.publicKey
    );

    assert.notDeepEqual(encrypted, payload);
    assert(encrypted.length > payload.length); // ECIES adds overhead
  });

  it('should fail to decrypt with wrong private key', async () => {
    const payload = new TextEncoder().encode('Hello, World!');
    const keyPair1 = OnionCrypto.generateKeyPair();
    const keyPair2 = OnionCrypto.generateKeyPair();

    const encrypted = await OnionCrypto.encryptLayer(
      payload,
      keyPair1.publicKey
    );

    try {
      await OnionCrypto.decryptLayer(encrypted, keyPair2.privateKey);
      assert.fail('Should have thrown an error');
    } catch (error) {
      assert(error instanceof Error);
      assert(error.message.includes('Failed to decrypt layer'));
    }
  });

  it('should validate key formats', () => {
    const keyPair = OnionCrypto.generateKeyPair();

    assert(OnionCrypto.isValidPublicKey(keyPair.publicKey));
    assert(OnionCrypto.isValidPrivateKey(keyPair.privateKey));

    assert(!OnionCrypto.isValidPublicKey('invalid-key'));
    assert(!OnionCrypto.isValidPrivateKey('invalid-key'));
    assert(!OnionCrypto.isValidPublicKey(''));
    assert(!OnionCrypto.isValidPrivateKey(''));
  });
});

describe('WakuOnion', () => {
  it('should create a new route', () => {
    const wakuOnion = new WakuOnion();
    const keyPair1 = OnionCrypto.generateKeyPair();
    const keyPair2 = OnionCrypto.generateKeyPair();
    const layers: OnionLayer[] = [
      { nodeId: 'node1', publicKey: keyPair1.publicKey },
      { nodeId: 'node2', publicKey: keyPair2.publicKey },
    ];

    const routeId = wakuOnion.createRoute('destination', layers);

    assert(typeof routeId === 'string');
    assert(routeId.length > 0);
  });

  it('should retrieve an existing route', () => {
    const wakuOnion = new WakuOnion();
    const keyPair = OnionCrypto.generateKeyPair();
    const layers: OnionLayer[] = [
      { nodeId: 'node1', publicKey: keyPair.publicKey },
    ];

    const routeId = wakuOnion.createRoute('destination', layers);
    const route = wakuOnion.getRoute(routeId);

    assert(route !== undefined);
    assert.equal(route.destination, 'destination');
    assert.equal(route.layers.length, 1);
    assert.equal(route.layers[0].nodeId, 'node1');
    assert.equal(route.layers[0].publicKey, keyPair.publicKey);
  });

  it('should remove a route', () => {
    const wakuOnion = new WakuOnion();
    const layers: OnionLayer[] = [];

    const routeId = wakuOnion.createRoute('destination', layers);
    const removed = wakuOnion.removeRoute(routeId);

    assert(removed === true);
    assert(wakuOnion.getRoute(routeId) === undefined);
  });
});
