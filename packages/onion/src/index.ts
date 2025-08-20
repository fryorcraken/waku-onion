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

import { encrypt, decrypt, PrivateKey, PublicKey } from 'eciesjs';

// Crypto utilities for onion routing using ECIES
export class OnionCrypto {
  /**
   * Generate a new key pair for onion routing
   */
  static generateKeyPair(): { publicKey: string; privateKey: string } {
    const privateKey = new PrivateKey();
    const publicKey = privateKey.publicKey;
    return {
      publicKey: publicKey.toHex(),
      privateKey: privateKey.toHex(),
    };
  }

  /**
   * Encrypt payload for a specific layer using ECIES
   */
  static async encryptLayer(
    payload: Uint8Array,
    publicKeyHex: string
  ): Promise<Uint8Array> {
    try {
      const publicKey = PublicKey.fromHex(publicKeyHex);
      const encrypted = encrypt(publicKey.toHex(), payload);
      return new Uint8Array(encrypted);
    } catch (error) {
      throw new Error(`Failed to encrypt layer: ${error}`);
    }
  }

  /**
   * Decrypt payload for a specific layer using ECIES
   */
  static async decryptLayer(
    encrypted: Uint8Array,
    privateKeyHex: string
  ): Promise<Uint8Array> {
    try {
      const privateKey = PrivateKey.fromHex(privateKeyHex);
      const decrypted = decrypt(privateKey.toHex(), encrypted);
      return new Uint8Array(decrypted);
    } catch (error) {
      throw new Error(`Failed to decrypt layer: ${error}`);
    }
  }

  /**
   * Validate that a public key is valid
   */
  static isValidPublicKey(publicKeyHex: string): boolean {
    try {
      PublicKey.fromHex(publicKeyHex);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Validate that a private key is valid
   */
  static isValidPrivateKey(privateKeyHex: string): boolean {
    try {
      PrivateKey.fromHex(privateKeyHex);
      return true;
    } catch {
      return false;
    }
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
