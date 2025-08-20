import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import { createServer } from 'http';
import { WakuOnion, OnionLayer } from 'waku-onion';

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });
const wakuOnion = new WakuOnion();

// Middleware
app.use(cors());
app.use(express.json());

// REST API Routes
app.post('/api/routes', (req, res) => {
  try {
    const {
      destination,
      layers,
    }: { destination: string; layers: OnionLayer[] } = req.body;

    if (!destination || !Array.isArray(layers)) {
      return res.status(400).json({ error: 'Invalid request body' });
    }

    const routeId = wakuOnion.createRoute(destination, layers);
    res.json({ routeId });
  } catch (error) {
    res.status(500).json({ error: 'Failed to create route' });
  }
});

app.get('/api/routes/:routeId', (req, res) => {
  try {
    const { routeId } = req.params;
    const route = wakuOnion.getRoute(routeId);

    if (!route) {
      return res.status(404).json({ error: 'Route not found' });
    }

    res.json(route);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get route' });
  }
});

app.delete('/api/routes/:routeId', (req, res) => {
  try {
    const { routeId } = req.params;
    const removed = wakuOnion.removeRoute(routeId);

    if (!removed) {
      return res.status(404).json({ error: 'Route not found' });
    }

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to remove route' });
  }
});

// WebSocket handling
wss.on('connection', (ws) => {
  console.log('WebSocket client connected');

  ws.on('message', (data) => {
    try {
      const message = JSON.parse(data.toString());

      switch (message.type) {
        case 'createRoute': {
          const routeId = wakuOnion.createRoute(
            message.destination,
            message.layers
          );
          ws.send(JSON.stringify({ type: 'routeCreated', routeId }));
          break;
        }

        case 'getRoute': {
          const route = wakuOnion.getRoute(message.routeId);
          ws.send(JSON.stringify({ type: 'route', route }));
          break;
        }

        case 'removeRoute': {
          const removed = wakuOnion.removeRoute(message.routeId);
          ws.send(JSON.stringify({ type: 'routeRemoved', success: removed }));
          break;
        }

        default:
          ws.send(
            JSON.stringify({ type: 'error', message: 'Unknown message type' })
          );
      }
    } catch (error) {
      ws.send(
        JSON.stringify({ type: 'error', message: 'Invalid message format' })
      );
    }
  });

  ws.on('close', () => {
    console.log('WebSocket client disconnected');
  });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`REST API: http://localhost:${PORT}/api`);
  console.log(`WebSocket: ws://localhost:${PORT}`);
});

export default server;
