import { describe, it } from 'mocha';
import { strict as assert } from 'assert';
import {
  OnionEncoder,
  OnionDecoder,
  OnionCrypto,
  OnionUtils,
  WakuOnion,
  OnionLayer,
} from './index.js';
import type { IMessage, IRoutingInfo } from '@waku/interfaces';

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

describe('OnionEncoder', () => {
  const mockRoutingInfo: IRoutingInfo = {
    pubsubTopic: 'test-topic',
    shardInfo: { clusterId: 1, shards: [0] },
  };

  const layers: OnionLayer[] = [
    { nodeId: 'node1', publicKey: 'key1' },
    { nodeId: 'node2', publicKey: 'key2' },
    { nodeId: 'node3', publicKey: 'key3' },
  ];

  it('should create encoder with valid route', () => {
    const wakuOnion = new WakuOnion();
    const routeId = wakuOnion.createRoute('destination', layers);

    const encoder = new OnionEncoder(
      'test/content/topic',
      false,
      mockRoutingInfo,
      routeId,
      wakuOnion
    );

    assert.equal(encoder.contentTopic, 'test/content/topic');
    assert.equal(encoder.ephemeral, false);
    assert.equal(encoder.pubsubTopic, 'test-topic');
  });

  it('should throw error for non-existent route', () => {
    const wakuOnion = new WakuOnion();

    assert.throws(() => {
      new OnionEncoder(
        'test/content/topic',
        false,
        mockRoutingInfo,
        'non-existent-route',
        wakuOnion
      );
    }, /Route non-existent-route not found/);
  });

  it('should encode message with onion layers', async () => {
    const wakuOnion = new WakuOnion();
    const routeId = wakuOnion.createRoute('destination', layers);

    const encoder = new OnionEncoder(
      'test/content/topic',
      false,
      mockRoutingInfo,
      routeId,
      wakuOnion
    );

    const message: IMessage = {
      payload: new TextEncoder().encode('Secret message'),
      timestamp: new Date(),
    };

    const protoObj = await encoder.toProtoObj(message);
    assert(protoObj);
    assert.equal(protoObj.contentTopic, 'test/content/topic');
    assert.equal(protoObj.version, 1);
    assert(protoObj.meta);

    // Payload should be different due to onion wrapping
    assert.notDeepEqual(protoObj.payload, message.payload);
  });

  it('should create encoder via factory method', () => {
    const wakuOnion = new WakuOnion();
    const routeId = wakuOnion.createRoute('destination', layers);

    const encoder = OnionEncoder.create(
      {
        contentTopic: 'test/content/topic',
        routingInfo: mockRoutingInfo,
        ephemeral: true,
        routeId,
      },
      wakuOnion
    );

    assert.equal(encoder.contentTopic, 'test/content/topic');
    assert.equal(encoder.ephemeral, true);
  });
});

describe('OnionDecoder', () => {
  const layers: OnionLayer[] = [
    { nodeId: 'node1', publicKey: 'key1' },
    { nodeId: 'node2', publicKey: 'key2' },
    { nodeId: 'node3', publicKey: 'key3' },
  ];

  const privateKeys = {
    node1: 'key1',
    node2: 'key2',
    node3: 'key3',
  };

  it('should create decoder with valid route', () => {
    const wakuOnion = new WakuOnion();
    const routeId = wakuOnion.createRoute('destination', layers);

    const decoder = new OnionDecoder(
      'test/content/topic',
      'test-topic',
      routeId,
      privateKeys,
      wakuOnion
    );

    assert.equal(decoder.contentTopic, 'test/content/topic');
    assert.equal(decoder.pubsubTopic, 'test-topic');
  });

  it('should throw error for non-existent route', () => {
    const wakuOnion = new WakuOnion();

    assert.throws(() => {
      new OnionDecoder(
        'test/content/topic',
        'test-topic',
        'non-existent-route',
        privateKeys,
        wakuOnion
      );
    }, /Route non-existent-route not found/);
  });

  it('should create decoder via factory method', () => {
    const wakuOnion = new WakuOnion();
    const routeId = wakuOnion.createRoute('destination', layers);

    const decoder = OnionDecoder.create(
      'test/content/topic',
      'test-topic',
      routeId,
      privateKeys,
      wakuOnion
    );

    assert.equal(decoder.contentTopic, 'test/content/topic');
    assert.equal(decoder.pubsubTopic, 'test-topic');
  });
});

