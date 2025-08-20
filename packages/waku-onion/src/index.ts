/**
 * Waku Onion Routing Library
 * 
 * This library provides onion routing functionality for Waku protocol.
 */

export interface OnionLayer {
  nodeId: string;
  publicKey: string;
}

export interface OnionRoute {
  layers: OnionLayer[];
  destination: string;
}

export class WakuOnion {
  private routes: Map<string, OnionRoute> = new Map();

  /**
   * Create a new onion route
   */
  createRoute(destination: string, layers: OnionLayer[]): string {
    const routeId = this.generateRouteId();
    this.routes.set(routeId, { layers, destination });
    return routeId;
  }

  /**
   * Get an existing route
   */
  getRoute(routeId: string): OnionRoute | undefined {
    return this.routes.get(routeId);
  }

  /**
   * Remove a route
   */
  removeRoute(routeId: string): boolean {
    return this.routes.delete(routeId);
  }

  private generateRouteId(): string {
    return Math.random().toString(36).substring(2, 15);
  }
}

export default WakuOnion;