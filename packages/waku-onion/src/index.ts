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
 * OnionEncoder - encodes for the full route and performs all encryption layers
 * Used at the origin of the onion route
 */
export class OnionEncoder implements IEncoder {
  public ephemeral: boolean = false;
  private route: OnionRoute;

  constructor(
    public contentTopic: string,
    public routingInfo: IRoutingInfo,
    route: OnionRoute
  ) {
    if (!route.layers || route.layers.length === 0) {
      throw new Error('OnionEncoder requires a route with at least one layer');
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
   * Converts message to proto object with all onion layers applied
   */
  async toProtoObj(message: IMessage): Promise<IProtoMessage | undefined> {
    try {
      let payload = message.payload;

      // Apply all onion layers (encrypt from innermost to outermost)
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
        ephemeral: false,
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
  static create(options: EncoderOptions & { route: OnionRoute }): OnionEncoder {
    return new OnionEncoder(
      options.contentTopic,
      options.routingInfo,
      options.route
    );
  }
}

/**
 * Forwarding Encoder - only contains context of one layer, doesn't perform encryption
 * Used by intermediate nodes in the onion route
 */
export class OnionForwardingEncoder implements IEncoder {
  public ephemeral: boolean = false;
  private layer: OnionLayer;
  private nextHop: string;

  constructor(
    public contentTopic: string,
    public routingInfo: IRoutingInfo,
    layer: OnionLayer,
    nextHop: string
  ) {
    this.layer = layer;
    this.nextHop = nextHop;
  }

  public get pubsubTopic(): PubsubTopic {
    return this.routingInfo.pubsubTopic;
  }

  /**
   * Converts message to wire format (no encryption, just forwarding)
   */
  async toWire(message: IMessage): Promise<Uint8Array | undefined> {
    const protoObj = await this.toProtoObj(message);
    if (!protoObj) return undefined;

    // Serialize the proto object to bytes
    const serialized = this.serializeProtoMessage(protoObj);
    return serialized;
  }

  /**
   * Converts message to proto object (no encryption, just pass through)
   */
  async toProtoObj(message: IMessage): Promise<IProtoMessage | undefined> {
    try {
      const protoMessage: IProtoMessage = {
        payload: message.payload, // No encryption at forwarding level
        contentTopic: this.contentTopic,
        version: 1,
        timestamp: message.timestamp
          ? BigInt(message.timestamp.getTime())
          : undefined,
        meta: this.createForwardingMeta(),
        rateLimitProof: message.rateLimitProof,
        ephemeral: false,
      };

      return protoMessage;
    } catch (error) {
      console.error('Error creating forwarding message:', error);
      return undefined;
    }
  }

  private createForwardingMeta(): Uint8Array {
    const meta = {
      nodeId: this.layer.nodeId,
      nextHop: this.nextHop,
      forwarding: true,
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
   * Factory function to create an OnionForwardingEncoder
   */
  static create(
    contentTopic: string,
    routingInfo: IRoutingInfo,
    layer: OnionLayer,
    nextHop: string
  ): OnionForwardingEncoder {
    return new OnionForwardingEncoder(
      contentTopic,
      routingInfo,
      layer,
      nextHop
    );
  }
}

/**
 * OnionDecoder implements IDecoder to unwrap one onion routing layer
 * Attempts to decrypt any message passed with its private key
 * Fails silently if unable to decrypt
 */
export class OnionDecoder implements IDecoder<IDecodedMessage> {
  protected privateKey: string;

  constructor(
    public contentTopic: string,
    public pubsubTopic: PubsubTopic,
    privateKey: string
  ) {
    this.privateKey = privateKey;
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
      // Silently fail if unable to deserialize
      return undefined;
    }
  }

  /**
   * Converts proto object to decoded message with onion layer peeled
   * Returns undefined if unable to decrypt or content topic doesn't match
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

      let payload = proto.payload;

      // Attempt to decrypt the layer
      try {
        payload = await OnionCrypto.decryptLayer(payload, this.privateKey);
      } catch (error) {
        // Silently fail if decryption fails - this message is not for this node
        return undefined;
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
      // Silently fail if any error occurs
      return undefined;
    }
  }

  /**
   * Factory function to create an OnionDecoder
   */
  static create(
    contentTopic: string,
    pubsubTopic: PubsubTopic,
    privateKey: string
  ): OnionDecoder {
    return new OnionDecoder(contentTopic, pubsubTopic, privateKey);
  }
}

/**
 * Utility functions for creating onion routes and encoder/decoder pairs
 */
export class OnionUtils {
  /**
   * Create an encoder and multiple decoders for a given onion route
   * Each decoder corresponds to one layer in the route
   */
  static createEncoderDecoders(
    route: OnionRoute,
    contentTopic: string,
    routingInfo: IRoutingInfo,
    privateKeys: Record<string, string> = {}
  ): {
    encoder: OnionEncoder;
    decoders: OnionDecoder[];
  } {
    const encoder = OnionEncoder.create({
      contentTopic,
      routingInfo,
      route,
    });

    const decoders = route.layers.map((layer) => {
      const privateKey = privateKeys[layer.nodeId];
      if (!privateKey) {
        throw new Error(`Private key not found for node ${layer.nodeId}`);
      }
      return OnionDecoder.create(
        contentTopic,
        routingInfo.pubsubTopic,
        privateKey
      );
    });

    return {
      encoder,
      decoders,
    };
  }

  /**
   * Create a single decoder with a private key
   */
  static createDecoder(
    contentTopic: string,
    pubsubTopic: PubsubTopic,
    privateKey: string
  ): OnionDecoder {
    return OnionDecoder.create(contentTopic, pubsubTopic, privateKey);
  }

  /**
   * Create a new onion route and return encoder/decoders
   * @deprecated Use createEncoderDecoders with manually created route instead
   */
  static createRoute(
    destination: string,
    layers: OnionLayer[],
    contentTopic: string,
    routingInfo: IRoutingInfo,
    privateKeys: Record<string, string> = {},
    wakuOnion?: WakuOnion
  ): {
    routeId: string;
    encoder: OnionEncoder;
    decoders: OnionDecoder[];
    wakuOnion: WakuOnion;
  } {
    const onion = wakuOnion || new WakuOnion();
    const routeId = onion.createRoute(destination, layers);
    const route = onion.getRoute(routeId)!;

    const { encoder, decoders } = this.createEncoderDecoders(
      route,
      contentTopic,
      routingInfo,
      privateKeys
    );

    return {
      routeId,
      encoder,
      decoders,
      wakuOnion: onion,
    };
  }
}
