import { describe, it, before, after } from 'mocha';
import { strict as assert } from 'assert';
import WebSocket from 'ws';
import server from './index.js';

describe('Waku Onion Server', () => {
  const PORT = 3001;
  let serverInstance: import('http').Server;

  before((done) => {
    serverInstance = server.listen(PORT, done);
  });

  after((done) => {
    serverInstance.close(done);
  });

  it('should handle WebSocket connections', (done) => {
    const ws = new WebSocket(`ws://localhost:${PORT}`);

    ws.on('open', () => {
      ws.send(
        JSON.stringify({
          type: 'createRoute',
          destination: 'test-destination',
          layers: [{ nodeId: 'node1', publicKey: 'key1' }],
        })
      );
    });

    ws.on('message', (data) => {
      const response = JSON.parse(data.toString());
      assert.equal(response.type, 'routeCreated');
      assert(typeof response.routeId === 'string');
      ws.close();
      done();
    });
  });

  it('should handle invalid WebSocket messages', (done) => {
    const ws = new WebSocket(`ws://localhost:${PORT}`);

    ws.on('open', () => {
      ws.send('invalid json');
    });

    ws.on('message', (data) => {
      const response = JSON.parse(data.toString());
      assert.equal(response.type, 'error');
      ws.close();
      done();
    });
  });
});
