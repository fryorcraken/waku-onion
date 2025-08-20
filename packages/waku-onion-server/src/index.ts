import { createServer, Socket } from 'net';
import { EventEmitter } from 'events';
import {
  WakuOnion,
  OnionLayer,
  OnionEncoder,
  OnionDecoder,
  OnionUtils,
  OnionCrypto,
} from 'waku-onion';
import type { IMessage, IRoutingInfo } from '@waku/interfaces';

// Configuration interface
interface OnionNodeConfig {
  nodeId: string;
  destination: string;
  layers: OnionLayer[];
  contentTopic: string;
  routingInfo: IRoutingInfo;
  privateKey: string; // This node's private key
}

// Message types for TCP protocol
interface TCPMessage {
  type: 'accept' | 'forward';
  payload: Uint8Array;
  metadata?: Record<string, unknown>;
}

/**
 * TCP-based Onion Routing Server
 *
 * Provides two main functions:
 * 1. Accept payloads over TCP and transmit them over Waku onion routes
 * 2. Forward payloads received via onion routes
 */
export class OnionTCPServer extends EventEmitter {
  private server: ReturnType<typeof createServer>;
  private wakuOnion: WakuOnion;
  private encoder?: OnionEncoder;
  private decoder?: OnionDecoder;
  private routeId?: string;
  private config?: OnionNodeConfig;
  private connections: Set<Socket> = new Set();

  constructor() {
    super();
    this.wakuOnion = new WakuOnion();
    this.server = createServer();
    this.setupServer();
  }

  /**
   * Configure the onion node with a specific route
   */
  configure(config: OnionNodeConfig): void {
    this.config = config;

    // Create the onion route
    this.routeId = this.wakuOnion.createRoute(
      config.destination,
      config.layers
    );
    const route = this.wakuOnion.getRoute(this.routeId)!;

    // Create encoder
    this.encoder = OnionEncoder.create({
      contentTopic: config.contentTopic,
      routingInfo: config.routingInfo,
      route,
    });

    // Create decoder with private key
    this.decoder = OnionUtils.createDecoder(
      config.contentTopic,
      config.routingInfo.pubsubTopic,
      config.privateKey
    );

    console.log(
      `Onion node configured: ${config.nodeId} -> ${config.destination}`
    );
    console.log(`Route ID: ${this.routeId}`);
    console.log(`Layers: ${config.layers.length}`);
  }

  /**
   * Start the TCP server
   */
  start(port: number = 3000): Promise<void> {
    return new Promise((resolve) => {
      this.server.listen(port, () => {
        console.log(`Onion TCP Server running on port ${port}`);
        console.log('Functions:');
        console.log('  - Accept payload -> Transmit via Waku onion route');
        console.log('  - Forward payload <- Received via onion route');
        resolve();
      });
    });
  }

  /**
   * Stop the server
   */
  stop(): Promise<void> {
    return new Promise((resolve) => {
      // Close all active connections
      this.connections.forEach((socket) => {
        socket.destroy();
      });
      this.connections.clear();

      this.server.close(() => {
        console.log('Onion TCP Server stopped');
        resolve();
      });
    });
  }

  /**
   * Accept a payload from external source and transmit via onion route
   */
  async acceptPayload(payload: Uint8Array): Promise<boolean> {
    if (!this.encoder || !this.config) {
      throw new Error('Node not configured');
    }

    try {
      const message: IMessage = {
        payload,
        timestamp: new Date(),
      };

      // Encode with onion layers
      const wireData = await this.encoder.toWire(message);
      if (!wireData) {
        throw new Error('Failed to encode message');
      }

      // Simulate Waku transmission (in real implementation, send via Waku network)
      console.log(
        `[ACCEPT] Payload (${payload.length} bytes) encoded and ready for Waku transmission`
      );
      console.log(`[ACCEPT] Destination: ${this.config.destination}`);

      // Emit event for external Waku integration
      this.emit('wakuTransmit', {
        routeId: this.routeId,
        wireData,
        contentTopic: this.config.contentTopic,
        pubsubTopic: this.config.routingInfo.pubsubTopic,
      });

      return true;
    } catch (error) {
      console.error('[ACCEPT] Failed to process payload:', error);
      return false;
    }
  }

  /**
   * Forward a payload that was received via onion route
   */
  async forwardPayload(wireData: Uint8Array): Promise<boolean> {
    if (!this.decoder || !this.config) {
      throw new Error('Node not configured');
    }

    try {
      // Decode the onion layers
      const protoObj = await this.decoder.fromWireToProtoObj(wireData);
      if (!protoObj) {
        throw new Error('Failed to deserialize message');
      }

      const decodedMessage = await this.decoder.fromProtoObj(
        this.config.routingInfo.pubsubTopic,
        protoObj
      );

      if (!decodedMessage) {
        console.log('[FORWARD] Message not for this node or invalid');
        return false;
      }

      console.log(
        `[FORWARD] Payload (${decodedMessage.payload.length} bytes) decoded from onion route`
      );
      console.log(`[FORWARD] Content topic: ${decodedMessage.contentTopic}`);

      // Broadcast to all connected TCP clients
      const tcpMessage: TCPMessage = {
        type: 'forward',
        payload: decodedMessage.payload,
        metadata: {
          contentTopic: decodedMessage.contentTopic,
          timestamp: decodedMessage.timestamp?.toISOString(),
          ephemeral: decodedMessage.ephemeral,
        },
      };

      this.broadcastToClients(tcpMessage);

      // Emit event for external processing
      this.emit('payloadForwarded', decodedMessage);

      return true;
    } catch (error) {
      console.error('[FORWARD] Failed to process onion payload:', error);
      return false;
    }
  }

