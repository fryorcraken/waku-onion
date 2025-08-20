import { describe, it, before, after } from 'mocha';
import { strict as assert } from 'assert';
import { Socket } from 'net';
import { OnionTCPServer } from './index.js';
import { OnionCrypto } from 'waku-onion';
import type { IRoutingInfo } from '@waku/interfaces';

describe('Onion TCP Server', () => {
  const PORT = 3001;
  let server: OnionTCPServer;

  // Generate proper crypto keys for testing
  const keyPair1 = OnionCrypto.generateKeyPair();
  const keyPair2 = OnionCrypto.generateKeyPair();

  const testConfig = {
    nodeId: 'relay1', // This node acts as relay1 in the route
    destination: 'test-destination',
    layers: [
      { nodeId: 'relay1', publicKey: keyPair1.publicKey },
      { nodeId: 'relay2', publicKey: keyPair2.publicKey },
    ],
    contentTopic: '/test/1/messages/proto',
    routingInfo: {
      pubsubTopic: '/waku/2/test/proto',
      clusterId: 1,
      shardId: 0,
    } as IRoutingInfo,
    privateKey: keyPair1.privateKey, // Use relay1's private key
  };

  before(async () => {
    server = new OnionTCPServer();
    server.configure(testConfig);
    await server.start(PORT);
  });

  after(async () => {
    await server.stop();
  });

  it('should accept TCP connections and send status', (done) => {
    const client = new Socket();

    client.connect(PORT, 'localhost', () => {
      console.log('Connected to TCP server');
    });

    client.on('data', (data) => {
      const response = JSON.parse(data.toString().trim());

      if (response.type === 'status') {
        assert.equal(response.data.configured, true);
        assert.equal(response.data.nodeId, 'relay1');
        assert.equal(response.data.destination, 'test-destination');
        assert.equal(response.data.layerCount, 2);

        client.destroy();
        done();
      }
    });

    client.on('error', (error) => {
      done(error);
    });
  });

  it('should handle payload acceptance via JSON message', (done) => {
    const client = new Socket();
    const testPayload = new TextEncoder().encode('Hello, Onion World!');

    client.connect(PORT, 'localhost');

    let statusReceived = false;
    client.on('data', (data) => {
      const response = JSON.parse(data.toString().trim());

      if (response.type === 'status' && !statusReceived) {
        statusReceived = true;
        // Send accept message
        const message = {
          type: 'accept',
          payload: Buffer.from(testPayload).toString('base64'),
        };
        client.write(JSON.stringify(message));
      } else if (response.type === 'accept_result') {
        assert.equal(response.success, true);
        client.destroy();
        done();
      }
    });

    client.on('error', (error) => {
      done(error);
    });
  });

  it('should handle raw payload acceptance', (done) => {
    const client = new Socket();
    const testPayload = Buffer.from('Raw payload test');

    client.connect(PORT, 'localhost');

    let statusReceived = false;
    client.on('data', (data) => {
      const response = JSON.parse(data.toString().trim());

      if (response.type === 'status' && !statusReceived) {
        statusReceived = true;
        // Send raw payload
        client.write(testPayload);
      } else if (response.type === 'accept_result') {
        assert.equal(response.success, true);
        client.destroy();
        done();
      }
    });

    client.on('error', (error) => {
      done(error);
    });
  });

  it('should handle status requests', (done) => {
    const client = new Socket();

    client.connect(PORT, 'localhost');

    let statusCount = 0;
    client.on('data', (data) => {
      const response = JSON.parse(data.toString().trim());

      if (response.type === 'status') {
        statusCount++;

        if (statusCount === 1) {
          // Request status again
          client.write(JSON.stringify({ type: 'status' }));
        } else if (statusCount === 2) {
          assert.equal(response.data.configured, true);
          assert.equal(response.data.nodeId, 'relay1');
          client.destroy();
          done();
        }
      }
    });

    client.on('error', (error) => {
      done(error);
    });
  });

  it('should emit wakuTransmit event when accepting payload', (done) => {
    const testPayload = new TextEncoder().encode('Event test payload');

    server.once('wakuTransmit', (event) => {
      assert(event.routeId);
      assert(event.wireData);
      assert.equal(event.contentTopic, '/test/1/messages/proto');
      assert.equal(event.pubsubTopic, '/waku/2/test/proto');
      done();
    });

    server.acceptPayload(testPayload).catch(done);
  });

  it('should handle payload forwarding', async () => {
    const testMessage = 'Forwarded message';
    const testPayload = new TextEncoder().encode(testMessage);

    // First encode a message
    const success = await server.acceptPayload(testPayload);
    assert.equal(success, true);

    // Simulate receiving the same message via onion route
    // This is a bit artificial since we're using the same encoder/decoder
    const message = {
      payload: testPayload,
      timestamp: new Date(),
    };

    const wireData = await server['encoder']!.toWire(message);
    assert(wireData);

    const forwardResult = await server.forwardPayload(wireData);
    assert.equal(forwardResult, true);
  });

  it('should get correct status information', () => {
    const status = server.getStatus();

    assert.equal(status.configured, true);
    assert.equal(status.nodeId, 'relay1');
    assert.equal(status.destination, 'test-destination');
    assert.equal(status.layerCount, 2);
    assert.equal(status.contentTopic, '/test/1/messages/proto');
    assert(typeof status.routeId === 'string');
  });
});
