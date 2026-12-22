import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { config } from './db.ts';
import { auth } from './routes/auth.ts';

const app = express();
app.use(helmet(), cors({ origin: config.webOrigin, credentials: true }), express.json({ limit: '100kb' }), cookieParser());
// CSRF defence alongside SameSite=strict: writes must come from our web app.
app.use((req, res, next) =>
  ['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.get('origin') === config.webOrigin
    ? next() : res.status(403).json({ error: 'Bad origin' }));
app.use('/api/auth', auth);
const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  console.error(err.message);
  res.status(err.status ?? 500).json({ error: 'Request failed' });
};
app.use(onError);
app.listen(config.port, () => console.log(`API on ${config.port}`));