  /**
   * Get node status and configuration
   */
  getStatus() {
    return {
      configured: !!this.config,
      nodeId: this.config?.nodeId,
      destination: this.config?.destination,
      routeId: this.routeId,
      layerCount: this.config?.layers.length || 0,
      connections: this.connections.size,
      contentTopic: this.config?.contentTopic,
    };
  }

  private setupServer(): void {
    this.server.on('connection', (socket) => {
      console.log(
        `[TCP] Client connected from ${socket.remoteAddress}:${socket.remotePort}`
      );
      this.connections.add(socket);

      socket.on('data', async (data) => {
        try {
          await this.handleTCPMessage(socket, data);
        } catch (error) {
          console.error('[TCP] Error handling message:', error);
          this.sendTCPResponse(socket, {
            type: 'error',
            message: 'Failed to process message',
          });
        }
      });

      socket.on('close', () => {
        console.log('[TCP] Client disconnected');
        this.connections.delete(socket);
      });

      socket.on('error', (error) => {
        console.error('[TCP] Socket error:', error);
        this.connections.delete(socket);
      });

      // Send status on connection
      this.sendTCPResponse(socket, {
        type: 'status',
        data: this.getStatus(),
      });
    });

    this.server.on('error', (error) => {
      console.error('[TCP] Server error:', error);
      this.emit('error', error);
    });
  }

  private async handleTCPMessage(socket: Socket, data: Buffer): Promise<void> {
    try {
      // Try to parse as JSON first (for control messages)
      let message: unknown;
      try {
        message = JSON.parse(data.toString());
      } catch {
        // If not JSON, treat as raw payload to accept
        const success = await this.acceptPayload(new Uint8Array(data));
        this.sendTCPResponse(socket, {
          type: 'accept_result',
          success,
        });
        return;
      }

      // Handle control messages
      const msg = message as { type?: string; payload?: string };
      switch (msg.type) {
        case 'accept': {
          if (!msg.payload) {
            throw new Error('No payload provided');
          }
          const payload = new Uint8Array(Buffer.from(msg.payload, 'base64'));
          const success = await this.acceptPayload(payload);
          this.sendTCPResponse(socket, {
            type: 'accept_result',
            success,
          });
          break;
        }

        case 'status': {
          this.sendTCPResponse(socket, {
            type: 'status',
            data: this.getStatus(),
          });
          break;
        }

        default: {
          this.sendTCPResponse(socket, {
            type: 'error',
            message: 'Unknown message type',
          });
        }
      }
    } catch (error) {
      this.sendTCPResponse(socket, {
        type: 'error',
        message: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  private sendTCPResponse(socket: Socket, response: unknown): void {
    try {
      const data = JSON.stringify(response) + '\n';
      socket.write(data);
    } catch (error) {
      console.error('[TCP] Failed to send response:', error);
    }
  }

  private broadcastToClients(message: TCPMessage): void {
    const data = JSON.stringify(message) + '\n';
    this.connections.forEach((socket) => {
      try {
        socket.write(data);
      } catch (error) {
        console.error('[TCP] Failed to broadcast to client:', error);
        this.connections.delete(socket);
      }
    });
  }
}

// Default server instance
const server = new OnionTCPServer();

// Generate default crypto keys if not provided via environment
const defaultKeyPair1 = OnionCrypto.generateKeyPair();
const defaultKeyPair2 = OnionCrypto.generateKeyPair();

// Configuration from environment variables or defaults
const defaultConfig: OnionNodeConfig = {
  nodeId: process.env.NODE_ID || 'relay-1', // Default to relay-1
  destination: process.env.DESTINATION || 'destination-node',
  layers: [
    {
      nodeId: process.env.LAYER1_NODE || 'relay-1',
      publicKey: process.env.LAYER1_KEY || defaultKeyPair1.publicKey,
    },
    {
      nodeId: process.env.LAYER2_NODE || 'relay-2',
      publicKey: process.env.LAYER2_KEY || defaultKeyPair2.publicKey,
    },
  ],
  contentTopic: process.env.CONTENT_TOPIC || '/waku-onion/1/messages/proto',
  routingInfo: {
    pubsubTopic: process.env.PUBSUB_TOPIC || '/waku/2/default-waku/proto',
    clusterId: parseInt(process.env.CLUSTER_ID || '1', 10),
    shardId: parseInt(process.env.SHARD_ID || '0', 10),
  },
  privateKey: process.env.PRIVATE_KEY || defaultKeyPair1.privateKey, // Use relay-1's private key
};

// Configure and start server
server.configure(defaultConfig);

const PORT = parseInt(process.env.PORT || '3000', 10);

// Handle graceful shutdown
process.on('SIGINT', async () => {
  console.log('Shutting down server...');
  await server.stop();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('Shutting down server...');
  await server.stop();
  process.exit(0);
});

// Start the server if this file is run directly
if (import.meta.url === `file://${process.argv[1]}`) {
  server.start(PORT).catch(console.error);
}

export default server;
