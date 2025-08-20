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
import { WakuOnion, OnionRoute, OnionLayer, OnionCrypto } from 'onion';

// Onion-specific message interface
export interface IOnionMessage extends IMessage {
  routeId: string;
  layerIndex?: number;
}

/**
 * OnionEncoder implements IEncoder to wrap messages in onion routing layers
 * Each encoder is bound to a single onion route
 */
export class OnionEncoder implements IEncoder {
  private route: OnionRoute;

  constructor(
    public contentTopic: string,
    public ephemeral: boolean,
    public routingInfo: IRoutingInfo,
    route: OnionRoute
  ) {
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
    options: EncoderOptions & { route: OnionRoute }
  ): OnionEncoder {
    return new OnionEncoder(
      options.contentTopic,
      options.ephemeral || false,
      options.routingInfo,
      options.route
    );
  }
}

/**
 * OnionDecoder implements IDecoder to unwrap onion routing layers
 * Each decoder is bound to a single onion route
 */
export class OnionDecoder implements IDecoder<IDecodedMessage> {
  private route: OnionRoute;
  private privateKeys: Map<string, string> = new Map();

  constructor(
    public contentTopic: string,
    public pubsubTopic: PubsubTopic,
    route: OnionRoute,
    privateKeys: Record<string, string> = {}
  ) {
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
      if (!meta || meta.destination !== this.route.destination) {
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
    route: OnionRoute,
    privateKeys: Record<string, string> = {}
  ): OnionDecoder {
    return new OnionDecoder(contentTopic, pubsubTopic, route, privateKeys);
  }
}

/**
 * Utility functions for creating onion routes and encoder/decoder pairs
 */
export class OnionUtils {
  /**
   * Create an encoder/decoder pair for a given onion route
   */
  static createEncoderDecoder(
    route: OnionRoute,
    contentTopic: string,
    routingInfo: IRoutingInfo,
    privateKeys: Record<string, string> = {},
    ephemeral = false
  ): {
    encoder: OnionEncoder;
    decoder: OnionDecoder;
  } {
    const encoder = OnionEncoder.create({
      contentTopic,
      routingInfo,
      ephemeral,
      route,
    });

    const decoder = OnionDecoder.create(
      contentTopic,
      routingInfo.pubsubTopic,
      route,
      privateKeys
    );

    return {
      encoder,
      decoder,
    };
  }

  /**
   * Create a new onion route and return encoder/decoder pair
   * @deprecated Use createEncoderDecoder with manually created route instead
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
    const route = onion.getRoute(routeId)!;

    const { encoder, decoder } = this.createEncoderDecoder(
      route,
      contentTopic,
      routingInfo,
      privateKeys,
      ephemeral
    );

    return {
      routeId,
      encoder,
      decoder,
      wakuOnion: onion,
    };
  }
}
