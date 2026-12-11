import http from 'http';
import { initSocket } from './socket.js';
import express, { Request } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { connectDB } from './config/db.js';
import { authRouter } from './routes/authRoutes.js';
import { boardRouter } from './routes/boardRoutes.js';
import { listRouter } from './routes/listRoutes.js';
import { cardRouter } from './routes/cardRoutes.js';
import { githubRouter } from './routes/githubRoutes.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

const httpServer = http.createServer(app);
initSocket(httpServer);

if (!process.env.GITHUB_WEBHOOK_SECRET?.trim()) {
  console.warn(
    '[Startup Warning] GITHUB_WEBHOOK_SECRET is not set. Incoming GitHub webhooks will be rejected with 401.'
  );
}
app.use(cors());

// Capture exact raw request buffer before JSON parsing so HMAC webhook verification matches GitHub's signature
app.use(
  express.json({
    verify: (req, _res, buf) => {
      (req as Request & { rawBody?: Buffer }).rawBody = buf;
    },
  })
);

app.get('/api/health', (_req, res) => {
  res.status(200).json({ status: 'ok', service: 'KanbanSync API' });
});

app.use('/api/auth', authRouter);
app.use('/api', githubRouter);
app.use('/api/boards', boardRouter);
app.use('/api', listRouter);
app.use('/api', cardRouter);

connectDB()
  .then(() => {
    httpServer.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error('Failed to connect to MongoDB:', error);
    process.exit(1);
  });