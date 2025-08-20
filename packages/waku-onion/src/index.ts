import {
  IEncoder,
  IDecoder,
  IMessage,
  IProtoMessage,
  IRoutingInfo,
  IDecodedMessage,
  EncoderOptions,
} from '@waku/interfaces';
import type { PubsubTopic } from '@waku/interfaces/dist/misc.js';

// Re-export everything from the onion package
export * from 'onion';
import { WakuOnion, OnionRoute, OnionLayer } from 'onion';

// Onion-specific message interface
export interface IOnionMessage extends IMessage {
  routeId: string;
  layerIndex?: number;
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

/**
 * OnionEncoder implements IEncoder to wrap messages in onion routing layers
 */
export class OnionEncoder implements IEncoder {
  private wakuOnion: WakuOnion;
  private route: OnionRoute;

  constructor(
    public contentTopic: string,
    public ephemeral: boolean,
    public routingInfo: IRoutingInfo,
    private routeId: string,
    wakuOnion?: WakuOnion
  ) {
    this.wakuOnion = wakuOnion || new WakuOnion();
    const route = this.wakuOnion.getRoute(routeId);
    if (!route) {
      throw new Error(`Route ${routeId} not found`);
    }
    this.route = route;
  }

  public get pubsubTopic(): PubsubTopic {
    return this.routingInfo.pubsubTopic;
  }

  /**
   * Converts message to wire format with onion wrapping
   */
  async toWire(message: IMessage): Promise<Uint8Array | undefined> {
    const protoObj = await this.toProtoObj(message);
    if (!protoObj) return undefined;

    // Serialize the proto object to bytes
    const serialized = this.serializeProtoMessage(protoObj);
    return serialized;
  }

  /**
   * Converts message to proto object with onion layers applied
   */
  async toProtoObj(message: IMessage): Promise<IProtoMessage | undefined> {
    try {
      let payload = message.payload;

      // Apply onion layers (encrypt from innermost to outermost)
      for (let i = this.route.layers.length - 1; i >= 0; i--) {
        const layer = this.route.layers[i];
        payload = await OnionCrypto.encryptLayer(payload, layer.publicKey);
      }

      const protoMessage: IProtoMessage = {
        payload,
        contentTopic: this.contentTopic,
        version: 1,
        timestamp: message.timestamp
          ? BigInt(message.timestamp.getTime())
          : undefined,
        meta: this.createOnionMeta(),
        rateLimitProof: message.rateLimitProof,
        ephemeral: this.ephemeral,
      };

      return protoMessage;
    } catch (error) {
      console.error('Error encoding onion message:', error);
      return undefined;
    }
  }

  private createOnionMeta(): Uint8Array {
    const meta = {
      routeId: this.routeId,
      layerCount: this.route.layers.length,
      destination: this.route.destination,
    };
    return new TextEncoder().encode(JSON.stringify(meta));
  }

  private serializeProtoMessage(proto: IProtoMessage): Uint8Array {
    // Simple serialization - in production, use proper protobuf serialization
    const serializable = {
      ...proto,
      timestamp: proto.timestamp?.toString(),
      payload: Array.from(proto.payload),
      meta: proto.meta ? Array.from(proto.meta) : undefined,
    };
    const jsonStr = JSON.stringify(serializable);
    return new TextEncoder().encode(jsonStr);
  }

  /**
   * Factory function to create an OnionEncoder
   */
  static create(
    options: EncoderOptions & { routeId: string },
    wakuOnion?: WakuOnion
  ): OnionEncoder {
    return new OnionEncoder(
      options.contentTopic,
      options.ephemeral || false,
      options.routingInfo,
      options.routeId,
      wakuOnion
    );
  }
}

/**
 * OnionDecoder implements IDecoder to unwrap onion routing layers
 */
export class OnionDecoder implements IDecoder<IDecodedMessage> {
  private wakuOnion: WakuOnion;
  private route: OnionRoute;
  private privateKeys: Map<string, string> = new Map();

  constructor(
    public contentTopic: string,
    public pubsubTopic: PubsubTopic,
    private routeId: string,
    privateKeys: Record<string, string> = {},
    wakuOnion?: WakuOnion
  ) {
    this.wakuOnion = wakuOnion || new WakuOnion();
    const route = this.wakuOnion.getRoute(routeId);
    if (!route) {
      throw new Error(`Route ${routeId} not found`);
    }
    this.route = route;
    this.privateKeys = new Map(Object.entries(privateKeys));
  }

