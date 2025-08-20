# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is the `waku-onion` project - a TypeScript monorepo implementing onion routing functionality with a WebSocket/REST API interface. The project is structured as an npm workspace with three main packages:

- `onion`: Core generic onion routing library
- `waku-onion`: Waku-specific wrapper that re-exports the onion library
- `waku-onion-server`: WebSocket and REST API server that exposes the library functionality

## Common Development Commands

### Building
- `npm run build` - Build all packages
- `npm run build --workspace=packages/onion` - Build only the core library
- `npm run build --workspace=packages/waku-onion` - Build only the wrapper library
- `npm run build --workspace=packages/waku-onion-server` - Build only the server

### Development
- `npm run dev` - Start development mode with watch for all packages
- `npm run dev --workspace=packages/waku-onion-server` - Start TCP server in development mode with hot-reload

### Testing
- `npm test` - Run tests for all packages
- `npm test --workspace=packages/onion` - Run core library tests only
- `npm test --workspace=packages/waku-onion` - Run wrapper tests (currently just echoes message)
- `npm test --workspace=packages/waku-onion-server` - Run server tests only

### Code Quality
- `npm run lint` - Lint all TypeScript files
- `npm run lint:fix` - Auto-fix linting issues
- `npm run format` - Format all files with Prettier

### Cleanup
- `npm run clean` - Clean build artifacts from all packages

## Repository Structure

```
waku-onion/
├── packages/                     # Monorepo packages
│   ├── onion/                   # Core generic onion routing library
│   │   ├── src/
│   │   │   ├── index.ts         # Main library exports
│   │   │   └── index.test.ts    # Library tests
│   │   ├── package.json         # Library package config
│   │   └── tsconfig.json        # Library TypeScript config
│   ├── waku-onion/              # Waku-specific wrapper package
│   │   ├── src/
│   │   │   └── index.ts         # Re-exports from onion package
│   │   ├── package.json         # Wrapper package config
│   │   └── tsconfig.json        # Wrapper TypeScript config
│   └── waku-onion-server/       # WebSocket/REST server package
│       ├── src/
│       │   ├── index.ts         # Server implementation
│       │   └── index.test.ts    # Server tests
│       ├── package.json         # Server package config
│       └── tsconfig.json        # Server TypeScript config
├── package.json                 # Root workspace configuration
├── tsconfig.json               # Root TypeScript configuration
├── .eslintrc.json              # ESLint configuration
├── .prettierrc.json            # Prettier configuration
├── .gitignore                  # Git ignore rules
├── README.md                   # Project readme
└── CLAUDE.md                   # This file
```

## Architecture

### Core Library Package (`packages/onion`)
- Contains the core `WakuOnion` class that manages onion routes
- Exports TypeScript interfaces for `OnionLayer` and `OnionRoute`
- Generic onion routing implementation not tied to Waku
- Uses Mocha for testing
- Can be used independently

### Wrapper Package (`packages/waku-onion`)
- Re-exports everything from the `onion` package
- Waku-specific wrapper for eventual npm publication
- Maintains API compatibility while separating concerns
- No tests (just a re-export wrapper)

### Server Package (`packages/waku-onion-server`)
- TCP-based onion routing server with two main functions:
  - Accept payloads over TCP and transmit via Waku onion routes
  - Forward payloads received via onion routes to TCP clients
- Configurable onion route setup via environment variables
- Event-driven architecture with `wakuTransmit` and `payloadForwarded` events
- Supports both JSON control messages and raw payload transmission
- Runs on port 3000 by default (configurable via PORT env var)

### Development Tools
- TypeScript with Node.js 22+ target
- ESLint + Prettier for code quality
- Monorepo structure with npm workspaces
- Hot-reload development setup with tsx and nodemon

## Starting the TCP Server

```bash
cd packages/waku-onion-server
npm run dev
```

TCP server will run on port 3000 with:
- TCP payload acceptance and onion route transmission
- TCP payload forwarding from onion routes
- Configurable via environment variables (see server package for details)

### Environment Configuration

The server can be configured via environment variables:
- `NODE_ID` - Onion node identifier
- `DESTINATION` - Destination node for onion routes
- `LAYER1_NODE`, `LAYER1_KEY`, `LAYER1_PRIVATE` - First relay layer
- `LAYER2_NODE`, `LAYER2_KEY`, `LAYER2_PRIVATE` - Second relay layer
- `CONTENT_TOPIC` - Waku content topic
- `PUBSUB_TOPIC` - Waku pubsub topic
- `CLUSTER_ID`, `SHARD_ID` - Waku sharding configuration
- `PORT` - TCP server port (default: 3000)