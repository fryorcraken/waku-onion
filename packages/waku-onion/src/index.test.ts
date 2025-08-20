import { describe, it } from 'mocha';
import { strict as assert } from 'assert';
import { WakuOnion, OnionLayer } from './index.js';

describe('WakuOnion', () => {
  it('should create a new route', () => {
    const wakuOnion = new WakuOnion();
    const layers: OnionLayer[] = [
      { nodeId: 'node1', publicKey: 'key1' },
      { nodeId: 'node2', publicKey: 'key2' }
    ];
    
    const routeId = wakuOnion.createRoute('destination', layers);
    
    assert(typeof routeId === 'string');
    assert(routeId.length > 0);
  });

  it('should retrieve an existing route', () => {
    const wakuOnion = new WakuOnion();
    const layers: OnionLayer[] = [
      { nodeId: 'node1', publicKey: 'key1' }
    ];
    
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