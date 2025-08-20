/**
 * Generic Onion Routing Library
 *
 * This library provides onion routing functionality that can be used with any protocol.
 */

export interface OnionLayer {
  nodeId: string;
  publicKey: string;
}

export interface OnionRoute {
  layers: OnionLayer[];
  destination: string;
}

// Crypto utilities for onion routing
export class OnionCrypto {
  /**
   * Encrypt payload for a specific layer
   */
  static async encryptLayer(
    payload: Uint8Array,
    publicKey: string
  ): Promise<Uint8Array> {
    // Simple XOR encryption for demo - replace with proper crypto
    const keyBytes = new TextEncoder().encode(publicKey);
    const encrypted = new Uint8Array(payload.length);
    for (let i = 0; i < payload.length; i++) {
      encrypted[i] = payload[i] ^ keyBytes[i % keyBytes.length];
    }
    return encrypted;
  }

  /**
   * Decrypt payload for a specific layer
   */
  static async decryptLayer(
    encrypted: Uint8Array,
    privateKey: string
  ): Promise<Uint8Array> {
    // Simple XOR decryption for demo - replace with proper crypto
    const keyBytes = new TextEncoder().encode(privateKey);
    const decrypted = new Uint8Array(encrypted.length);
    for (let i = 0; i < encrypted.length; i++) {
      decrypted[i] = encrypted[i] ^ keyBytes[i % keyBytes.length];
    }
    return decrypted;
  }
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
