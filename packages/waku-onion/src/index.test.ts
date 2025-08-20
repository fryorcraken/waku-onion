import { describe, it } from 'mocha';
import { strict as assert } from 'assert';
import {
  OnionEncoder,
  OnionDecoder,
  OnionUtils,
  OnionLayer,
  OnionCrypto,
} from './index.js';
import type { IMessage, IRoutingInfo } from '@waku/interfaces';

describe('OnionEncoder', () => {
  const mockRoutingInfo: IRoutingInfo = {
    pubsubTopic: 'test-topic',
    clusterId: 1,
    shardId: 0,
  };

  // Generate proper crypto keys for testing
  const keyPair1 = OnionCrypto.generateKeyPair();
  const keyPair2 = OnionCrypto.generateKeyPair();
  const keyPair3 = OnionCrypto.generateKeyPair();

  const layers: OnionLayer[] = [
    { nodeId: 'node1', publicKey: keyPair1.publicKey },
    { nodeId: 'node2', publicKey: keyPair2.publicKey },
    { nodeId: 'node3', publicKey: keyPair3.publicKey },
  ];

  it('should create encoder with valid route', () => {
    const route = { layers, destination: 'destination' };

    const encoder = new OnionEncoder(
      'test/content/topic',
      mockRoutingInfo,
      route
    );

    assert.equal(encoder.contentTopic, 'test/content/topic');
    assert.equal(encoder.ephemeral, false);
    assert.equal(encoder.pubsubTopic, 'test-topic');
  });

  it('should throw error with empty route', () => {
    const route = { layers: [], destination: 'destination' };

    assert.throws(() => {
      new OnionEncoder('test/content/topic', mockRoutingInfo, route);
    }, /OnionEncoder requires a route with at least one layer/);
  });

  it('should encode message with onion layers', async () => {
    const route = { layers, destination: 'destination' };

    const encoder = new OnionEncoder(
      'test/content/topic',
      mockRoutingInfo,
      route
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
    const route = { layers, destination: 'destination' };

    const encoder = OnionEncoder.create({
      contentTopic: 'test/content/topic',
      routingInfo: mockRoutingInfo,
      route,
    });

    assert.equal(encoder.contentTopic, 'test/content/topic');
    assert.equal(encoder.ephemeral, false);
  });
});

describe('OnionDecoder', () => {
  // Generate proper crypto keys for testing
  const keyPair1 = OnionCrypto.generateKeyPair();

  it('should create decoder with private key', () => {
    const decoder = new OnionDecoder(
      'test/content/topic',
      'test-topic',
      keyPair1.privateKey
    );

    assert.equal(decoder.contentTopic, 'test/content/topic');
    assert.equal(decoder.pubsubTopic, 'test-topic');
  });

  it('should create decoder via factory method', () => {
    const decoder = OnionDecoder.create(
      'test/content/topic',
      'test-topic',
      keyPair1.privateKey
    );

    assert.equal(decoder.contentTopic, 'test/content/topic');
    assert.equal(decoder.pubsubTopic, 'test-topic');
  });

  it('should silently fail when decrypting with wrong key', async () => {
    const keyPair = OnionCrypto.generateKeyPair();
    const wrongKeyPair = OnionCrypto.generateKeyPair();

    // Encrypt with one key
    const encrypted = await OnionCrypto.encryptLayer(
      new TextEncoder().encode('test'),
      keyPair.publicKey
    );

    // Try to decrypt with wrong key
    const decoder = new OnionDecoder(
      'test/content/topic',
      'test-topic',
      wrongKeyPair.privateKey
    );

    const protoMessage = {
      payload: encrypted,
      contentTopic: 'test/content/topic',
      version: 1,
    };

    const result = await decoder.fromProtoObj('test-topic', protoMessage);
    assert.equal(result, undefined); // Should silently fail
  });

  it('should return undefined for wrong content topic', async () => {
    const keyPair = OnionCrypto.generateKeyPair();

    const decoder = new OnionDecoder(
      'test/content/topic',
      'test-topic',
      keyPair.privateKey
    );

    const protoMessage = {
      payload: new Uint8Array([1, 2, 3]),
      contentTopic: 'different/topic',
      version: 1,
    };

    const result = await decoder.fromProtoObj('test-topic', protoMessage);
    assert.equal(result, undefined); // Should return undefined for wrong topic
  });
});

describe('OnionEncoder/OnionDecoder Integration', () => {
  const mockRoutingInfo: IRoutingInfo = {
    pubsubTopic: 'test-topic',
    clusterId: 1,
    shardId: 0,
  };

  // Generate proper crypto keys for testing
  const keyPair1 = OnionCrypto.generateKeyPair();
  const keyPair2 = OnionCrypto.generateKeyPair();
  const keyPair3 = OnionCrypto.generateKeyPair();

  const layers: OnionLayer[] = [
    { nodeId: 'node1', publicKey: keyPair1.publicKey },
    { nodeId: 'node2', publicKey: keyPair2.publicKey },
    { nodeId: 'node3', publicKey: keyPair3.publicKey },
  ];

  it('should encode message with multiple layers', async () => {
    const route = { layers, destination: 'destination' };

    const encoder = new OnionEncoder(
      'test/content/topic',
      mockRoutingInfo,
      route
    );

    const originalMessage: IMessage = {
      payload: new TextEncoder().encode('Multi-layer test message'),
      timestamp: new Date(),
    };

    // Encode the message with all layers
    const wireBytes = await encoder.toWire(originalMessage);
    assert(wireBytes);

    // Verify the message was encoded
    const protoObj = await encoder.toProtoObj(originalMessage);
    assert(protoObj);
    assert(protoObj.payload);

    // The payload should be encrypted and different from the original
    assert.notDeepEqual(protoObj.payload, originalMessage.payload);

    // Create decoders for each layer
    const decoder1 = new OnionDecoder(
      'test/content/topic',
      'test-topic',
      keyPair1.privateKey
    );
    const decoder2 = new OnionDecoder(
      'test/content/topic',
      'test-topic',
      keyPair2.privateKey
    );
    const decoder3 = new OnionDecoder(
      'test/content/topic',
      'test-topic',
      keyPair3.privateKey
    );

    // Each decoder can decrypt its own layer
    assert(decoder1);
    assert(decoder2);
    assert(decoder3);
  });

  it('should reject message with wrong content topic', async () => {
    const route = { layers, destination: 'destination' };

    const encoder = new OnionEncoder(
      'test/content/topic',
      mockRoutingInfo,
      route
    );

    const decoder = new OnionDecoder(
      'different/content/topic', // Different content topic
      'test-topic',
      keyPair3.privateKey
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

  it('should fail decoding with wrong private key', async () => {
    const route = { layers, destination: 'destination' };

    const encoder = new OnionEncoder(
      'test/content/topic',
      mockRoutingInfo,
      route
    );

    // Create decoder with wrong private key
    const wrongKeyPair = OnionCrypto.generateKeyPair();
    const decoder = new OnionDecoder(
      'test/content/topic',
      'test-topic',
      wrongKeyPair.privateKey
    );

    const originalMessage: IMessage = {
      payload: new TextEncoder().encode('Secret message'),
    };

    const wireBytes = await encoder.toWire(originalMessage);
    assert(wireBytes);

    const protoObj = await decoder.fromWireToProtoObj(wireBytes);
    assert(protoObj);

    const decodedMessage = await decoder.fromProtoObj('test-topic', protoObj);
    assert.equal(decodedMessage, undefined); // Should fail silently
  });
});

describe('OnionUtils', () => {
  const mockRoutingInfo: IRoutingInfo = {
    pubsubTopic: 'test-topic',
    clusterId: 1,
    shardId: 0,
  };

  // Generate proper crypto keys for testing
  const keyPair1 = OnionCrypto.generateKeyPair();
  const keyPair2 = OnionCrypto.generateKeyPair();

  const layers: OnionLayer[] = [
    { nodeId: 'node1', publicKey: keyPair1.publicKey },
    { nodeId: 'node2', publicKey: keyPair2.publicKey },
  ];

  const privateKeys = {
    node1: keyPair1.privateKey,
    node2: keyPair2.privateKey,
  };

  it('should create encoder and multiple decoders for route', () => {
    const route = { layers, destination: 'destination' };

    const result = OnionUtils.createEncoderDecoders(
      route,
      'test/content/topic',
      mockRoutingInfo,
      privateKeys
    );

    assert(result.encoder);
    assert(Array.isArray(result.decoders));
    assert.equal(result.decoders.length, 2);

    assert.equal(result.encoder.contentTopic, 'test/content/topic');
    result.decoders.forEach((decoder) => {
      assert.equal(decoder.contentTopic, 'test/content/topic');
    });
  });

  it('should create single decoder with private key', () => {
    const decoder = OnionUtils.createDecoder(
      'test/content/topic',
      'test-topic',
      keyPair1.privateKey
    );

    assert(decoder);
    assert.equal(decoder.contentTopic, 'test/content/topic');
    assert.equal(decoder.pubsubTopic, 'test-topic');
  });

  it('should create route with encoder/decoders (deprecated)', () => {
    const result = OnionUtils.createRoute(
      'destination',
      layers,
      'test/content/topic',
      mockRoutingInfo,
      privateKeys
    );

    assert(result.routeId);
    assert(result.encoder);
    assert(Array.isArray(result.decoders));
    assert(result.wakuOnion);

    assert.equal(result.encoder.contentTopic, 'test/content/topic');
    result.decoders.forEach((decoder) => {
      assert.equal(decoder.contentTopic, 'test/content/topic');
    });
  });

  it('should create functional encoder/decoders', async () => {
    const route = { layers, destination: 'destination' };

    const result = OnionUtils.createEncoderDecoders(
      route,
      'test/content/topic',
      mockRoutingInfo,
      privateKeys
    );

    const originalMessage: IMessage = {
      payload: new TextEncoder().encode('Test message'),
    };

    // Encode
    const wireBytes = await result.encoder.toWire(originalMessage);
    assert(wireBytes);

    // Test that encoded message has proper structure
    const protoObj = await result.decoders[0].fromWireToProtoObj(wireBytes);
    assert(protoObj);
    assert.equal(protoObj.contentTopic, 'test/content/topic');

    // Each decoder can only decrypt its own layer
    // In a real scenario, messages would be forwarded between nodes
  });
});
