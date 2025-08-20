import { describe, it } from 'mocha';
import { strict as assert } from 'assert';
import { WakuOnion, OnionLayer, OnionCrypto } from './index.js';

describe('OnionCrypto', () => {
  it('should encrypt and decrypt payload', async () => {
    const payload = new TextEncoder().encode('Hello, World!');
    const publicKey = 'test-public-key';
    const privateKey = 'test-public-key'; // Same for XOR demo

    const encrypted = await OnionCrypto.encryptLayer(payload, publicKey);
    const decrypted = await OnionCrypto.decryptLayer(encrypted, privateKey);

    assert.deepEqual(decrypted, payload);
  });

  it('should produce different output when encrypted', async () => {
    const payload = new TextEncoder().encode('Hello, World!');
    const publicKey = 'test-public-key';

    const encrypted = await OnionCrypto.encryptLayer(payload, publicKey);

    assert.notDeepEqual(encrypted, payload);
  });
});

describe('WakuOnion', () => {
  it('should create a new route', () => {
    const wakuOnion = new WakuOnion();
    const layers: OnionLayer[] = [
      { nodeId: 'node1', publicKey: 'key1' },
      { nodeId: 'node2', publicKey: 'key2' },
    ];

    const routeId = wakuOnion.createRoute('destination', layers);

    assert(typeof routeId === 'string');
    assert(routeId.length > 0);
  });

  it('should retrieve an existing route', () => {
    const wakuOnion = new WakuOnion();
    const layers: OnionLayer[] = [{ nodeId: 'node1', publicKey: 'key1' }];

    const routeId = wakuOnion.createRoute('destination', layers);
    const route = wakuOnion.getRoute(routeId);

    assert(route !== undefined);
    assert.equal(route.destination, 'destination');
    assert.equal(route.layers.length, 1);
    assert.equal(route.layers[0].nodeId, 'node1');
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
