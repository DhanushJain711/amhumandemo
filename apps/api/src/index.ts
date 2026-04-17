import dotenv from 'dotenv';
import path from 'path';

// Load root .env BEFORE any other imports read process.env
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

// Re-initialize Redis now that env vars are loaded
import { initRedis } from './lib/redis';
initRedis();

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { errorHandler } from './middleware/errorHandler';
import { authRoutes } from './routes/auth';
import { handleRoutes } from './routes/handles';
import { verifyRoutes } from './routes/verify';
import { biometricRoutes } from './routes/biometric';
import { vendorRoutes } from './routes/vendor';
import { userRoutes } from './routes/user';
import { postRoutes } from './routes/posts';
import { getPostImageRootDirectory } from './lib/post-images';

const app = express();
const PORT = parseInt(process.env.PORT ?? '4000', 10);

// ── Global Middleware ──────────────────────────────────
// Trust one proxy hop (Azure App Service / Render load balancer) so that
// express-rate-limit and req.ip see the real client IP from X-Forwarded-For.
app.set('trust proxy', 1);
app.use(helmet());
const allowedOrigins = [
    'https://amhuman.org',
    'https://www.amhuman.org',
    'https://iamahuman.netlify.app',
    process.env.WEB_URL,
    process.env.ADDITIONAL_ORIGIN,
    ...(process.env.NODE_ENV !== 'production'
        ? ['http://localhost:3000', 'http://localhost:3001']
        : []),
].filter((o): o is string => Boolean(o));

app.use(cors({
    origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
            callback(null, true);
        } else {
            callback(new Error(`CORS blocked: ${origin}`));
        }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key'],
}));
app.use(express.json({ limit: '10mb' }));
app.use(morgan('dev'));
app.use('/uploads/posts', express.static(getPostImageRootDirectory()));

// ── Health Check ───────────────────────────────────────
app.get('/health', (_req, res) => {
    res.json({ status: 'ok', env: process.env.NODE_ENV, timestamp: new Date().toISOString() });
});

// ── Routes ─────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/handles', handleRoutes);
app.use('/api/verify', verifyRoutes);
app.use('/api/biometric', biometricRoutes);
app.use('/api/vendor', vendorRoutes);
app.use('/api/user', userRoutes);
app.use('/api', postRoutes);

// ── Error Handler ──────────────────────────────────────
app.use(errorHandler);

// ── Start Server ───────────────────────────────────────
app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 AmHuman API running at http://0.0.0.0:${PORT}`);
    console.log(`   Health check: http://localhost:${PORT}/health`);
});

export default app;