  /**
   * Converts wire bytes to proto object
   */
  async fromWireToProtoObj(
    bytes: Uint8Array
  ): Promise<IProtoMessage | undefined> {
    try {
      // Deserialize from bytes - in production, use proper protobuf deserialization
      const jsonStr = new TextDecoder().decode(bytes);
      const parsed = JSON.parse(jsonStr);

      const protoMessage: IProtoMessage = {
        ...parsed,
        timestamp: parsed.timestamp ? BigInt(parsed.timestamp) : undefined,
        payload: new Uint8Array(parsed.payload),
        meta: parsed.meta ? new Uint8Array(parsed.meta) : undefined,
      };

      return protoMessage;
    } catch (error) {
      console.error('Error deserializing proto message:', error);
      return undefined;
    }
  }

  /**
   * Converts proto object to decoded message with onion layers peeled
   */
  async fromProtoObj(
    pubsubTopic: string,
    proto: IProtoMessage
  ): Promise<IDecodedMessage | undefined> {
    try {
      // Verify this is our content topic
      if (proto.contentTopic !== this.contentTopic) {
        return undefined;
      }

      // Extract onion metadata
      const meta = this.parseOnionMeta(proto.meta);
      if (!meta || meta.routeId !== this.routeId) {
        return undefined;
      }

      let payload = proto.payload;

      // Peel onion layers (decrypt from outermost to innermost)
      for (let i = 0; i < this.route.layers.length; i++) {
        const layer = this.route.layers[i];
        const privateKey = this.privateKeys.get(layer.nodeId);

        if (!privateKey) {
          throw new Error(`Private key not found for node ${layer.nodeId}`);
        }

        payload = await OnionCrypto.decryptLayer(payload, privateKey);
      }

      const decodedMessage: IDecodedMessage = {
        version: proto.version || 1,
        payload,
        contentTopic: proto.contentTopic,
        pubsubTopic,
        timestamp: proto.timestamp
          ? new Date(Number(proto.timestamp))
          : undefined,
        rateLimitProof: proto.rateLimitProof,
        ephemeral: proto.ephemeral,
        meta: proto.meta,
      };

      return decodedMessage;
    } catch (error) {
      console.error('Error decoding onion message:', error);
      return undefined;
    }
  }

  private parseOnionMeta(metaBytes: Uint8Array | undefined): {
    routeId: string;
    layerCount: number;
    destination: string;
  } | null {
    if (!metaBytes) return null;

    try {
      const metaStr = new TextDecoder().decode(metaBytes);
      return JSON.parse(metaStr);
    } catch {
      return null;
    }
  }

  /**
   * Factory function to create an OnionDecoder
   */
  static create(
    contentTopic: string,
    pubsubTopic: PubsubTopic,
    routeId: string,
    privateKeys: Record<string, string> = {},
    wakuOnion?: WakuOnion
  ): OnionDecoder {
    return new OnionDecoder(
      contentTopic,
      pubsubTopic,
      routeId,
      privateKeys,
      wakuOnion
    );
  }
}

/**
 * Utility functions for creating onion routes and encoder/decoder pairs
 */
export class OnionUtils {
  /**
   * Create a new onion route and return encoder/decoder pair
   */
  static createRoute(
    destination: string,
    layers: OnionLayer[],
    contentTopic: string,
    routingInfo: IRoutingInfo,
    privateKeys: Record<string, string> = {},
    ephemeral = false,
    wakuOnion?: WakuOnion
  ): {
    routeId: string;
    encoder: OnionEncoder;
    decoder: OnionDecoder;
    wakuOnion: WakuOnion;
  } {
    const onion = wakuOnion || new WakuOnion();
    const routeId = onion.createRoute(destination, layers);

    const encoder = OnionEncoder.create(
      {
        contentTopic,
        routingInfo,
        ephemeral,
        routeId,
      },
      onion
    );

    const decoder = OnionDecoder.create(
      contentTopic,
      routingInfo.pubsubTopic,
      routeId,
      privateKeys,
      onion
    );

    return {
      routeId,
      encoder,
      decoder,
      wakuOnion: onion,
    };
  }
}