describe('OnionEncoder/OnionDecoder Integration', () => {
  const mockRoutingInfo: IRoutingInfo = {
    pubsubTopic: 'test-topic',
    shardInfo: { clusterId: 1, shards: [0] },
  };

  const layers: OnionLayer[] = [
    { nodeId: 'node1', publicKey: 'key1' },
    { nodeId: 'node2', publicKey: 'key2' },
    { nodeId: 'node3', publicKey: 'key3' },
  ];

  const privateKeys = {
    node1: 'key1',
    node2: 'key2',
    node3: 'key3',
  };

  it('should encode and decode message successfully', async () => {
    const wakuOnion = new WakuOnion();
    const routeId = wakuOnion.createRoute('destination', layers);

    const encoder = new OnionEncoder(
      'test/content/topic',
      false,
      mockRoutingInfo,
      routeId,
      wakuOnion
    );

    const decoder = new OnionDecoder(
      'test/content/topic',
      'test-topic',
      routeId,
      privateKeys,
      wakuOnion
    );

    const originalMessage: IMessage = {
      payload: new TextEncoder().encode('Secret message'),
      timestamp: new Date(),
    };

    // Encode
    const wireBytes = await encoder.toWire(originalMessage);
    assert(wireBytes);

    // Decode
    const protoObj = await decoder.fromWireToProtoObj(wireBytes);
    assert(protoObj);

    const decodedMessage = await decoder.fromProtoObj('test-topic', protoObj);
    assert(decodedMessage);

    // Verify payload was correctly decoded
    assert.deepEqual(decodedMessage.payload, originalMessage.payload);
    assert.equal(decodedMessage.contentTopic, 'test/content/topic');
    assert.equal(decodedMessage.pubsubTopic, 'test-topic');
  });

  it('should reject message with wrong content topic', async () => {
    const wakuOnion = new WakuOnion();
    const routeId = wakuOnion.createRoute('destination', layers);

    const encoder = new OnionEncoder(
      'test/content/topic',
      false,
      mockRoutingInfo,
      routeId,
      wakuOnion
    );

    const decoder = new OnionDecoder(
      'different/content/topic', // Different content topic
      'test-topic',
      routeId,
      privateKeys,
      wakuOnion
    );

    const originalMessage: IMessage = {
      payload: new TextEncoder().encode('Secret message'),
    };

    const wireBytes = await encoder.toWire(originalMessage);
    assert(wireBytes);

    const protoObj = await decoder.fromWireToProtoObj(wireBytes);
    assert(protoObj);

    const decodedMessage = await decoder.fromProtoObj('test-topic', protoObj);
    assert.equal(decodedMessage, undefined); // Should reject
  });

  it('should fail decoding without private keys', async () => {
    const wakuOnion = new WakuOnion();
    const routeId = wakuOnion.createRoute('destination', layers);

    const encoder = new OnionEncoder(
      'test/content/topic',
      false,
      mockRoutingInfo,
      routeId,
      wakuOnion
    );

    const decoder = new OnionDecoder(
      'test/content/topic',
      'test-topic',
      routeId,
      {}, // No private keys
      wakuOnion
    );

    const originalMessage: IMessage = {
      payload: new TextEncoder().encode('Secret message'),
    };

    const wireBytes = await encoder.toWire(originalMessage);
    assert(wireBytes);

    const protoObj = await decoder.fromWireToProtoObj(wireBytes);
    assert(protoObj);

    const decodedMessage = await decoder.fromProtoObj('test-topic', protoObj);
    assert.equal(decodedMessage, undefined); // Should fail
  });
});

describe('OnionUtils', () => {
  const mockRoutingInfo: IRoutingInfo = {
    pubsubTopic: 'test-topic',
    shardInfo: { clusterId: 1, shards: [0] },
  };

  const layers: OnionLayer[] = [
    { nodeId: 'node1', publicKey: 'key1' },
    { nodeId: 'node2', publicKey: 'key2' },
  ];

  const privateKeys = {
    node1: 'key1',
    node2: 'key2',
  };

  it('should create route with encoder/decoder pair', () => {
    const result = OnionUtils.createRoute(
      'destination',
      layers,
      'test/content/topic',
      mockRoutingInfo,
      privateKeys,
      false
    );

    assert(result.routeId);
    assert(result.encoder);
    assert(result.decoder);
    assert(result.wakuOnion);

    assert.equal(result.encoder.contentTopic, 'test/content/topic');
    assert.equal(result.decoder.contentTopic, 'test/content/topic');
  });

  it('should create functional encoder/decoder pair', async () => {
    const result = OnionUtils.createRoute(
      'destination',
      layers,
      'test/content/topic',
      mockRoutingInfo,
      privateKeys,
      false
    );

    const originalMessage: IMessage = {
      payload: new TextEncoder().encode('Test message'),
    };

    // Encode
    const wireBytes = await result.encoder.toWire(originalMessage);
    assert(wireBytes);

    // Decode
    const protoObj = await result.decoder.fromWireToProtoObj(wireBytes);
    assert(protoObj);

    const decodedMessage = await result.decoder.fromProtoObj(
      'test-topic',
      protoObj
    );
    assert(decodedMessage);

    assert.deepEqual(decodedMessage.payload, originalMessage.payload);
  });
});
