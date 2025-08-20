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
- `npm run dev --workspace=packages/waku-onion-server` - Start server in development mode with hot-reload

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
- Express.js REST API with endpoints for route management:
  - `POST /api/routes` - Create new route
  - `GET /api/routes/:routeId` - Get route by ID
  - `DELETE /api/routes/:routeId` - Remove route
- WebSocket server for real-time communication
- Imports and uses the `waku-onion` library
- Runs on port 3000 by default (configurable via PORT env var)

### Development Tools
- TypeScript with Node.js 22+ target
- ESLint + Prettier for code quality
- Monorepo structure with npm workspaces
- Hot-reload development setup with tsx and nodemon

## Starting the Server

```bash
cd packages/waku-onion-server
npm run dev
```

Server will be available at:
- REST API: http://localhost:3000/api
- WebSocket: ws://localhost:3000