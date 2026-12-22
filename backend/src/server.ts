
import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { config } from './db.ts';
import { auth } from './routes/auth.ts';

const app = express();

app.disable('x-powered-by');

app.use(helmet());

app.use(
  cors({
    origin: config.webOrigin,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  })
);

app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

// CSRF protection: unsafe requests must originate from our web application.
app.use((req, res, next) => {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];

  if (safeMethods.includes(req.method)) {
    return next();
  }

  if (req.get('origin') !== config.webOrigin) {
    return res.status(403).json({
      error: 'Bad origin',
    });
  }

  return next();
});

app.use('/api/auth', auth);

const onError: ErrorRequestHandler = (
  err,
  _req,
  res,
  _next
) => {
  if (!config.production) {
    console.error(err);
  } else {
    console.error('Unhandled API request error');
  }

  const candidate = err?.statusCode ?? err?.status;

  const status =
    Number.isInteger(candidate) &&
    candidate >= 400 &&
    candidate <= 599
      ? candidate
      : 500;

  res.status(status).json({
    error: 'Request failed',
  });
};

app.use(onError);

app.listen(config.port, () => {
  console.log(`API listening on port ${config.port}`);
});
